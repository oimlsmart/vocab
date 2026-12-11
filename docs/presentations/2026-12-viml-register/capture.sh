#!/usr/bin/env bash
# Capture the live material the deck is built from. Every figure, answer and
# result on the slides comes from these files, freshly requested from the
# production register. Re-run, then build_deck.py, to regenerate the deck.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CAP="$HERE/capture"
mkdir -p "$CAP"
B="${BASE:-https://vocab.oimlsmart.org}"
P='PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX dcterms: <http://purl.org/dc/terms/>
PREFIX gloss: <https://www.glossarist.org/ontologies/>
'

get()  { curl -sS -m 90 "$B$1" > "$CAP/$2.json"; }
ask()  { curl -sS -m 120 -G --data-urlencode "q=$2" --data-urlencode "mode=answer" ${3:+--data-urlencode "lang=$3"} "$B/v1/ask" > "$CAP/ask-$1.json"; }
mcp()  { curl -sS -m 120 -X POST -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$2\",\"params\":$3}" "$B/mcp" > "$CAP/mcp-$1.json"; }
sparql() { curl -sS -m 90 -G --data-urlencode "query=$P$2" "$B/sparql" > "$CAP/sparql-$1.json"; }

get /v1/registers registers
get /v1/keys keys
get /v1/registers/vim-2012/workflow workflow-vim-2012
get "/v1/entities?register=vim-2012" entities
get "/v1/entities/oiml-biml?register=vim-2012" entity-oiml-biml
get /mcp-server-card.json mcp-card
curl -sS -m 90 -H 'accept: application/json' "$B/conformance" > "$CAP/conformance.json"
curl -sS -m 60 -X POST -H 'content-type: application/json' -d '{"uuid":"1.01"}' "$B/v1/registers/viml-2022/verify" > "$CAP/verify-legal-metrology.json"

# The credential as stored (its proof value is shortened for the slide).
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-06cad8ae9a017c856ab496c6bca9a9d8}"
# The credential row needs the glossarist-server checkout (wrangler). Resolve it
# from GLOSSARIST_SERVER, the old docs-checkout layout, or the workspace layout;
# if none is present, keep the existing capture rather than failing the run.
SERVER="${GLOSSARIST_SERVER:-}"
if [ -z "$SERVER" ]; then
  for cand in "$HERE/../../../glossarist-server" "$HERE/../../../../glossarist/glossarist-server" "$HOME/src/glossarist/glossarist-server"; do
    if [ -d "$cand" ]; then SERVER="$cand"; break; fi
  done
fi
CRED_RAW=""
if [ -n "$SERVER" ] && [ -d "$SERVER" ]; then
  CRED_RAW="$( cd "$SERVER" && npx wrangler d1 execute glossarist --remote --json \
      --command "SELECT credential FROM attestations WHERE register='viml-2022' AND uuid='1.01' ORDER BY recorded_at DESC LIMIT 1" 2>/dev/null || true )"
fi
if [ -n "$CRED_RAW" ]; then
  printf '%s' "$CRED_RAW" | python3 -c '
import json, re, sys
raw = sys.stdin.read(); m = re.search(r"\[\s*\{.*\}\s*\]", raw, re.S)
c = json.loads(json.loads(m.group(0))[0]["results"][0]["credential"])
c["proof"]["proofValue"] = c["proof"]["proofValue"][:28] + "…"
json.dump(c, open(sys.argv[1], "w"), ensure_ascii=False, indent=1)' "$CAP/credential-legal-metrology.json"
else
  echo "warn: credential capture skipped (no glossarist-server checkout or wrangler unavailable); keeping existing capture"
fi

ask measurand "What is a measurand?"
ask french "Qu'est-ce qu'un mesurande ?" fra
ask refusal "What is the capital of Australia?"
ask legal "What is legal metrology?"

mcp tools tools/list '{}'
mcp ask_register tools/call '{"name":"ask_register","arguments":{"q":"What is the difference between verification and calibration in legal metrology?"}}'
mcp resolve_entity tools/call '{"name":"resolve_entity","arguments":{"query":"JCGM","register":"vim-2012"}}'
mcp search_concepts_semantic tools/call '{"name":"search_concepts_semantic","arguments":{"q":"instrument that shows the value of a quantity","limit":3}}'
mcp get_lineage tools/call '{"name":"get_lineage","arguments":{"uuid":"4.7","register":"vim-2012"}}'

sparql editions 'SELECT ?entry ?definition WHERE { ?entry gloss:identifier "1.1" ; gloss:hasLocalization ?eng . ?eng dcterms:language "eng" ; skos:definition ?definition FILTER(regex(STR(?entry), "vim-[0-9]{4}/concept")) } ORDER BY ?entry'
sparql viml-legal 'SELECT ?lang ?label ?definition WHERE { ?c gloss:identifier "1.01" ; gloss:hasLocalization ?lc . ?lc dcterms:language ?lang ; skos:prefLabel ?label ; skos:definition ?definition FILTER(regex(STR(?c), "viml-2022")) } ORDER BY ?lang'
sparql calibration 'SELECT ?entry ?definition WHERE { ?lc skos:prefLabel "calibration"@eng ; gloss:isLocalizationOf ?entry ; skos:definition ?definition FILTER(regex(STR(?entry), "viml-")) } ORDER BY ?entry'

# The showcase UI, exercised in a real browser against production.
SMOKE="$(node "$HERE/showcase-smoke.mjs" "$B/vocab" 2>&1 | tail -1 || true)"
if printf '%s' "$SMOKE" | grep -q "showcase smoke:"; then
python3 - "$CAP/showcase.json" "$SMOKE" <<'EOF'
import json, re, sys
tail = sys.argv[2]; m = re.search(r"showcase smoke: (\d+) pass, (\d+) fail", tail)
json.dump({"pass": int(m.group(1)), "fail": int(m.group(2)), "tail": tail}, open(sys.argv[1], "w"))
EOF
else
  echo "warn: showcase smoke produced no result; keeping existing capture"
fi

# The person-readable site, as it looks (real browser, live pages).
node "$HERE/capture-shots.mjs" "$B/vocab" "$CAP/shots" > /dev/null

# The golden suite is the deck's own quality statement.
GOLD=""
if [ -n "$SERVER" ] && [ -d "$SERVER" ]; then
  GOLD="$( cd "$SERVER" && node scripts/golden.mjs "$B" 2>&1 | tail -1 || true )"
fi
if printf '%s' "$GOLD" | grep -qE "[0-9]+ pass, [0-9]+ fail"; then
python3 - "$CAP/golden.json" "$GOLD" "$(date -u +%Y-%m-%d)" <<'EOF'
import json, re, sys
tail = sys.argv[2]; m = re.search(r"(\d+) pass, (\d+) fail", tail)
json.dump({"summary": f"{m.group(1)} pass, {m.group(2)} fail", "tail": tail, "date": sys.argv[3], "label": "vocab.oimlsmart.org"}, open(sys.argv[1], "w"))
EOF
else
  echo "warn: golden capture skipped (glossarist-server checkout unavailable or run failed); keeping existing capture"
fi
echo "captured $(ls "$CAP" | wc -l | tr -d ' ') files into $CAP"
