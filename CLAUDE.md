# Gewinnspiel-Assistent – Projektnotizen

Private PWA (iPhone) des Nutzers: Online-Gewinnspiele sammeln, filtern, schnell teilnehmen, Teilnahmen/Gewinne verfolgen.
Antworten auf Deutsch, kurz, Schritt für Schritt. Gleicher Aufbau wie `kleine-app-werkstatt/tippspiel`.

- Adresse: https://kleine-app-werkstatt.github.io/gewinnspiele/ (GitHub Pages aus `main`, root). Reines HTML/CSS/JS, localStorage `gs.v1`.
- Daten per Action 5× täglich (+ bei Push auf tools/): `tools/update.py` (nur Standardbibliothek) → `data/gewinnspiele.json`
  mit id, titel, gewinn, wert, ende, link, quelle, anbieter, teilnahme, flags{newsletter, registrierung, app, kauf, frage, social, taeglich, werbung, umfrage, kalender}, neu_seit.
- Quellen ohne Anmeldung: Sparwelt (Nuxt-JSON `__NUXT_DATA__`, Objekte mit `affiliateUrl`; Ziel-URL aus `url=`-Parameter),
  myStipendium (`.tbl-row`, Crawl-delay 10 s, `/goto/` ist in robots.txt gesperrt → nie abrufen, nur verlinken).
- `werbung` = Adresshändler/Lead-Gewinnspiele (Gewinnarena, BurdaDirect, Panels …), standardmäßig ausgeblendet. Liste `LEAD` in update.py.
- Ausfüll-Lesezeichen: `tools/fill.src.js` → `tools/build.sh` (terser) → `fill.min.js`; die App baut `javascript:(function(){var P={Profil};…})()`.
  Lesezeichen klappt ggf. „Jetzt teilnehmen“ auf (nur wenn noch kein Formular sichtbar), zeigt Leiste „Häkchen ↓ / Absenden ↓“ (scrollt + markiert).
  Regeln: nur leere Felder, keine Checkboxen, kein Absenden, keine Captchas. Nutzerwunsch: so wenig Daten wie nötig.
- Postfach (optional): `tools/postfach.py` per `.github/workflows/postfach.yml` alle 2 h, IMAP nur lesend (INBOX + Spam, 60 Tage).
  Secrets: MAIL_USER, MAIL_PASS (App-Passwort), MAIL_HOST (optional, Standard imap.gmail.com; iCloud imap.mail.me.com), POSTFACH_SCHLUESSEL,
  MAIL_NUR_AN (optional: nur Mails an diesen Alias auswerten – für iCloud-Alias im privaten Postfach; Nutzer bekam kein Gmail-Konto).
  Ausgabe `data/postfach.enc` = PBKDF2-SHA256 200k + AES-256-GCM (WebCrypto-kompatibel), Feld `h` = HMAC zum Erkennen „unverändert“.
  Repo ist öffentlich → nie Klartext-Mails, Namen oder Adressen committen oder ins Log schreiben. Schlüssel erzeugt die App (nur auf dem Gerät).
- Tracker: `S.teil[id].status` offen | gewonnen | erhalten | nichts (+ gewDatum, preis). „Meine“ → Offen (Mail-Hinweise, Gewinn unterwegs,
  Auslosung vorbei), Postfach, Alle. Zuordnung Mail↔Teilnahme über +Kürzel (= vorletzter Teil des Hostnamens) oder Absender-Domain.
- Filter „⚡ Schnell-Teilnahme“ (`istSchnell`, ab Werk an, fv 3): ohne Registrierung, Frage, App, Social, Kauf, Werbung, Umfrage, Kalender.
- Filter-Voreinstellung: ohne Werbung und ohne Kauf aktiv (`fv` = Version der Voreinstellungen, Migration in `load()`).
- „Mitmachen“ öffnet in der Home-Bildschirm-App per `x-safari-https://` direkt das echte Safari (Favorit „Ausfüllen“ erreichbar), Fallback window.open.
- Änderung an fill.min.js → `FILL_VERSION` in app.js erhöhen (App erinnert dann ans Neu-Kopieren).
- Bei Änderungen `VERSION` in `sw.js` und `APP_VERSION` in `app.js` erhöhen.
- Ehrlich bleiben: Teilnahmebedingungen verbieten oft automatisierte Teilnahme → App bleibt halbautomatisch.
