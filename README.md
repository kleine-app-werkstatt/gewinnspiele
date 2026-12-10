# Gewinnspiel-Assistent

Private Web-App (PWA) fürs iPhone: aktuelle Online-Gewinnspiele finden, filtern (Mindestwert, ohne Newsletter/Registrierung/App/Kauf,
ohne Werbe-/Adress-Gewinnspiele) und in 10–30 Sekunden teilnehmen. Keine Anmeldung, kein Server, keine Kosten.

- **Adresse:** https://kleine-app-werkstatt.github.io/gewinnspiele/ – in Safari öffnen → Teilen → „Zum Home-Bildschirm“.
- **Daten:** `data/gewinnspiele.json` – 5× täglich per GitHub Action (`.github/workflows/update.yml`, `tools/update.py`).
- **Quellen:** sparwelt.de/gewinnspiele, mystipendium.de (öffentliche Übersichten, robots.txt/Crawl-delay beachtet). Keine Gewähr.
- **Ausfüllen:** Safari-Lesezeichen mit dem Code aus der App (Profil → „Code kopieren“). Füllt nur leere Felder,
  setzt keine Häkchen und schickt nichts ab. Quelltext `tools/fill.src.js`, verkleinert mit `tools/build.sh` → `fill.min.js`.
- **Postfach (optional):** Action liest das Gewinnspiel-Postfach nur lesend per IMAP und legt eine verschlüsselte Übersicht ab
  (`data/postfach.enc`); nur die App mit dem Schlüssel kann sie lesen. Einrichtung in der App unter „Meine“ → „Postfach“.
- **Datenschutz:** Profil, Teilnahmen und Gewinne liegen nur im Speicher des iPhones (localStorage). Sicherung unter „Mehr“.

Schrift: Nunito (SIL Open Font License, `fonts/OFL-LICENSE.txt`).
