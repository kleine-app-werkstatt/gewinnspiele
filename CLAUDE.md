# Gewinnspiel-Assistent – Projektnotizen

Private PWA (iPhone) des Nutzers: Online-Gewinnspiele sammeln, filtern, schnell teilnehmen, Teilnahmen/Gewinne verfolgen.
Antworten auf Deutsch, kurz, Schritt für Schritt. Gleicher Aufbau wie `kleine-app-werkstatt/tippspiel`.

- Adresse: https://kleine-app-werkstatt.github.io/gewinnspiele/ (GitHub Pages aus `main`, root). Reines HTML/CSS/JS, localStorage `gs.v1`.
- Daten per Action 5× täglich (+ bei Push auf tools/): `tools/update.py` (nur Standardbibliothek) → `data/gewinnspiele.json`
  mit id, titel, gewinn, wert, ende, link, quelle, anbieter, teilnahme, flags{newsletter, registrierung, app, kauf, frage, social, taeglich, werbung}, neu_seit.
- Quellen ohne Anmeldung: Sparwelt (Nuxt-JSON `__NUXT_DATA__`, Objekte mit `affiliateUrl`; Ziel-URL aus `url=`-Parameter),
  myStipendium (`.tbl-row`, Crawl-delay 10 s, `/goto/` ist in robots.txt gesperrt → nie abrufen, nur verlinken).
- `werbung` = Adresshändler/Lead-Gewinnspiele (Gewinnarena, BurdaDirect, Panels …), standardmäßig ausgeblendet. Liste `LEAD` in update.py.
- Ausfüll-Lesezeichen: `tools/fill.src.js` → `tools/build.sh` (terser) → `fill.min.js`; die App baut `javascript:(function(){var P={Profil};…})()`.
  Regeln: nur leere Felder, keine Checkboxen, kein Absenden, keine Captchas. Nutzerwunsch: so wenig Daten wie nötig.
- Bei Änderungen `VERSION` in `sw.js` und `APP_VERSION` in `app.js` erhöhen.
- Ehrlich bleiben: Teilnahmebedingungen verbieten oft automatisierte Teilnahme → App bleibt halbautomatisch.
