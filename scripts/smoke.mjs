// Browser smoke test: loads the game in Chrome, flies a little, and saves screenshots.
// Usage: npm run dev (in another terminal), then: node scripts/smoke.mjs [baseUrl]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:4173/";
const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = "test-output";
mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--window-size=1600,900"],
  defaultViewport: { width: 1600, height: 900 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));

const spawn = process.env.SPAWN ?? "0";
await page.goto(`${base}?autostart&spawn=${spawn}&time=14.5`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 90_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(10_000); // let tiles refine

const snap = async (name) => {
  await page.screenshot({ path: `${out}/${name}.png` });
  const s = await page.evaluate(() => ({
    crashed: window.bayflyer.crashed,
    speed: window.bayflyer.state.speed.toFixed(1),
    hud: [...document.querySelectorAll(".readout b")].map((b) => b.textContent).join(" | "),
    warning: document.getElementById("hud-warning").textContent,
  }));
  console.log(name, JSON.stringify(s));
};

await snap("1-spawn");

// Throttle up and bank right for a moment.
await page.keyboard.down("KeyW");
await page.keyboard.down("ArrowRight");
await sleep(500);
await page.keyboard.up("ArrowRight");
await sleep(4000);
await page.keyboard.up("KeyW");
await sleep(3000);
await snap("2-flying");

// Cockpit view.
await page.keyboard.press("KeyC");
await sleep(3000);
await snap("3-cockpit");
await page.keyboard.press("KeyC");

// Sunset: advance the clock.
for (let i = 0; i < 4; i++) await page.keyboard.press("KeyT");
await sleep(3000);
await snap("4-sunset");

// Night.
for (let i = 0; i < 6; i++) await page.keyboard.press("KeyT");
await sleep(3000);
await snap("5-night");

console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "No page errors.");
await browser.close();
