// Render deck.html → deck.pdf and report any slide whose content overflows
// the 1280×720 page (a slide that overflows is a slide that gets clipped).
// Also writes per-slide PNGs to ./preview/ for visual review.
// Playwright lives in the sibling concept-browser checkout by default;
// override with PLAYWRIGHT_MODULE, or install playwright locally.
async function loadChromium() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    "/Users/mulgogi/src/glossarist/concept-browser/node_modules/playwright/index.mjs",
    "playwright",
  ].filter(Boolean);
  for (const c of candidates) {
    try { return (await import(c)).chromium; } catch { /* next candidate */ }
  }
  throw new Error("playwright not found: set PLAYWRIGHT_MODULE or npm i playwright");
}
const chromium = await loadChromium();
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "deck.html"), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.setContent(html, { waitUntil: "load" });
await page.emulateMedia({ media: "print" });
const report = await page.evaluate(() =>
  [...document.querySelectorAll(".slide")].map((s, i) => {
    const foot = s.querySelector(".foot");
    const footTop = foot ? foot.getBoundingClientRect().top - s.getBoundingClientRect().top : 720;
    let lowest = 0;
    for (const el of s.querySelectorAll(":scope > *:not(.foot)")) {
      const r = el.getBoundingClientRect();
      lowest = Math.max(lowest, r.bottom - s.getBoundingClientRect().top);
    }
    return { slide: i + 1, contentBottom: Math.round(lowest), footerTop: Math.round(footTop), overflows: lowest > footTop - 6 };
  }),
);
mkdirSync(join(here, "preview"), { recursive: true });
for (let i = 0; i < report.length; i++) {
  await page.locator(".slide").nth(i).screenshot({ path: join(here, "preview", `slide-${String(i + 1).padStart(2, "0")}.png`) });
}
await page.pdf({ path: join(here, "deck.pdf"), width: "1280px", height: "720px", printBackground: true, margin: { top: "0", bottom: "0", left: "0", right: "0" }, preferCSSPageSize: true });
await browser.close();
for (const r of report) console.log(`${String(r.slide).padStart(2)}  content ${String(r.contentBottom).padStart(4)}px  footer ${r.footerTop}px  ${r.overflows ? "OVERFLOW" : "ok"}`);
const bad = report.filter((r) => r.overflows);
console.log(bad.length ? `OVERFLOWING: ${bad.map((r) => r.slide).join(", ")}` : "no overflow");
process.exit(bad.length ? 1 : 0);
