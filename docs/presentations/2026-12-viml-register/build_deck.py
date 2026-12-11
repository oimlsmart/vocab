#!/usr/bin/env python3
"""Build the VIML register presentation (HTML, then PDF via build.sh).

Every figure, answer and result on the slides is read from the service's own
responses, collected by capture.sh on the day of the build; nothing is typed
in by hand.
"""
import base64
import html
import json
import os
import re
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
CAP = os.path.join(HERE, "capture")
OUT = os.path.join(HERE, "deck.html")


def load(name):
    with open(os.path.join(CAP, name + ".json"), encoding="utf-8") as f:
        return json.load(f)


def esc(s):
    return html.escape(str(s))


def bindings(name):
    return load(name)["results"]["bindings"]


def code(obj, limit=1400):
    text = obj if isinstance(obj, str) else json.dumps(obj, indent=1, ensure_ascii=False)
    if len(text) > limit:
        text = text[:limit].rstrip() + "\n  …"
    return '<pre class="code">' + esc(text) + "</pre>"


def mcp_text(name):
    return json.loads(load("mcp-" + name)["result"]["content"][0]["text"])


def uuid_of(name):
    return re.sub(r"^-|-$/", "", re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", name).lower()))[:60]


registers = load("registers")["registers"]
golden = load("golden")
showcase = load("showcase")
entities = load("entities")["entities"]
keys = load("keys")
verify = load("verify-legal-metrology")
credential = load("credential-legal-metrology")
ask = {k: load("ask-" + k) for k in ("measurand", "french", "refusal", "legal")}

by_id = {r["id"]: r for r in registers}
viml = [by_id[i] for i in ("viml-1968", "viml-2000", "viml-2013", "viml-2022")]
vim = [by_id[i] for i in ("vim-1984", "vim-1984-cor-1987", "vim-1993", "vim-2007", "vim-2010", "vim-2012")]
total_entries = sum(r["concept_count"] for r in registers)
langs = sorted({l if isinstance(l, str) else l.get("code") for r in registers for l in (r.get("languages") or [])})

editions = bindings("sparql-editions")
legal = bindings("sparql-viml-legal")
calib = bindings("sparql-calibration")
tools = load("mcp-tools")["result"]["tools"]
ask_mcp = mcp_text("ask_register")
entity_mcp = mcp_text("resolve_entity")
semantic_mcp = mcp_text("search_concepts_semantic")
lineage_mcp = mcp_text("get_lineage")

roles_of = {}
for role, holder in (load("workflow-vim-2012").get("workflow") or {}).get("rolesAndResponsibilities", {}).items():
    if holder.get("name"):
        roles_of.setdefault(uuid_of(holder["name"]), []).append(role)
ROLE_LABEL = {"registerOwner": "register owner", "registerManager": "register manager", "systemManager": "system manager",
              "controlBody": "control body", "proposer": "proposer", "user": "user (reader)"}

# --- every string that contains a backslash lives here, outside f-string expressions ---
ENTRY_URL = "https://vocab.oimlsmart.org/id/viml-2022/concept/1.01"
CURL_ENTRY = ("$ curl -L -H 'Accept: application/ld+json' " + ENTRY_URL + "\n"
              "# → JSON-LD entry (also: application/json, text/turtle, TBX, CSV)\n"
              "$ curl 'https://vocab.oimlsmart.org/v1/concepts/1.01?register=viml-2022'\n"
              "# → designations per language, relations, sources, lineage, artifact links\n"
              "$ curl https://vocab.oimlsmart.org/v1/registers/viml-2022/exports/jsonld\n"
              "# → the whole register as one lossless JSON-LD document (Turtle, CSV, GCR package too)")
Q_EDITIONS = ('SELECT ?entry ?definition WHERE {\n'
              '  ?entry gloss:identifier "1.1" ; gloss:hasLocalization ?eng .\n'
              '  ?eng dcterms:language "eng" ; skos:definition ?definition\n'
              '  FILTER(regex(STR(?entry), "vim-[0-9]{4}/concept"))\n'
              '} ORDER BY ?entry')
Q_LEGAL = ('SELECT ?lang ?label ?definition WHERE {\n'
           '  ?c gloss:identifier "1.01" ; gloss:hasLocalization ?lc .\n'
           '  ?lc dcterms:language ?lang ; skos:prefLabel ?label ; skos:definition ?definition\n'
           '  FILTER(regex(STR(?c), "viml-2022"))\n'
           '} ORDER BY ?lang')
Q_CALIB = ('SELECT ?entry ?definition WHERE {\n'
           '  ?lc skos:prefLabel "calibration"@eng ;\n'
           '     gloss:isLocalizationOf ?entry ; skos:definition ?definition\n'
           '  FILTER(regex(STR(?entry), "viml-"))\n'
           '} ORDER BY ?entry')
VERIFY_CURL = ("$ curl -X POST -H 'content-type: application/json' \\\n"
               "    -d '{\"uuid\":\"1.01\"}' \\\n"
               "    https://vocab.oimlsmart.org/v1/registers/viml-2022/verify\n")
VERIFY_BODY = '{ "uuid": "1.01" }'
NL = "\n"

FONT_DIR = os.path.join(HERE, "..", "..", "..", "fonts")
LOGO_DIR = os.path.join(HERE, "..", "..", "..", "logos", "brand")


def _b64(path):
    with open(path, "rb") as f:
        return base64.b64encode(f.read()).decode("ascii")


def _svg_img(path, height, cls, alt):
    return ('<img class="' + cls + '" alt="' + esc(alt) + '" style="height:' + str(height) + 'px;width:auto" '
            'src="data:image/svg+xml;base64,' + _b64(path) + '">')


# The house display and text faces (site-shell tokens.css), embedded so the
# HTML and the PDF are self-contained; latin subsets carry the deck's text.
FONTS = "\n".join(
    "@font-face { font-family: '%s'; font-style: %s; font-weight: %d; font-display: block; "
    "src: url(data:font/woff2;base64,%s) format('woff2'); }"
    % (family, style, weight, _b64(os.path.join(FONT_DIR, fname)))
    for family, weight, style, fname in (
        ("Fraunces", 600, "normal", "fraunces-600-latin.woff2"),
        ("IBM Plex Sans", 400, "normal", "ibm-plex-sans-400-latin.woff2"),
        ("IBM Plex Sans", 400, "italic", "ibm-plex-sans-400-italic-latin.woff2"),
        ("IBM Plex Sans", 600, "normal", "ibm-plex-sans-600-latin.woff2"),
        ("IBM Plex Sans", 700, "normal", "ibm-plex-sans-700-latin.woff2"),
        ("IBM Plex Mono", 400, "normal", "ibm-plex-mono-400-latin.woff2"),
    )
)

VOCAB_MARK = _svg_img(os.path.join(LOGO_DIR, "oiml-logo_vocab-light.svg"), 64, "brandmark-img", "OIML SMART Vocabulary")
GLOBE_MARK = _svg_img(os.path.join(LOGO_DIR, "oiml-logo_globe-light.svg"), 16, "mark", "OIML")

CSS = """
@page { size: 1280px 720px; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #faf6ee; }
body { font-family: 'IBM Plex Sans', system-ui, sans-serif; color: #0a1628; }
.slide { width: 1280px; height: 720px; padding: 52px 72px; page-break-after: always; position: relative; overflow: hidden;
  background-color: #faf6ee;
  background-image: linear-gradient(rgba(10,22,40,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(10,22,40,.045) 1px, transparent 1px);
  background-size: 24px 24px; }
h1 { font-family: 'Fraunces', Georgia, serif; font-size: 54px; line-height: 1.08; margin: 0 0 18px; font-weight: 600; letter-spacing: -0.5px; color: #001e41; }
h2 { font-family: 'Fraunces', Georgia, serif; font-size: 34px; margin: 0 0 12px; font-weight: 600; letter-spacing: -0.3px; color: #001e41; }
h3 { font-size: 13px; margin: 0 0 8px; color: #004996; font-weight: 600; text-transform: uppercase; letter-spacing: 1.2px; }
p, li { font-size: 19px; line-height: 1.42; color: #3a4a63; margin: 0 0 9px; }
.small { font-size: 15px; color: #6b7a92; }
.kicker { color: #004996; font-size: 15px; letter-spacing: 3px; text-transform: uppercase; font-weight: 600; margin-bottom: 12px; }
.lead { font-size: 23px; color: #0a1628; max-width: 1040px; }
.why { font-size: 15.5px; line-height: 1.42; color: #6b7a92; margin: 0 0 14px; max-width: 1100px; }
.why b { color: #004996; font-weight: 600; }
.accent { color: #92400e; }
.sky { color: #004996; }
.cols { display: flex; gap: 36px; align-items: flex-start; }
.col { flex: 1; min-width: 0; }
ul { margin: 0 0 10px 22px; padding: 0; }
li { margin-bottom: 7px; }
.numbers { display: flex; gap: 28px; margin: 26px 0 10px; }
.num { flex: 1; background: #ffffff; border: 1px solid #ddd2bd; border-radius: 14px; padding: 18px 20px; }
.num b { display: block; font-family: 'Fraunces', Georgia, serif; font-size: 44px; color: #001e41; line-height: 1; margin-bottom: 8px; font-weight: 600; }
.num span { font-size: 16px; color: #6b7a92; }
pre.code { background: #ffffff; border: 1px solid #ddd2bd; border-left: 4px solid #004996; border-radius: 8px; padding: 12px 14px;
  font: 13px/1.4 'IBM Plex Mono', Menlo, Consolas, monospace; color: #1d2f4d; white-space: pre-wrap; word-break: break-word; margin: 0 0 12px; }
table { border-collapse: collapse; width: 100%; font-size: 15px; margin: 6px 0 12px; }
th { text-align: left; color: #6b7a92; font-weight: 600; font-size: 12px; text-transform: uppercase; letter-spacing: .8px; padding: 6px 10px; border-bottom: 1px solid #ddd2bd; }
td { padding: 6px 10px; border-bottom: 1px solid #ebe3d2; color: #2d3e59; vertical-align: top; }
td.n { text-align: right; font-variant-numeric: tabular-nums; color: #0a1628; }
.tag { display: inline-block; font-size: 13px; padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(0, 73, 150, 0.4); color: #004996; margin: 0 6px 6px 0; }
.ok { color: #024873; font-weight: 600; }
.warn { color: #92400e; font-weight: 600; }
.foot { position: absolute; left: 72px; right: 72px; bottom: 26px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: #6b7a92; border-top: 1px solid #ddd2bd; padding-top: 10px; }
.foot img.mark { height: 16px; width: auto; opacity: 0.9; }
.bar { display: flex; align-items: center; margin-bottom: 5px; font-size: 14px; }
.bar .lbl { width: 170px; color: #3a4a63; text-align: right; padding-right: 12px; }
.bar .track { flex: 1; background: #ebe3d2; height: 15px; border-radius: 4px; overflow: hidden; }
.bar .fill { height: 100%; background: linear-gradient(90deg, #004996, #4d8fe0); }
.bar .val { width: 70px; color: #0a1628; padding-left: 10px; font-variant-numeric: tabular-nums; }
.flow { display: flex; align-items: center; gap: 8px; margin: 8px 0 14px; flex-wrap: wrap; }
.flow .step { background: #ffffff; border: 1px solid #ddd2bd; border-radius: 10px; padding: 9px 13px; font-size: 15px; color: #0a1628; }
.flow .arr { color: #004996; font-size: 20px; }
.vflow { display: flex; flex-direction: column; gap: 7px; margin: 6px 0 12px; }
.vflow .step { font-size: 16px; }
table.tight td { padding: 4px 10px; }
.dense pre.code { font-size: 12.3px; line-height: 1.33; }
.side p, .side li { font-size: 15px; line-height: 1.4; }
.side li { margin-bottom: 6px; }
.dense p.small { font-size: 14px; }
table.tight { font-size: 14px; }
.brandmark { margin-bottom: 10px; }
.brandmark img { display: block; }
.title-slide h1 { font-size: 52px; color: #001e41; }
.title-slide .lead { font-size: 23px; color: #3a4a63; }
"""


def shot_img(name, alt):
    """A screenshot of the person-readable site, embedded so the HTML and the PDF are self-contained."""
    with open(os.path.join(CAP, "shots", name + ".png"), "rb") as f:
        data = base64.b64encode(f.read()).decode("ascii")
    return ('<img alt="' + esc(alt) + '" src="data:image/png;base64,' + data + '" '
            'style="width:800px;height:500px;object-fit:cover;object-position:top left;border-radius:10px;border:1px solid #ddd2bd;display:block">')


def side(intro, items, path):
    lis = "".join("<li>" + i + "</li>" for i in items)
    return ('<div class="side" style="width:308px;flex-shrink:0"><p>' + intro + "</p><ul>" + lis + "</ul>"
            '<p class="sky" style="margin-top:8px">' + path + "</p></div>")


def foot(n, left):
    return ('<div class="foot"><span>' + esc(left) + "</span><span>" + esc(golden["label"])
            + '</span><span>' + GLOBE_MARK + " " + str(n) + "</span></div>")


def bar_chart(rows, maxv):
    out = []
    for label, v in rows:
        out.append('<div class="bar"><div class="lbl">' + esc(label) + '</div><div class="track"><div class="fill" style="width:'
                   + format(max(1.5, 100 * v / maxv), ".1f") + '%"></div></div><div class="val">' + format(v, ",") + "</div></div>")
    return "".join(out)


def cite_list(answer, n=4):
    return esc(", ".join(c["register"] + " " + str(c.get("identifier") or c["uuid"]) for c in answer["citations"][:n]))


def edition_of(iri):
    return re.sub(r"^.*?/vocab/(vim-[0-9]{4})/.*$", r"\1", iri)


pages = load("pages")
conformance = load("conformance")
protocol_versions = load("mcp-card").get("protocol_versions") or []
front_door_steps = pages.get("frontDoorSteps", 0)


def conformance_class(class_id):
    """The service's own claim for one class, as published at /conformance."""
    return next((c for c in conformance.get("conformanceClasses", []) if c.get("id") == class_id), {})


def edition_year(iri):
    return edition_of(iri).split("-")[-1]


def register_name(reg_id):
    series, year = reg_id.split("-")
    return ("VIML " if series == "viml" else series.upper() + " ") + year


def edition_name(iri):
    return register_name(edition_of(iri))


def why(text):
    """One line on every feature slide: what the feature is useful for."""
    return '<p class="why"><b>Why it is useful:</b> ' + text + "</p>"


_lineage_note = conformance_class("lineage-supersession").get("evidenceNote", "")
_m = re.search(r"lineage coverage ([\d.]+)\s*\(([^)]*)\)", _lineage_note)
lineage_coverage = f"{float(_m.group(1)):.2f}" if _m else None
lineage_note = _m.group(2) if _m else ""
lineage_status = conformance_class("lineage-supersession").get("status", "")

_sparql_note = conformance_class("sparql-subset").get("evidenceNote", "")
_m = re.search(r"coverage ([\d.]+) of the defined (\d+)-item read surface", _sparql_note)
_n = re.search(r"read surface \(([^)]+)\)", _sparql_note)
sparql_covered, sparql_items, sparql_scope = (_m.group(1), _m.group(2), (_n.group(1) if _n else "")) if _m else (None, None, "")
sparql_limit = (
    "The service's own conformance report scores the read surface at <b>" + esc(str(sparql_covered))
    + "</b> of its defined " + esc(str(sparql_items)) + "-item surface"
    + (" (" + esc(str(sparql_scope)) + ")." if sparql_scope else ".")
) if sparql_covered else ""


def _clean_definition(row):
    return re.sub(r"\s+", " ", row["definition"]["value"]).strip()


first_change = next(((a, b) for a, b in zip(editions, editions[1:]) if _clean_definition(a) != _clean_definition(b)), None)
change_sentence = (
    "The wording first differs between " + edition_year(first_change[0]["entry"]["value"])
    + " and " + edition_year(first_change[1]["entry"]["value"]) + " — visible as data, not as a footnote."
    if first_change else "The wording is the same in every edition returned."
)
supersedes = next((e for e in lineage_mcp.get("lineage", []) if e.get("kind") == "supersedes"), None)
supersedes_sentence = "No supersession edge is modeled for the entry queried."
if supersedes:
    _to_register, _to_id = str(supersedes["to_uuid"]).split(":", 1)
    supersedes_sentence = (
        "VIM 2012 entry " + esc(supersedes["from_uuid"]) + ' <span class="sky">supersedes</span> '
        + esc(register_name(_to_register)) + " entry " + esc(_to_id)
        + " — an edge the dataset models, returned by <span class=\"sky\">/v1/concepts/"
        + esc(supersedes["from_uuid"]) + "/lineage</span>, and rendered on the site as an edition-by-edition diff."
    )
verify_suites = " · ".join(sorted({a["proofSuite"] for a in verify["attestations"]}))
calib_names = sorted({edition_name(r["entry"]["value"]) for r in calib})
roles = (load("workflow-vim-2012").get("workflow") or {}).get("rolesAndResponsibilities", {})
role_rows = "".join(
    "<tr><td>" + esc(ROLE_LABEL.get(role, role)) + "</td><td>" + esc(holder.get("name", "")) + "</td></tr>"
    for role, holder in roles.items())


S = []


def slide(body, cls=""):
    S.append('<section class="slide ' + cls + '">' + body + "</section>")


tag_html = "".join('<span class="tag">' + esc(t["name"]) + "</span>" for t in tools)
rows_all = sorted(((r["id"], r["concept_count"]) for r in registers), key=lambda x: -x[1])
viml_rows = "".join("<tr><td>" + esc(r["title"] or r["id"]) + "</td><td class='n'>" + format(r["concept_count"], ",") + "</td></tr>" for r in viml)
vim_rows = "".join("<tr><td>" + esc(r["title"] or r["id"]) + "</td><td class='n'>" + format(r["concept_count"], ",") + "</td></tr>" for r in vim)
edition_rows = "".join("<tr><td>" + esc(edition_of(r["entry"]["value"])) + "</td><td>" + esc(r["definition"]["value"][:82]) + "…</td></tr>" for r in editions)
legal_rows = "".join("<tr><td>" + esc(r["lang"]["value"]) + "</td><td>" + esc(r["label"]["value"]) + "</td><td>" + esc(r["definition"]["value"][:48]) + "…</td></tr>" for r in legal)
entity_rows = "".join(
    "<tr><td>" + esc(e["name"]) + "</td><td>" + esc(e["kind"]) + "</td><td>"
    + esc(", ".join(ROLE_LABEL.get(r, r) for r in roles_of.get(e["uuid"], []))) + "</td><td class='n'>" + str(e["attestations"]) + "</td><td class='n'>"
    + (('<span class="ok">' + str(e["last_verification"]["verified"]) + " verified</span>") if e.get("last_verification") else "—") + "</td></tr>"
    for e in sorted(entities, key=lambda x: x["name"]))
semantic_rows = [{"designation": h["designation"], "register": h["register"], "score": h["score"]} for h in semantic_mcp[:3]]
verify_summary = {"summary": verify["summary"], "attestations": [a["type"] + " \u00b7 " + a["proofSuite"] + " \u00b7 " + ("valid" if a["valid"] else "not valid") for a in verify["attestations"]]}
kid = keys["keys"][0]["kid"]
cs = credential["credentialSubject"]; pr = credential["proof"]
def sq(s, n=10):
    return s if len(s) <= n else s[:n] + "…" + s[-4:]
credential_text = (
    "{\n"
    ' "type": ["' + '", "'.join(credential["type"]) + '"],\n'
    ' "issuer": "' + credential["issuer"] + '",\n'
    ' "issuanceDate": "' + credential["issuanceDate"] + '",\n'
    ' "credentialSubject": {\n'
    '   "id": "' + cs["id"] + '", "status": "' + str(cs["status"]) + '", "buildId": "' + str(cs["buildId"]) + '",\n'
    '   "designations": ' + json.dumps(cs["designations"], ensure_ascii=False) + ',\n'
    '   "contentSha256": "' + sq(str(cs["contentSha256"]), 12) + '"\n'
    " },\n"
    ' "proof": {\n'
    '   "cryptosuite": "' + pr["cryptosuite"] + '",\n'
    '   "verificationMethod": "' + pr["verificationMethod"] + '",\n'
    '   "proofPurpose": "' + pr["proofPurpose"] + '",\n'
    '   "proofValue": "' + pr["proofValue"] + '"\n'
    " }\n"
    "}")
entity_shown = [{k: e[k] for k in ("name", "kind", "status", "attestations", "last_verification")} for e in entity_mcp[:1]]
lang_list = esc(", ".join(l for l in langs if l))
calib_count = len(calib)

# 1 — title
slide(
    '<div class="brandmark">' + VOCAB_MARK + "</div>"
    '<div class="kicker">OIML · BIML — ' + esc(golden["date"]) + "</div>"
    '<h1>The vocabulary registers:<br>terminology you can<br><span class="sky">query, cite, ask, and verify</span></h1>'
    '<p class="lead">The International Vocabulary of Legal Metrology (VIML) and the International Vocabulary of Metrology (VIM), '
    "published as a machine-readable register: dereferenceable entries, edition lineage, SPARQL, MCP for AI agents, cited answers to "
    "natural-language questions, and cryptographically verifiable credentials. The service runs at vocab.oimlsmart.org.</p>"
    '<div class="numbers">'
    '<div class="num"><b>' + str(len(registers)) + "</b><span>registers served</span></div>"
    '<div class="num"><b>' + format(total_entries, ",") + "</b><span>entries</span></div>"
    '<div class="num"><b>' + str(len(langs)) + "</b><span>languages</span></div>"
    '<div class="num"><b>' + str(len(tools)) + "</b><span>MCP tools for agents</span></div></div>"
    '<p class="small">The responses on these slides are those of the production service on ' + esc(golden["date"]) + "; the response files accompany this deck.</p>"
    + foot(1, "OIML SMART Vocabulary"), "title-slide")

# 2 — what live means
slide(
    "<h2>What the service provides</h2>"
    + why("one address for a term, and the same entry whether you are reading it in a browser or fetching it from software.")
    + '<div class="cols"><div class="col"><h3>One register engine, many vocabularies</h3><ul>'
    "<li><b>VIML</b> (1968, 2000, 2013, 2022) and <b>VIM</b> (1984–2012) alongside OIML recommendations, the SI units and quantities, and the CIE lighting vocabulary — "
    + str(len(registers)) + " registers in one service.</li>"
    "<li>Every entry has a permanent web address that returns JSON, JSON-LD, Turtle, TBX or CSV.</li>"
    '<li>Editions are linked: <span class="accent">supersession is modeled in the datasets that model it</span> and served as lineage data — the coverage figure is stated on the limits slide.</li>'
    '</ul></div><div class="col"><h3>Built for machines and for people</h3><ul>'
    "<li><b>SPARQL</b> over the register's model, every language.</li>"
    "<li><b>MCP</b>: the standard protocol AI agents use — " + str(len(tools)) + " tools.</li>"
    "<li><b>Ask the register</b>: answers grounded in entries, with citations.</li>"
    "<li><b>Verifiable credentials</b>: anyone can check that an entry or a role holder was signed by the register.</li>"
    "</ul></div></div>" + foot(2, "vocab.oimlsmart.org"))

# 3 — dereferenceable entries
slide(
    "<h2>Every entry is a record with a web address</h2>"
    + why("you cite a definition by an address that keeps resolving, and receive it in the format your tool reads — no copying out of a PDF.")
    + '<p class="lead">The service requires no login, and no scraping is needed: one identifier, negotiated by content type.</p>'
    + code(CURL_ENTRY, 900)
    + "<h3>One base, lossless bulk</h3><ul>"
    '<li><b>One canonical base.</b> Every identifier, the sitemap and every <span class="sky">/id/</span> redirect resolve on <span class="sky">vocab.oimlsmart.org</span> — site, data and API share one identity.</li>'
    "<li>Each register exports as JSON-LD, Turtle, CSV and a GCR editing package; the service publishes <b>DCAT</b> catalogs and <b>PROV-O</b> build provenance.</li>"
    'Conformance is self-reported and machine-checkable at <span class="sky">/conformance</span>; the API contract is OpenAPI 3.1 at <span class="sky">/openapi.json</span>.</li></ul>'
    + foot(3, "FAIR identifiers · content negotiation · lossless exports"))

# 4 — at a glance
slide(
    "<h2>The register at a glance</h2>"
    + why("you see at once which editions exist and how large each one is, before you open any of them.")
    + '<div class="cols"><div class="col"><h3>VIML — legal metrology</h3>'
    "<table><tr><th>Edition</th><th style=\"text-align:right\">Entries</th></tr>" + viml_rows + "</table>"
    "<h3>VIM — general metrology</h3>"
    "<table><tr><th>Edition</th><th style=\"text-align:right\">Entries</th></tr>" + vim_rows + "</table>"
    '</div><div class="col"><h3>Entries per register (all ' + str(len(registers)) + ")</h3>" + bar_chart(rows_all, rows_all[0][1])
    + '<p class="small">Languages across the register: ' + lang_list + ".</p></div></div>"
    + foot(4, "vocab.oimlsmart.org/v1/registers"))

# 5 — editions are data
slide(
    "<h2>Editions are data, not PDFs</h2>"
    + why("you can check how a definition read in an earlier edition without owning every printed edition.")
    + '<div class="cols"><div class="col"><h3>One question, every edition</h3>'
    + '<p class="small">"What did VIM 1.1 say, in English, in each edition?" — one SPARQL query, the definition per edition:</p>'
    + code(Q_EDITIONS, 520)
    + '<p class="small">Result: ' + str(len(editions)) + " editions. " + change_sentence + "</p></div>"
    + '<div class="col"><table><tr><th>Edition</th><th>Definition (opening)</th></tr>' + edition_rows + "</table>"
    + "<h3>Supersession chains</h3>" + supersedes_sentence + "</div></div>"
    + foot(5, "vocab.oimlsmart.org/sparql"))

# 6 — SPARQL
slide(
    "<h2>Query it: SPARQL over the whole model</h2>"
    + why("one question covers all languages and editions — for example every place a term is defined — instead of browsing register by register.")
    + '<div class="cols"><div class="col"><h3>Multilingual, by design</h3>' + code(Q_LEGAL, 520)
    + "<table><tr><th>Lang</th><th>Term</th><th>Definition (opening)</th></tr>" + legal_rows + "</table></div>"
    + '<div class="col"><h3>Across editions and tenants</h3>' + code(Q_CALIB, 420)
    + '<p class="small">Returns the ' + esc(" and ".join(calib_names)) + " entries in one result (" + str(calib_count) + " rows); the same query over <span class=\"sky\">cie-</span> or <span class=\"sky\">oiml-</span> crosses tenants.</p>"
    + "<h3>Limits, as the service reports them</h3>"
    + sparql_limit
    + " A query has a time limit and a solution ceiling — a whole-store scan is refused with a problem report, not a timeout.</div></div>"
    + foot(6, "vocab.oimlsmart.org/sparql"))

# 7 — MCP
slide(
    "<h2>For AI agents: the Model Context Protocol</h2>"
    + why("an AI assistant answers from the vocabulary itself and cites its entries, instead of answering from memory.")
    + 'Any MCP client (Claude, a coding agent, your own tool) connects to <span class="sky">https://vocab.oimlsmart.org/mcp</span> and gets these tools:'
    + '<div style="margin:8px 0 12px">' + tag_html + "</div>"
    + '<div class="cols"><div class="col"><h3>tools/call — get_lineage</h3>' + code(lineage_mcp, 440) + "</div>"
    + '<div class="col"><h3>tools/call — search_concepts_semantic</h3>' + code(semantic_rows, 330)
    + '<p class="small">A description in plain words returns the term: "instrument that shows the value of a quantity" → <i>'
    + esc(semantic_mcp[0].get("designation", "")) + "</i>.</p></div></div>"
    + foot(7, "vocab.oimlsmart.org/mcp · protocol " + esc(" / ".join(protocol_versions))))

# 8 — ask
flow = '<div class="flow"><div class="step">question</div><div class="arr">→</div><div class="step">embed question + key terms</div><div class="arr">→</div><div class="step">retrieve entries</div><div class="arr">→</div><div class="step">read the entries\' own definitions</div><div class="arr">→</div><div class="step">answer over that context only</div></div>'
slide(
    "<h2>Ask the register — answers with citations, or a plain \"no\"</h2>"
    + why("you ask in plain words and get an answer that names the concepts it came from — or a plain \"no entry\", never an invented one.")
    + flow
    + '<div class="cols"><div class="col"><h3>"What is legal metrology?"</h3>'
    + '<p class="lead">“' + esc(ask["legal"]["answer"][:230]) + '…”</p>'
    + '<p class="small">Cites: ' + cite_list(ask["legal"]) + "</p>"
    + '<h3>"Qu\'est-ce qu\'un mesurande ?"</h3>'
    + "<p>“" + esc(ask["french"]["answer"][:150]) + "…”</p></div>"
    + '<div class="col"><h3>"What is the capital of Australia?"</h3>'
    + '<p class="warn">“' + esc(ask["refusal"]["answer"][:170]) + "…”</p>"
    + '<p class="small">When no entry matches, no text is generated: the model sees nothing but register entries.</p>'
    + "<h3>Guardrails</h3><ul class=\"small\"><li>one retrieval, at most one generation per question</li>"
    + "<li>a daily budget; retrieval-only mode never charges it</li>"
    + '<li>available through the API and as the MCP tool <span class="sky">ask_register</span></li></ul></div></div>'
    + foot(8, "vocab.oimlsmart.org/v1/ask"))

# 9 — credentials
slide(
    "<h2>Verifiable credentials — a copy can be proved authentic</h2>"
    + why("a definition you downloaded, forwarded or quoted can be checked against the register's own key — altered copies read “invalid”, outdated ones “stale”.")
    + '<div class="cols" style="gap:28px"><div class="col" style="flex:1.4"><h3>The credential for VIML 2022 entry 1.01</h3>' + code(credential_text, 790)
    + '<p class="small">Signed by the register over canonical JSON; the subject states only what the register itself states.</p></div>'
    + '<div class="col"><h3>Anyone can verify — anonymously</h3>' + code(VERIFY_CURL + json.dumps(verify_summary, indent=1), 420)
    + '<p class="small">Public keys at <span class="sky">/v1/keys</span> (kid <span class="sky">' + esc(kid) + '</span>). Tampering → <span class="warn">invalid</span>; past validity → <span class="warn">stale</span>; '
    + 'an unreachable issuer → <span class="warn">unresolvable</span> — the service never reports a silent pass.</p>'
    + '<p class="small">Proof suite in production: <b>' + esc(verify_suites) + '</b>; ML-DSA (post-quantum) is implemented and tested, awaiting the runtime.</p></div></div>'
    + foot(9, "vocab.oimlsmart.org/v1/keys"), "dense")

# 10 — recognized entities
slide(
    "<h2>Recognized entities</h2>"
    + why("you can see who the register's procedure names for each role — and verify each recognition yourself.")
    + "Read from the VIM register's own procedure configuration; each recognized with a credential."
    "<table class=\"tight\"><tr><th>Entity</th><th>Kind</th><th>Recognized as</th><th style=\"text-align:right\">Credentials</th><th style=\"text-align:right\">Last verification</th></tr>" + entity_rows + "</table>"
    '<div class="cols"><div class="col"><h3>MCP: resolve_entity "JCGM"</h3>' + code(entity_shown, 170) + "</div>"
    '<div class="col"><h3>Third-party attestations</h3>'
    "An outside body's credential can be <b>recorded</b> against an item, verbatim, with its provenance. "
    "The register <b>never vouches</b> for it: verification resolves the issuer's key and reports the outcome.</div></div>"
    + foot(10, "vocab.oimlsmart.org/v1/entities"))

# 11 — governance
slide(
    "<h2>Governance is configuration, and it is public</h2>"
    + why("who may accept a change is public configuration, not a private arrangement.")
    + '<div class="cols"><div class="col"><h3>Roles declared by the register owner</h3>'
    "<table><tr><th>Role</th><th>Held by</th></tr>' + role_rows + '</table>"
    'The procedure is a validated configuration (FERIN machine profile) at <span class="sky">/v1/registers/vim-2012/workflow</span>; changing who may accept a change is a reviewed configuration change.</p>'
    '</div><div class="col"><h3>Change path</h3>'
    '<div class="flow"><div class="step">proposal</div><div class="arr">→</div><div class="step">review</div><div class="arr">→</div><div class="step">accept</div><div class="arr">→</div><div class="step">merged (PR)</div><div class="arr">→</div><div class="step">new build</div></div>'
    "<ul><li>Proposals carry an append-only event log; acceptance fires a merge into the dataset repository; the service rebuilds and switches builds atomically.</li>"
    "<li>Every build is provenance-recorded (PROV-O) and listed in the DCAT catalog; a stale-review sweep flags entries past their review window.</li>"
    "<li>Writes are gated by the owner's identity provider (OIDC) or an admin token — the server never holds a human's credentials.</li></ul></div></div>"
    + foot(11, "vocab.oimlsmart.org/v1/registers/vim-2012/workflow"))

# 12 — quality gates
slide(
    "<h2>The checks a release passes</h2>"
    + why("you can see what was tested before the data you were using was served — and the evidence log records each claim with its URL.")
    + '<div class="cols"><div class="col"><h3>Golden suite — ' + esc(golden["summary"]) + "</h3>"
    "Every deploy runs a suite of real requests against both origins: API reads, search (keyword, semantic, cross-lingual), exports for all "
    + str(len(registers)) + " registers, SPARQL, MCP, lineage, citations, the static site, sitemap origin, <span class=\"sky\">ask</span>, <span class=\"sky\">keys</span>, <span class=\"sky\">entities</span> and <span class=\"sky\">credential verification</span>.</p>"
    + code(golden["tail"], 300)
    + "<h3>Data gates</h3><ul><li>SHACL shapes are published and validated at ingest; the result is recorded per build.</li><li>Re-ingesting is idempotent; duplicate rows and misfiled classes have been caught and fixed by these checks.</li></ul></div>"
    '<div class="col"><h3>When the service cannot answer</h3><ul>'
    "<li><b>Empty means empty.</b> Lineage is reported only where a dataset models it; the coverage figure is computed over the whole database.</li>"
    "<li><b>Unavailable means unavailable.</b> A missing key, an unreachable issuer or a spent budget each return a Problem Details document saying which.</li>"
    "<li>The evidence log records each claim with the URL that proves it, including corrections made along the way.</li></ul></div></div>"
    + foot(12, "vocab.oimlsmart.org/conformance"))

# 13 — limits
slide(
    '<h2>What this is not (yet)</h2>'
    + why("you know exactly where not to rely on the service; each gap is a known, stated one with an owner.")
    + '<div class="cols"><div class="col"><ul>'
    '<li><b>Revocation status lists are not fetched.</b> A credential that points at one reports <span class="warn">unresolvable</span> until the issuer\'s list is reachable.</li>'
    "<li><b>Post-quantum signing awaits the runtime.</b> ML-DSA is implemented and tested; the edge does not expose it yet.</li>"
    "<li><b>SPARQL is a subset.</b> Named graphs are supported (GRAPH, FROM, FROM NAMED); a whole-store scan is refused with a report, not a timeout. " + sparql_limit + "</li></ul></div>"
    '<div class="col"><ul><li><b>Entity shapes are not yet vendored.</b> Recognized entities have pages, an API and verification; their SHACL shapes and the <span class="sky">re:</span> module are pending in concept-model.</li>'
    "<li><b>The SI registers carry no modeled supersession.</b> Their datasets are single-edition, so there is no edition lineage to model.</li>"
    "<li><b>First requests are slow.</b> A cold SPARQL instance builds its index on first use, and a generated answer takes several seconds.</li>"
    "<li><b>Operational owner gates remain.</b> Editorial publishing and review-sweep email need the owner's secrets; the www → vocab redirect rule and the w3id permalink need the owner's accounts.</li></ul></div></div>"
    '<p class="lead" style="margin-top:12px">Each of these is a known, stated gap with an owner; none is a silent failure.</p>'
    + foot(13, "Limits, as of " + golden["date"]))

# 14 — the front door
slide(
    "<h2>The front door teaches</h2>"
    + why("a new visitor lands on one page that says what the registers are and hands them to the right surface — with the house theme, remembered.")
    + '<div class="cols" style="gap:28px;align-items:flex-start"><div style="flex-shrink:0">' + shot_img("root", "The front door page.") + "</div>"
    + '<div class="side" style="width:308px;flex-shrink:0"><p>The bare domain is a person-readable home for the whole service. The serving worker renders it from this deployment\'s own site configuration — the name, the marks, the palette and the type included — so nothing about this deployment is written into the server.</p><ul>'
    + "<li><b>How to use this site</b> — " + esc(str(front_door_steps)) + " worked tasks, each linking into the browser.</li>"
    + "<li><b>The registers</b> — grouped by series, with concept counts and direct downloads.</li>"
    + "<li><b>One question box</b> — hands over to Ask with the question prefilled.</li>"
    + "<li><b>Light and dark</b> — the house preference, remembered across visits.</li></ul></div></div>"
    + foot(14, "vocab.oimlsmart.org"))

# 15 — the site itself
slide(
    "<h2>Every claim has a page</h2>"
    + why("each capability is a page you can open, try, and link to — the deck's claims and the site's pages are the same pages.")
    + '<div class="cols" style="gap:28px;align-items:flex-start"><div style="flex-shrink:0">' + shot_img("home", "The browser landing page.") + "</div>"
    '<div class="side" style="width:308px;flex-shrink:0"><p>On the landing page, the register’s own question box sits in the hero, and what the browser can do follows directly beneath it, within one screen on a laptop.</p><ul>'
    "<li><b>Ask</b> — retrieval first, a budgeted cited answer second, an honest no otherwise.</li>"
    "<li><b>SPARQL</b> — the three queries above, runnable.</li>"
    "<li><b>Entities</b> — who the procedure names, with roles; verify on the page.</li>"
    "<li><b>Agents</b> — the MCP endpoint and its tool list, read from the endpoint.</li>"
    "<li><b>Conformance</b> — every claim with its evidence.</li></ul>"
    '<p class="small" style="margin-top:8px"><span class="sky">Demo path:</span> Home → Ask (answer, ~' + esc(str(pages["askSeconds"])) + ' s) → SPARQL → Entities → Verify → Conformance.</p>'
    '<p class="small">' + esc(showcase["tail"]) + "</p></div></div>"
    + foot(15, "vocab.oimlsmart.org/vocab"))

# 16 — ask
slide(
    "<h2>Ask, and read where the answer comes from</h2>"
    + why("you read the answer next to the concepts it cites, so checking it is one click, not a search.")
    + '<div class="cols" style="gap:28px;align-items:flex-start"><div style="flex-shrink:0">' + shot_img("ask", "An answered question in the browser.") + "</div>"
    + side("The question was typed on the landing page; retrieval ran at once, and the answer was generated only from the entries cited under it.",
           ["A question with no matching entry is refused, not answered.",
            "One retrieval, at most one answer; a daily budget; retrieval never charges it.",
            "The same through the API and as the MCP tool <span class='sky'>ask_register</span>."],
           "vocab.oimlsmart.org/vocab/ask") + "</div>"
    + foot(16, "vocab.oimlsmart.org/vocab/ask"))

# 17 — verify
slide(
    "<h2>Any entry can be checked — by anyone</h2>"
    + why("anyone — not only the register — can confirm an entry is the authentic, unaltered, current text.")
    + '<div class="cols" style="gap:28px;align-items:flex-start"><div style="flex-shrink:0">' + shot_img("verify", "Entry verification in the browser.") + "</div>"
    + side("On VIML 2022 entry 1.01, “Check credentials” asks the register's anonymous verification read model.",
           ["<b>" + esc(str(pages["verifySummary"])) + "</b> — the page's own check, re-run at capture time.",
            "Tampering → <span class='warn'>invalid</span>; past validity → <span class='warn'>stale</span>; an unreachable issuer → <span class='warn'>unresolvable</span>. The service never reports a silent pass.",
            esc(verify_suites) + " today; ML-DSA (post-quantum) is implemented and tested, awaiting the runtime."],
           "vocab.oimlsmart.org/vocab/dataset/viml-2022/concept/1.01") + "</div>"
    + foot(17, "vocab.oimlsmart.org/vocab/dataset/viml-2022/concept/1.01"))

# 18 — entities
slide(
    "<h2>Who the register says is who</h2>"
    + why("roles and recognitions are public data with verifiable credentials, not assertions only insiders can check.")
    + '<div class="cols" style="gap:28px;align-items:flex-start"><div style="flex-shrink:0">' + shot_img("entities", "The recognized entities page.") + "</div>"
    + side("The organizations the VIM's published procedure names, with the roles it assigns them.",
           ["Read from the register's own procedure configuration — nothing invented.",
            "Each carries a recognition credential; verify it anonymously on the page.",
            "Third-party attestations are recorded verbatim with provenance; the register never vouches for them."],
           "vocab.oimlsmart.org/vocab/entities") + "</div>"
    + foot(18, "vocab.oimlsmart.org/vocab/entities"))

# 19 — conformance
slide(
    "<h2>Every claim, with its evidence</h2>"
    + why("every claim the service makes links to what proves it — the sheet cannot claim anything the service does not report.")
    + '<div class="cols" style="gap:28px;align-items:flex-start"><div style="flex-shrink:0">' + shot_img("conformance", "The conformance sheet.") + "</div>"
    + side("The register's own claim sheet, rendered from GET /conformance.",
           ["Each class states pass or partial, and links to what proves it.",
            "Lineage is reported <span class='warn'>" + esc(str(lineage_status)) + "</span> — coverage " + esc(str(lineage_coverage)) + " — " + esc(str(lineage_note)) + ".",
            "The page cannot claim anything the service does not report."],
           "vocab.oimlsmart.org/vocab/conformance") + "</div>"
    + foot(19, "vocab.oimlsmart.org/vocab/conformance"))

# 20 — links
slide(
    '<div class="kicker">Try it</div><h2>Links</h2><table>'
    '<tr><td>Site</td><td><span class="sky">https://vocab.oimlsmart.org/vocab/</span></td></tr>'
    '<tr><td>Showcase</td><td><span class="sky">/vocab/ask</span> · <span class="sky">/vocab/sparql</span> · <span class="sky">/vocab/entities</span> · <span class="sky">/vocab/agents</span> · <span class="sky">/vocab/conformance</span></td></tr>'
    '<tr><td>API</td><td><span class="sky">https://vocab.oimlsmart.org/v1/registers</span> · <span class="sky">/openapi.json</span></td></tr>'
    '<tr><td>SPARQL</td><td><span class="sky">https://vocab.oimlsmart.org/sparql?query=…</span></td></tr>'
    '<tr><td>MCP</td><td><span class="sky">https://vocab.oimlsmart.org/mcp</span></td></tr>'
    '<tr><td>Ask</td><td><span class="sky">https://vocab.oimlsmart.org/v1/ask?q=What+is+legal+metrology?</span></td></tr>'
    '<tr><td>Verify</td><td><span class="sky">POST https://vocab.oimlsmart.org/v1/registers/viml-2022/verify</span> ' + esc(VERIFY_BODY) + "</td></tr>"
    '<tr><td>Keys</td><td><span class="sky">https://vocab.oimlsmart.org/v1/keys</span></td></tr>'
    "<tr><td>Evidence</td><td>glossarist/glossarist-server · docs/EVIDENCE.md</td></tr></table>"
    '<p class="small" style="margin-top:18px">The responses on these slides are from the production service on ' + esc(golden["date"]) + "; the response files and the build script are in this folder.</p>"
    + foot(20, "OIML · BIML"))

doc = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The VIML register</title>'
       '<meta name="viewport" content="width=1280"><style>' + FONTS + CSS + "</style></head><body>" + "".join(S) + "</body></html>")
with open(OUT, "w", encoding="utf-8") as f:
    f.write(doc)
print("wrote", OUT, "(" + str(len(S)) + " slides)")
