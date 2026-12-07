// Serve a built site tree locally and proxy the register API to production,
// so the exact build that will be deployed can be exercised in a browser
// before the serving switch. Static files come from the dist; every API
// surface (/v1, /sparql, /mcp, /conformance, /ontologies, /id, /dcat, /prov)
// and every POST go to the live service.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join } from "node:path";

const ROOT = process.argv[2];
const PORT = Number(process.argv[3] ?? 8899);
const API = (process.argv[4] ?? "https://vocab.oimlsmart.org").replace(/\/$/, "");
// Mount the build is compiled under ("vocab" for the register site, "" for a build at "/").
const MOUNT = (process.argv[5] ?? "vocab").replace(/^\/+|\/+$/g, "");
if (!ROOT) { console.error("usage: node preview-proxy.mjs <dist> [port] [api-base] [mount]"); process.exit(2); }
const PREFIX = MOUNT ? `/${MOUNT}/` : "/";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".jsonld": "application/ld+json", ".ttl": "text/turtle",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml",
  ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".csv": "text/csv", ".tbx": "application/xml",
};
const API_PATH = /^\/(v1|sparql|mcp|id|dcat|prov|ontologies|conformance|healthz)(\/|$)|^\/(openapi\.json|llms\.txt|llms-full\.txt)$/;

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://local");
  if (API_PATH.test(url.pathname)) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    try {
      const r = await fetch(`${API}${url.pathname}${url.search}`, { method: req.method, headers: { ...req.headers, host: new URL(API).host }, body });
      const out = Buffer.from(await r.arrayBuffer());
      const headers = {};
      for (const k of ["content-type", "cache-control", "etag", "link"]) { const v = r.headers.get(k); if (v) headers[k] = v; }
      res.writeHead(r.status, headers);
      res.end(out);
    } catch (e) {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ title: "proxy failed", detail: String(e?.message ?? e) }));
    }
    return;
  }
  if (MOUNT && url.pathname === "/") { res.writeHead(308, { location: PREFIX }); res.end(); return; }
  let rel = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : url.pathname.slice(1);
  if (rel === "") rel = "index.html";
  try {
    let file = join(ROOT, rel);
    const st = await stat(file);
    if (st.isDirectory()) file = join(file, "index.html");
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    try {
      const data = await readFile(join(ROOT, "404.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(data);
    } catch {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
    }
  }
}).listen(PORT, () => console.log(`preview: http://localhost:${PORT}${PREFIX}`));
