// Live smoke for the showcase UI: every page a human will click on the
// announcement, exercised against a real browser and the live register API.
// Usage: node showcase-smoke.mjs https://vocab.oimlsmart.org/vocab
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

const base = (process.argv[2] || "https://vocab.oimlsmart.org/vocab").replace(/\/$/, "");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
// Resource-load console errors duplicate the response listener (and
// include the prefetch noise above); real script errors arrive via pageerror.
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text().slice(0, 160)}`); });
// Cloudflare Speed Brain prefetches the page's own links (resourceType
// "other"); a prefetch of an API link like /sparql without a query returns
// 400 and is not the page failing. Prefetches are exempt from the count.
page.on("response", (r) => { if (r.request().resourceType() !== "other" && r.status() >= 400) errors.push(`${r.status()} ${r.url()} (on ${page.url()})`); });

let pass = 0, fail = 0;
async function check(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail += 1;
    console.log(`FAIL ${name} — ${String(e.message).split("\n")[0].slice(0, 200)}`);
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
async function goto(path) {
  await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(800);
}

await check("home shows the capabilities strip, above the fold on a laptop", async () => {
  await goto("/");
  await page.getByTestId("home-capabilities").waitFor({ timeout: 15000 });
  const cards = await page.locator("[data-testid^='home-card-']").count();
  expect(cards >= 5, `expected >=5 capability cards, got ${cards}`);
  expect(await page.getByTestId("tools-menu").count(), "tools menu missing");
  const laptop = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await laptop.goto(`${base}/`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await laptop.getByTestId("home-capabilities").waitFor({ timeout: 20000 });
  const bottom = await laptop.getByTestId("home-capabilities").evaluate((e) => Math.round(e.getBoundingClientRect().bottom));
  expect(bottom <= 768, `the showcase strip ends at ${bottom}px — below the fold on a 1366×768 laptop`);
  await laptop.close();
});

await check("ask: retrieval returns cited entries", async () => {
  await goto("/ask");
  await page.getByTestId("ask-input").fill("What is legal metrology?");
  await page.getByTestId("ask-find").click();
  await page.locator("a[href*='/concept/']").first().waitFor({ timeout: 30000 });
  const cites = await page.locator("a[href*='/concept/']").count();
  expect(cites >= 1, "no citation cards rendered");
});

await check("ask: an answer is generated with citations (budgeted step)", async () => {
  await page.getByTestId("ask-answer").click();
  await page.getByTestId("ask-answer-panel").waitFor({ timeout: 60000 });
  const text = (await page.getByTestId("ask-answer-panel").innerText()).trim();
  expect(text.length > 40, "answer panel is empty");
});

await check("ask: an off-register question is refused, not answered", async () => {
  await goto("/ask");
  await page.getByTestId("ask-input").fill("What is the capital of Australia?");
  await page.getByTestId("ask-find").click();
  await page.getByTestId("ask-answer").click();
  await page.getByTestId("ask-answer-panel").waitFor({ timeout: 60000 });
  const text = await page.getByTestId("ask-answer-panel").innerText();
  expect(/no entry/i.test(text), `expected a grounded refusal, got: ${text.slice(0, 160)}`);
  expect(!/Canberra/i.test(text), "the answer names a capital — the grounding failed");
});

await check("sparql: the editions query returns rows", async () => {
  await goto("/sparql");
  await page.getByTestId("sparql-run").click();
  await page.locator("table tbody tr").first().waitFor({ timeout: 30000 });
  const rows = await page.locator("table tbody tr").count();
  expect(rows >= 4, `expected >=4 edition rows, got ${rows}`);
});

await check("entities: the register's recognized entities are listed", async () => {
  await goto("/entities?register=vim-2012");
  await page.getByTestId("entity-card").first().waitFor({ timeout: 30000 });
  const n = await page.getByTestId("entity-card").count();
  expect(n >= 6, `expected >=6 entities, got ${n}`);
});

await check("entity: anonymous verification succeeds", async () => {
  await goto("/entities/oiml-biml?register=vim-2012");
  await page.getByTestId("entity-attestation").first().waitFor({ timeout: 30000 });
  await page.getByTestId("entity-verify").click();
  await page.getByTestId("entity-verify-result").waitFor({ timeout: 30000 });
  const text = await page.getByTestId("entity-verify-result").innerText();
  expect(/\d+ verified/.test(text), `unexpected verification text: ${text.slice(0, 120)}`);
});

await check("agents: MCP tool list is fetched live", async () => {
  await goto("/agents");
  await page.getByTestId("agents-tools").waitFor({ timeout: 30000 });
  const tools = await page.locator("[data-testid='agents-tools'] > div").count();
  expect(tools >= 9, `expected >=9 MCP tools, got ${tools}`);
});

await check("conformance: every class is rendered", async () => {
  await goto("/conformance");
  await page.getByTestId("conformance-list").waitFor({ timeout: 30000 });
  const rows = await page.locator("[data-testid='conformance-list'] > div").count();
  expect(rows >= 10, `expected >=10 conformance classes, got ${rows}`);
});

await check("concept page: verify card verifies the entry", async () => {
  await goto("/dataset/viml-2022/concept/1.01");
  await page.getByTestId("verify-button").click();
  await page.getByTestId("verify-result").waitFor({ timeout: 30000 });
  const text = await page.getByTestId("verify-result").innerText();
  expect(/\d+ verified/.test(text), `unexpected verify text: ${text.slice(0, 120)}`);
});

await check("edition diff still renders", async () => {
  await goto("/dataset/vim-2012/diff/vim-2007/vim-2012");
  await page.getByText(/Edition diff:/).first().waitFor({ timeout: 30000 });
});

await check("home: the hero question box deep-links into retrieval", async () => {
  await goto("/");
  await page.getByTestId("home-ask-input").fill("What is a measurand?");
  await page.getByTestId("home-ask-button").click();
  await page.locator("a[href*='/concept/']").first().waitFor({ timeout: 45000 });
  expect(page.url().includes("/vocab/ask?q="), `expected the ask deep link, got ${page.url()}`);
  expect((await page.getByTestId("ask-answer").count()) === 1, "the explicit answer step is missing");
});

await check("mobile: every showcase page fits a 390px viewport", async () => {
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const path of ["/", "/ask", "/sparql", "/entities?register=vim-2012", "/conformance", "/agents"]) {
    await mobile.goto(`${base}${path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    await mobile.waitForTimeout(900);
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow <= 1, `${path} overflows horizontally by ${overflow}px`);
  }
  await mobile.close();
});

await browser.close();
console.log(`showcase smoke: ${pass} pass, ${fail} fail${errors.length ? `, page errors: ${errors.slice(0, 3).join(" | ")}` : ", no page errors"}`);
process.exit(fail ? 1 : 0);
