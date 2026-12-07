#!/usr/bin/env bash
# Re-capture from the live register, rebuild the HTML, render the PDF, and
# fail if any slide overflows its page.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
"$HERE/capture.sh"
python3 "$HERE/build_deck.py"
node "$HERE/render.mjs"
echo "deck: $HERE/deck.html → $HERE/deck.pdf"
