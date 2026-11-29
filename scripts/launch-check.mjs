// Launch screen check: renders the live-preview start screen on Mac (Chrome) and iPad/iPhone (WebKit),
// changes destination and time of day, then takes off. Screenshots -> test-output/launch/.
// Usage: stable build served on :4173, then node scripts/launch-check.mjs
import puppeteer from "puppeteer-core";
import { webkit, devices } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:4173/";
mkdirSync("test-output/launch", { recursive: true });
let failures = 0;
const check = (cond, msg) => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(tag, page, click) {
  console.log(tag);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.bayflyer && document.querySelectorAll(".dest-card").length > 0, null, { timeout: 120_000 }).catch(() => {});
  await page.waitForFunction(() => /Ready|Streaming/.test(document.getElementById("start-status").textContent), null, { timeout: 60_000 }).catch(() => {});
  await sleep(6000);
  check(await page.evaluate(() => window.bayflyer?.previewing === true), "live 3D preview runs behind the launch panel");
  await page.screenshot({ path: `test-output/launch/${tag}-1-launch.png` });
  // Pick East Bay -> Mt. Diablo, and Night.
  await click('#region-tabs button[data-region="East Bay"]');
  await click('.dest-card >> text=Mt. Diablo');
  await click('#tod button[data-tod="golden"]');
  await sleep(7000);
  const near = await page.evaluate(() => document.getElementById("preview-name").textContent);
  check(near === "Mt. Diablo", "choosing a destination moves the live preview there");
  await page.screenshot({ path: `test-output/launch/${tag}-2-diablo.png` });
  await click("#start-button");
  await page.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 30_000 }).catch(() => {});
  await sleep(3000);
  const flying = await page.evaluate(() => ({ ready: window.bayflyer.ready, startHidden: document.getElementById("start").hidden, near: document.getElementById("hud-spawn").textContent }));
  check(flying.ready && flying.startHidden && flying.near === "Mt. Diablo", `Take off starts the flight at the chosen destination (${flying.near})`);
  await page.screenshot({ path: `test-output/launch/${tag}-3-flying.png` });
  check(errors.length === 0, errors.length ? `page errors: ${errors.slice(0, 2).join(" | ")}` : "no page errors");
}

const chrome = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1440, height: 900 },
  protocolTimeout: 300_000,
});
const cp = await chrome.newPage();
await run("mac", cp, async (sel) => {
  if (sel.includes(">> text=")) {
    const [css, text] = sel.split(" >> text=");
    await cp.evaluate((css, text) => [...document.querySelectorAll(css)].find((e) => e.textContent.includes(text)).click(), css, text);
  } else await cp.click(sel);
});
await chrome.close();

const wk = await webkit.launch();
for (const [tag, dev] of [["ipad", "iPad Pro 11 landscape"], ["iphone", "iPhone 15 Pro landscape"], ["iphone-portrait", "iPhone 15 Pro"]]) {
  const ctx = await wk.newContext({ ...devices[dev] });
  const p = await ctx.newPage();
  await run(tag, p, (sel) => p.tap(sel.replace(" >> text=", ":has-text(\"").concat(sel.includes(">> text=") ? "\")" : "")));
  await ctx.close();
}
await wk.close();
console.log(failures ? `${failures} check(s) failed` : "All launch checks passed.");
process.exit(failures ? 1 : 0);
