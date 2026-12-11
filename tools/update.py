#!/usr/bin/env python3
"""Erzeugt data/gewinnspiele.json für die Gewinnspiel-App.

Läuft per GitHub Action. Nur Python-Standardbibliothek. Quellen (öffentlich, ohne Anmeldung, robots.txt beachtet):
  - sparwelt.de/gewinnspiele (Daten aus dem eingebetteten Nuxt-JSON)
  - mystipendium.de (Gewinnspiel-Tabellen mit Wert, Teilnahmeart, Teilnahmeschluss; Crawl-delay 10 s)

Jedes Gewinnspiel bekommt: id, titel, gewinn, wert (Euro oder null), ende (YYYY-MM-DD oder null), link, quelle,
anbieter, teilnahme (Text), flags (newsletter, registrierung, app, kauf, frage, social, taeglich), neu_seit (Datum).
Abgelaufene Gewinnspiele werden entfernt. "neu_seit" bleibt über Läufe hinweg erhalten.
"""
import datetime as dt
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(DATA, "gewinnspiele.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
BERLIN = ZoneInfo("Europe/Berlin")
HEUTE = dt.datetime.now(BERLIN).date()

MYSTIPENDIUM = [
    "https://www.mystipendium.de/geld/kostenlose-gewinnspiele",
    "https://www.mystipendium.de/geld/adventskalender-gewinnspiele",
    "https://www.mystipendium.de/geld/gewinnspiele-heute",
    "https://www.mystipendium.de/geld/reise-gewinnen",
]
SPARWELT = ["https://www.sparwelt.de/gewinnspiele"]

MONATE = {"januar": 1, "jänner": 1, "februar": 2, "märz": 3, "maerz": 3, "april": 4, "mai": 5, "juni": 6, "juli": 7,
          "august": 8, "september": 9, "oktober": 10, "november": 11, "dezember": 12}


def fetch(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*",
                                                       "Accept-Language": "de-DE,de;q=0.9"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # noqa: BLE001
            print(f"  Fehler {url}: {e}", file=sys.stderr)
            if i == tries - 1:
                raise
            time.sleep(10 * (i + 1))


# ---------- Hilfsfunktionen ----------

def text(s):
    """HTML -> einfacher Text."""
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", s or "", flags=re.S | re.I)
    s = re.sub(r"<br\s*/?>|</(p|li|div|ul)>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(s).replace("\xa0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\s*\n\s*", "\n", s)
    return s.strip()


def euro(s):
    """'50.000 €' / '1.500,50 €' / '950€' -> float."""
    if not s:
        return None
    m = re.search(r"(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,(\d{1,2}))?\s*(?:€|Euro|EUR)", s)
    if not m:
        return None
    v = float(re.sub(r"[.\s]", "", m.group(1)) + ("." + m.group(2) if m.group(2) else ""))
    return v if 0 < v < 10_000_000 else None


def max_euro(s):
    """Größter Eurobetrag im Text (für 'Gesamtwert' o. ä.)."""
    best = None
    for m in re.finditer(r"(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,\d{1,2})?\s*(?:€|Euro|EUR)", s or ""):
        v = euro(m.group(0))
        if v and (best is None or v > best):
            best = v
    return best


def datum(s):
    """'31.12.2026', '24. Dezember 2026', '13.12.26' -> date."""
    if not s:
        return None
    m = re.search(r"(\d{1,2})\.(\d{1,2})\.(\d{2,4})", s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        y = y + 2000 if y < 100 else y
    else:
        m = re.search(r"(\d{1,2})\.?\s*([A-Za-zäÄ]+)\s+(\d{4})", s)
        if not m or m.group(2).lower() not in MONATE:
            return None
        d, mo, y = int(m.group(1)), MONATE[m.group(2).lower()], int(m.group(3))
    try:
        return dt.date(y, mo, d)
    except ValueError:
        return None


LEAD = (r"gewinnarena|gewinn-arena|burda ?direct|gewinnspiel-gratis|gratis-gewinnspiel|auto-gewinnspiel\.com|mingle|"
        r"respondi|freecash|horizoom|meinungsplatz|nielseniq|panel|umfrageportal|meinungsstudie|lead ?spot|toleadoo|"
        r"inside ?lead|7sections|sweepstake")


def flags(t):
    t = (t or "").lower()
    return {
        "newsletter": bool(re.search(r"newsletter|werbeeinwilligung|werbung per|einwilligung in werbung", t)),
        "registrierung": bool(re.search(r"registrier|konto|mitglied|(?:kostenlos|gratis|einmalig)\s+anmelden|anmelden und|login|account", t)),
        "app": bool(re.search(r"\bapp\b|in der app|über die app|app herunterladen|-app\b", t)),
        "kauf": bool(re.search(r"kassenbon|kaufbeleg|einkauf|kaufe|aktionsprodukt|mindesteinkauf|bestell", t)),
        "frage": bool(re.search(r"gewinnspielfrage|frage|quiz|rätsel|lösung", t)),
        "social": bool(re.search(r"instagram|facebook|tiktok|kommentier|folge |folgen", t)),
        "taeglich": bool(re.search(r"täglich|jeden tag|adventskalender|türchen", t)),
        "umfrage": bool(re.search(r"abstimm|umfrage|leserwahl|voting|wählen sie|wähle |bewerte|fragebogen|quiz", t)),
        "kalender": bool(re.search(r"adventskalender|türchen|kalender", t)),
        # Werbe-/Adress-Gewinnspiele (Daten werden für Werbung genutzt bzw. weitergegeben)
        "werbung": bool(re.search(LEAD, t)),
    }


def gid(link, titel):
    key = re.sub(r"[?#].*$", "", link or "").lower() or titel.lower()
    return hashlib.sha1(key.encode()).hexdigest()[:12]


# ---------- Quelle: myStipendium ----------

def parse_mystipendium(page, url):
    out = []
    rows = re.split(r'<div class="tbl-row"', page)[1:]
    for r in rows:
        titel_m = re.search(r'class="tbl-title"[^>]*>(.*?)</div>', r, re.S)
        alt_m = re.search(r'<img[^>]*alt="([^"]*)"', r)
        link_m = re.search(r'<a href="([^"]+)"[^>]*class="tbl-button"', r) or re.search(r'class="tbl-button"[^>]*href="([^"]+)"', r)
        wert_m = re.search(r"Wert:\s*(?:<[^>]+>\s*)*([^<]+)", r)
        info_m = re.search(r'class="tbl-col tbl-info"[^>]*>(.*?)<div class="tbl-col tbl-price"', r, re.S)
        if not (titel_m and link_m):
            continue
        titel = text(titel_m.group(1))
        info = text(info_m.group(1)) if info_m else ""
        teil = ""
        tm = re.search(r"Teilnahme\s*:\s*(.+)", info)
        if tm:
            teil = tm.group(1).split("\n")[0].strip()
        ende = None
        em = re.search(r"Teilnahmeschluss\s*:?\s*([^\n]+)", info)
        if em:
            ende = datum(em.group(1))
        gew = ""
        gm = re.search(r"Gewinne\s*:\s*(.*?)(?:\n?Teilnahme\s*:|\n?Teilnahmeschluss|$)", info, re.S)
        if gm:
            gew = "; ".join(x.strip(" •-") for x in gm.group(1).split("\n") if x.strip(" •-"))[:300]
        link = html.unescape(link_m.group(1))
        name = re.sub(r"^Logo\s+", "", html.unescape(alt_m.group(1))) if alt_m else ""
        out.append({
            "titel": titel, "gewinn": gew, "wert": euro(wert_m.group(1)) if wert_m else None,
            "ende": ende.isoformat() if ende else None, "link": link, "quelle": "myStipendium",
            "anbieter": name, "teilnahme": teil, "flags": flags(" ".join([teil, gew, titel, name, link, url])),
        })
    return out


# ---------- Quelle: Sparwelt (Nuxt devalue-JSON) ----------

def nuxt_resolve(arr):
    cache = {}

    def res(i, depth=0):
        if not isinstance(i, int) or i < 0 or i >= len(arr) or depth > 40:
            return None
        if i in cache:
            return cache[i]
        v = arr[i]
        if isinstance(v, list):
            if v and isinstance(v[0], str) and v[0] in ("Reactive", "ShallowReactive", "Ref", "ShallowRef"):
                r = res(v[1], depth + 1)
            elif v and isinstance(v[0], str) and v[0] in ("Date", "Set", "Map", "null"):
                r = v[1] if len(v) > 1 else None
            else:
                r = [res(x, depth + 1) for x in v]
        elif isinstance(v, dict):
            r = {}
            cache[i] = r
            for k, x in v.items():
                r[k] = res(x, depth + 1)
            return r
        else:
            r = v
        cache[i] = r
        return r

    return res


def parse_sparwelt(page):
    m = re.search(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
    if not m:
        print("  Sparwelt: kein __NUXT_DATA__ gefunden", file=sys.stderr)
        return []
    arr = json.loads(m.group(1))
    res = nuxt_resolve(arr)
    out = []
    for i, o in enumerate(arr):
        if not (isinstance(o, dict) and "affiliateUrl" in o and "title" in o):
            continue
        d = res(i) or {}
        titel = str(d.get("title") or "").strip()
        body = d.get("description") if isinstance(d.get("description"), str) else ""
        plain = re.sub(r"\*\*|__", "", body)
        if not titel or not re.search(r"Teilnahmeschluss|Gewinn|gewinn|verlos", titel + plain):
            continue
        link = str(d.get("affiliateUrl") or "")
        q = urllib.parse.parse_qs(urllib.parse.urlparse(link).query)
        for key in ("url", "u", "r", "murl", "deeplink"):
            if q.get(key) and q[key][0].startswith("http"):
                link = q[key][0]
                break
        if not link.startswith("http"):
            continue
        ende = None
        em = re.search(r"Teilnahmeschluss\s*:?\s*([^\n]+)", plain)
        if em:
            ende = datum(em.group(1))
        av = d.get("availability") or {}
        if not ende and isinstance(av, dict) and av.get("AvailableTill"):
            try:
                ende = dt.datetime.fromisoformat(str(av["AvailableTill"]).replace("Z", "+00:00")).astimezone(BERLIN).date()
            except ValueError:
                pass
        gm = re.search(r"Gewinn(?:e)?\s*:\s*([^\n]+)", plain)
        am = re.search(r"Anbieter\s*:\s*([^\n]+)", plain)
        gew = gm.group(1).strip() if gm else ""
        wm = re.search(r"Wert von[^€\n]{0,25}?\d[\d.\s,]*\s*(?:€|Euro)", titel + "\n" + plain)
        wert = euro(wm.group(0)) if wm else None
        if wert is None:
            wert = max_euro(titel + " " + gew)
        teil = ""
        tm = re.search(r"(?:So (?:nimmst|kannst) du[^\n]*teil[^\n]*|Teilnahme(?!schluss)\s*:)\s*\n?\s*(?:\d\.\s*)?([^\n]+)", plain)
        if tm:
            teil = tm.group(1).strip(" -:")[:200]
        out.append({
            "titel": titel, "gewinn": gew[:300], "wert": wert, "ende": ende.isoformat() if ende else None,
            "link": link, "quelle": "Sparwelt", "anbieter": am.group(1).strip() if am else "",
            "teilnahme": teil, "flags": flags(" ".join([titel, plain, str(d.get("affiliateUrl") or "")])),
        })
    return out


# ---------- Ablauf ----------

def main():
    os.makedirs(DATA, exist_ok=True)
    alt = {}
    if os.path.exists(OUT):
        try:
            for g in json.load(open(OUT, encoding="utf-8")).get("gewinnspiele", []):
                alt[g["id"]] = g
        except Exception:  # noqa: BLE001
            pass

    alle, status = [], {}
    for url in SPARWELT:
        try:
            r = parse_sparwelt(fetch(url))
            status[url] = len(r)
            alle += r
        except Exception as e:  # noqa: BLE001
            status[url] = f"Fehler: {e}"
    for n, url in enumerate(MYSTIPENDIUM):
        if n:
            time.sleep(11)  # robots.txt: Crawl-delay 10
        try:
            r = parse_mystipendium(fetch(url), url)
            status[url] = len(r)
            alle += r
        except Exception as e:  # noqa: BLE001
            status[url] = f"Fehler: {e}"
    for k, v in status.items():
        print(f"{k}: {v}")

    erg = {}
    for g in alle:
        if g["ende"] and g["ende"] < HEUTE.isoformat():
            continue
        g["id"] = gid(g["link"], g["titel"])
        if g["id"] in erg:  # doppelt: fehlende Angaben ergänzen
            e = erg[g["id"]]
            for k in ("wert", "ende", "gewinn", "anbieter", "teilnahme"):
                if not e.get(k) and g.get(k):
                    e[k] = g[k]
            continue
        g["neu_seit"] = alt.get(g["id"], {}).get("neu_seit") or HEUTE.isoformat()
        erg[g["id"]] = g

    liste = sorted(erg.values(), key=lambda g: (-(g["wert"] or 0), g["ende"] or "9999"))
    if not liste and alt:
        print("Keine Gewinnspiele gefunden – alte Daten bleiben.", file=sys.stderr)
        return 1
    daten = {"stand": dt.datetime.now(BERLIN).isoformat(timespec="minutes"), "quellen": status,
             "anzahl": len(liste), "gewinnspiele": liste}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(daten, f, ensure_ascii=False, indent=1)
    print(f"{len(liste)} Gewinnspiele gespeichert.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
