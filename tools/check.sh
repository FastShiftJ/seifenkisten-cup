#!/usr/bin/env bash
# Bedientests gleichzeitig: tools/check.sh "desktop rennen" "desktop cup" … (Server auf :4173 startet selbst)
cd "$(dirname "$0")/.." && mkdir -p shots
node node_modules/vite/bin/vite.js preview --port 4173 --strictPort > shots/preview.log 2>&1 & S=$!
sleep 1.5; P=(); L=()
for t in "$@"; do set -- $t; timeout 100 node tools/e2e.mjs "$1" "$2" > "shots/$1-$2.log" 2>&1 & P+=($!); L+=("shots/$1-$2.log"); done
R=0; for p in "${P[@]}"; do wait "$p" || R=1; done
kill $S; cat "${L[@]}"; exit $R
