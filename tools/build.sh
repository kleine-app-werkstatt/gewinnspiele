#!/bin/sh
# Verkleinert das Ausfüll-Lesezeichen: tools/fill.src.js -> fill.min.js (wird von der App geladen)
cd "$(dirname "$0")/.." && npx --yes terser tools/fill.src.js -c -m --ecma 2015 -o fill.min.js && wc -c fill.min.js
