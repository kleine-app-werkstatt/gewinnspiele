#!/usr/bin/env python3
"""Liest das Gewinnspiel-Postfach (nur lesend, per IMAP) und speichert eine VERSCHLÜSSELTE Übersicht in data/postfach.enc.

Läuft per GitHub Action. Zugangsdaten nur als GitHub-Secrets (nie im Code, nie im Log):
  MAIL_USER            E-Mail-Adresse
  MAIL_PASS            App-Passwort (bei Gmail: 16-stelliges App-Passwort, nicht das Konto-Passwort)
  MAIL_HOST            optional, Standard imap.gmail.com (iCloud: imap.mail.me.com, GMX: imap.gmx.net, web.de: imap.web.de)
  MAIL_NUR_AN          optional: nur Mails an diese Adresse(n) auswerten (Komma-getrennt), z. B. ein iCloud-Alias im privaten
                       Postfach. Andere Mails werden nicht einmal vollständig geladen.
  POSTFACH_SCHLUESSEL  Schlüssel aus der App (Profil → Postfach) – nur damit kann die App die Daten lesen

Gespeichert wird nur das Nötigste: Datum, Absender, Betreff, Art (gewinn / bestaetigung / teilnahme), +Kürzel der Empfängeradresse,
kurzer Textauszug und ggf. der Bestätigungslink. Verschlüsselung: PBKDF2-SHA256 (200.000 Runden) + AES-256-GCM (WebCrypto-kompatibel).
Das Repository ist öffentlich – ohne Schlüssel ist die Datei nicht lesbar.
"""
import base64
import datetime as dt
import email
import email.header
import email.utils
import html
import imaplib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "postfach.enc")
TAGE = 60
MAX_SONST = 40

RX_GEWINN = re.compile(r"herzlichen glückwunsch|glückwunsch|sie haben gewonnen|du hast gewonnen|ihr gewinn\b|dein gewinn\b|"
                       r"gewinner(in)?\b|gewinnbenachrichtigung|gewinnmitteilung|you('ve| have)? won|congratulations|"
                       r"gewonnen", re.I)
RX_KEIN_GEWINN = re.compile(r"jetzt gewinnen|gewinnen sie|gewinne jetzt|zu gewinnen|leider nicht gewonnen|nicht gewonnen|"
                            r"chance auf|mitmachen und gewinnen", re.I)
RX_BEST = re.compile(r"bestätig|bestaetig|confirm|verifizier|verify|aktivier|opt-?in|double.?opt", re.I)
RX_TEIL = re.compile(r"teilnahme|teilgenommen|vielen dank für (ihre|deine)|danke für (ihre|deine)|eingegangen|anmeldung erfolgreich", re.I)
RX_LINK_BEST = re.compile(r"bestätig|bestaetig|confirm|verif|aktivier|optin|opt-in|doi|activate|validate", re.I)


def dec(s):
    try:
        return str(email.header.make_header(email.header.decode_header(s or "")))
    except Exception:  # noqa: BLE001
        return s or ""


def text_und_links(msg):
    plain, htm = "", ""
    for part in msg.walk():
        if part.get_content_maintype() == "multipart" or part.get("Content-Disposition", "").startswith("attachment"):
            continue
        try:
            data = part.get_payload(decode=True) or b""
            s = data.decode(part.get_content_charset() or "utf-8", "replace")
        except Exception:  # noqa: BLE001
            continue
        if part.get_content_type() == "text/plain" and not plain:
            plain = s
        elif part.get_content_type() == "text/html" and not htm:
            htm = s
    links = []
    for m in re.finditer(r'<a\s[^>]*href="(https?://[^"]+)"[^>]*>(.*?)</a>', htm, re.S | re.I):
        links.append((html.unescape(m.group(1)), re.sub(r"<[^>]+>", " ", m.group(2))))
    if not links:
        links = [(u, "") for u in re.findall(r"https?://[^\s<>\")]+", plain)]
    if not plain and htm:
        plain = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", htm, flags=re.S | re.I)
        plain = html.unescape(re.sub(r"<[^>]+>", " ", plain))
    plain = re.sub(r"\s+", " ", plain).strip()
    return plain, links


def art(betreff, text):
    kopf = betreff + " " + text[:600]
    if RX_GEWINN.search(kopf) and not RX_KEIN_GEWINN.search(betreff):
        return "gewinn"
    if RX_BEST.search(betreff):
        return "bestaetigung"
    if RX_TEIL.search(betreff):
        return "teilnahme"
    return "sonst"


def ordner(M):
    """INBOX und Spam-Ordner (Gewinnbenachrichtigungen landen oft im Spam)."""
    namen = ["INBOX"]
    typ, daten = M.list()
    for zeile in daten or []:
        z = zeile.decode(errors="replace")
        if "\\Junk" in z or re.search(r'"(\[Gmail\]/Spam|Spam|Junk|Junk-E-Mail|Spamverdacht)"', z):
            name = re.search(r'"([^"]+)"\s*$', z) or re.search(r"(\S+)\s*$", z)
            if name:
                namen.append(name.group(1))
    return namen


def an_passt(kopf, nur_an):
    """True, wenn eine Empfängeradresse (auch mit +Kürzel) zu einer der Adressen in nur_an gehört."""
    if not nur_an:
        return True
    adressen = [a.lower() for _, a in email.utils.getaddresses([kopf])]
    for a in adressen:
        if "@" not in a:
            continue
        lokal, dom = a.split("@", 1)
        if f"{lokal.split('+', 1)[0]}@{dom}" in nur_an:
            return True
    return False


def abrufen(host, user, pw, nur_an=()):
    M = imaplib.IMAP4_SSL(host, 993, timeout=60)
    M.login(user, pw)
    seit = (dt.date.today() - dt.timedelta(days=TAGE)).strftime("%d-%b-%Y")
    mails = []
    for box in ordner(M):
        try:
            typ, _ = M.select('"%s"' % box if " " in box or "/" in box else box, readonly=True)
            if typ != "OK":
                continue
            typ, ids = M.search(None, "SINCE", seit)
            for i in (ids[0].split() if ids and ids[0] else [])[-400:]:
                if nur_an:  # erst nur die Empfänger-Kopfzeilen laden
                    typ, k = M.fetch(i, "(BODY.PEEK[HEADER.FIELDS (TO CC DELIVERED-TO X-ORIGINAL-TO)])")
                    if typ != "OK" or not k or not isinstance(k[0], tuple):
                        continue
                    kopf = email.message_from_bytes(k[0][1])
                    if not an_passt(", ".join(dec(v) for v in kopf.values()), nur_an):
                        continue
                typ, d = M.fetch(i, "(BODY.PEEK[])")
                if typ != "OK" or not d or not isinstance(d[0], tuple):
                    continue
                msg = email.message_from_bytes(d[0][1])
                mails.append((box, msg))
        except Exception as e:  # noqa: BLE001
            print(f"Ordner übersprungen ({type(e).__name__})", file=sys.stderr)
    M.logout()
    return mails


def auswerten(mails):
    out, sonst = [], 0
    for box, msg in mails:
        betreff = dec(msg.get("Subject"))
        name, adr = email.utils.parseaddr(dec(msg.get("From")))
        _, an = email.utils.parseaddr(dec(msg.get("Delivered-To") or msg.get("To")))
        tag = an.split("@")[0].split("+", 1)[1].lower() if "+" in an.split("@")[0] else ""
        try:
            datum = email.utils.parsedate_to_datetime(msg.get("Date")).date().isoformat()
        except Exception:  # noqa: BLE001
            datum = ""
        text, links = text_und_links(msg)
        a = art(betreff, text)
        if a == "sonst":
            sonst += 1
            if sonst > MAX_SONST:
                continue
        link = ""
        if a == "bestaetigung":
            for u, t in links:
                if RX_LINK_BEST.search(t) or RX_LINK_BEST.search(u):
                    link = u
                    break
        mid = (msg.get("Message-ID") or f"{datum}{adr}{betreff}").strip()
        out.append({
            "id": base64.urlsafe_b64encode(mid.encode()).decode()[:24], "datum": datum, "von": name or adr,
            "domain": adr.split("@")[-1].lower() if "@" in adr else "", "betreff": betreff[:200], "art": a, "tag": tag,
            "auszug": text[:280] if a != "sonst" else "", "link": link[:1000], "spam": box != "INBOX",
        })
    out.sort(key=lambda m: m["datum"], reverse=True)
    return out


def verschluesseln(obj, schluessel):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    salt, iv = os.urandom(16), os.urandom(12)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=200_000).derive(schluessel.encode())
    ct = AESGCM(key).encrypt(iv, json.dumps(obj, ensure_ascii=False).encode(), None)
    b = lambda x: base64.b64encode(x).decode()  # noqa: E731
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iter": 200_000, "salt": b(salt), "iv": b(iv), "data": b(ct)}


def main():
    user, pw = os.environ.get("MAIL_USER", "").strip(), os.environ.get("MAIL_PASS", "").replace(" ", "").strip()
    host = os.environ.get("MAIL_HOST", "").strip() or "imap.gmail.com"
    schl = os.environ.get("POSTFACH_SCHLUESSEL", "").strip()
    if not (user and pw and schl):
        print("Postfach nicht eingerichtet (Secrets MAIL_USER, MAIL_PASS, POSTFACH_SCHLUESSEL fehlen) – übersprungen.")
        return 0
    try:
        nur_an = {a.strip().lower() for a in os.environ.get("MAIL_NUR_AN", "").split(",") if "@" in a}
        mails = abrufen(host, user, pw, nur_an)
    except imaplib.IMAP4.error:
        print("Anmeldung am Postfach fehlgeschlagen – App-Passwort/MAIL_HOST prüfen.", file=sys.stderr)
        return 1
    liste = auswerten(mails)
    import hashlib
    import hmac
    h = hmac.new(schl.encode(), json.dumps(liste, sort_keys=True).encode(), hashlib.sha256).hexdigest()
    try:
        if json.load(open(OUT)).get("h") == h:
            print("Postfach unverändert.")
            return 0
    except Exception:  # noqa: BLE001
        pass
    daten = {"stand": dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"), "mails": liste}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({**verschluesseln(daten, schl), "h": h}, f)
    zahl = {k: sum(1 for m in liste if m["art"] == k) for k in ("gewinn", "bestaetigung", "teilnahme", "sonst")}
    print(f"Postfach ausgewertet: {zahl}")  # nur Zahlen, keine Inhalte im Log
    return 0


if __name__ == "__main__":
    sys.exit(main())
