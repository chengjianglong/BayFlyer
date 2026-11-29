// Dev helper: open the game, run a JS snippet in the page, print the result, save a screenshot.
// Usage: node scripts/probe.mjs "<js expression>" [screenshot-name] [query]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const [expr = "1", shot = "probe", query = "autostart&spawn=0"] = process.argv.slice(2);
mkdirSync("test-output", { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto(`http://localhost:4173/?${query}`);
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 90_000 });
await new Promise((r) => setTimeout(r, 6000));
console.log(JSON.stringify(await page.evaluate(expr), null, 1));
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: `test-output/${shot}.png` });
await browser.close();
