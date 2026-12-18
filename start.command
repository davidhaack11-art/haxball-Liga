#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js fehlt noch. Bitte einmal die LTS-Version von nodejs.org installieren, dann nochmal starten."
  open "https://nodejs.org"
  read -n 1 -s -r -p "Taste drücken zum Schließen"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "Erster Start: lade benötigte Dateien herunter, dauert kurz ..."
  npm install --omit=dev --no-fund --no-audit
fi
node server.js
