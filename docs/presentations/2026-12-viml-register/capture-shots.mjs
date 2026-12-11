// Capture the person-readable site as it actually looks, for the deck.
// Each shot is a real page in a real browser against the live register,
// 800×520 CSS px at 2x, with the page driven into the state the slide shows
// (an answered question, a verified credential, the entity list, …).
// Usage: node capture-shots.mjs https://vocab.oimlsmart.org/vocab <out-dir>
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
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = (process.argv[2] || "https://vocab.oimlsmart.org/vocab").replace(/\/$/, "");
const out = process.argv[3] || "capture/shots";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 520 }, deviceScaleFactor: 2 });
const go = (path) => page.goto(`${base}${path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
// What the pages themselves say, kept beside the screenshots so a slide can
// quote a figure the service rendered rather than one typed by hand.
const pages = {};

await page.goto(`${new URL(base).origin}/`, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.locator('form[action="/vocab/ask"]').waitFor({ timeout: 20000 });
await page.waitForTimeout(600);
pages.frontDoorSteps = await page.locator(".rows > li").count();
await page.screenshot({ path: `${out}/root.png` });
console.log("root.png");

await go("/");
await page.getByTestId("home-ask-input").waitFor({ timeout: 20000 });
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/home.png` });
console.log("home.png");

await go("/ask?q=What%20is%20legal%20metrology%3F");
await page.locator("a[href*='/concept/']").first().waitFor({ timeout: 45000 });
const answerStarted = Date.now();
await page.getByTestId("ask-answer").click();
await page.getByTestId("ask-answer-panel").waitFor({ timeout: 90000 });
pages.askSeconds = Number(((Date.now() - answerStarted) / 1000).toFixed(1));
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/ask.png` });
console.log("ask.png");

await go("/dataset/viml-2022/concept/1.01");
await page.getByTestId("verify-button").click();
await page.getByTestId("verify-result").waitFor({ timeout: 45000 });
pages.verifySummary = (await page.getByTestId("verify-result").innerText()).split("\n").map((l) => l.trim()).find(Boolean) ?? "";
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/verify.png` });
console.log("verify.png");

await go("/entities?register=vim-2012");
await page.getByTestId("entity-card").first().waitFor({ timeout: 30000 });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/entities.png` });
console.log("entities.png");

await go("/conformance");
await page.getByTestId("conformance-list").waitFor({ timeout: 30000 });
const cards = await page.locator("[data-testid='conformance-list'] > div").allInnerTexts();
pages.lineageCard = (cards.find((c) => /lineage/i.test(c)) ?? "").replace(/\s+/g, " ").trim();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/conformance.png` });
console.log("conformance.png");

writeFileSync(join(out, "..", "pages.json"), JSON.stringify(pages, null, 1) + "\n");
console.log("pages.json");

await browser.close();
