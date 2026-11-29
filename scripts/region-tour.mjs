// Visits destinations across the Bay Area and screenshots each (HUD + minimap), plus the travel menu.
// Usage: dev server running, then node scripts/region-tour.mjs [name filter...]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
mkdirSync("test-output/regions", { recursive: true });
const filters = process.argv.slice(2);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1600, height: 900 },
  protocolTimeout: 300_000,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto("http://localhost:5173/?autostart&time=15.5");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Travel menu screenshot.
await page.keyboard.press("KeyM");
await sleep(500);
await page.screenshot({ path: "test-output/regions/travel-menu.png" });
await page.keyboard.press("KeyM");

const points = await page.evaluate(async () => (await import("/src/geo.ts")).SPAWN_POINTS);
for (const [i, p] of points.entries()) {
  if (filters.length && !filters.some((f) => p.name.toLowerCase().includes(f.toLowerCase()))) continue;
  // Use the travel menu's buttons, like a player would.
  await page.keyboard.press("KeyM");
  await sleep(200);
  await page.evaluate((name) => [...document.querySelectorAll(".travel-regions button")].find((b) => b.textContent === name).click(), p.name);
  // Let tiles stream in (the plane keeps flying meanwhile).
  const t0 = Date.now();
  await sleep(1500);
  await page.waitForFunction(() => window.bayflyer.tileset.tilesLoaded, { timeout: 25_000 }).catch(() => {});
  await sleep(1500);
  const info = await page.evaluate(() => ({
    hud: [...document.querySelectorAll(".readout b")].map((b) => b.textContent).join(" | "),
    crashed: window.bayflyer.crashed,
  }));
  const file = `test-output/regions/${String(i).padStart(2, "0")}-${p.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
  await page.screenshot({ path: file });
  if (process.env.ZOOM_SHOT) {
    await page.keyboard.press("KeyZ");
    await sleep(300);
    await page.screenshot({ path: file.replace(".png", "-zoom.png") });
    await page.keyboard.press("KeyZ");
  }
  console.log(`${p.region.padEnd(18)} ${p.name.padEnd(28)} ${((Date.now() - t0) / 1000).toFixed(1)}s  ${info.crashed ? "CRASHED " : ""}${info.hud}`);
}
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "No page errors.");
await browser.close();
