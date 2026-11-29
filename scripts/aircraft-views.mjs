// Photographs the aircraft from several angles in the live scene (photo-orbit camera).
// Usage: dev server running, then node scripts/aircraft-views.mjs [time=14.5] [spawn=0]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const [time = "14.5", spawn = "0"] = process.argv.slice(2);
mkdirSync("test-output", { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1400, height: 800 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto(`http://localhost:5173/?autostart&camera=orbit&spawn=${spawn}&time=${time}`);
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 90_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(6000);
if (process.env.HIDE_HUD) {
  await page.addStyleTag({ content: ".hud, .help, .minimap { display: none !important; }" });
}
const views = [
  ["front34", 35, 10, 14],
  ["side", 90, 2, 15],
  ["rear34", 210, 18, 15],
  ["top", 160, 70, 18],
  ["below", 120, -18, 10],
];
for (const [name, yaw, pitch, distance] of views) {
  await page.evaluate((o) => Object.assign(window.bayflyer.camera.orbit, o, { autoRotate: false }), { yaw, pitch, distance });
  await sleep(1500);
  await page.screenshot({ path: `test-output/aircraft-${name}-${time}.png` });
}
// Exercise the control surfaces: hold right roll + pitch up and photograph from behind.
await page.evaluate(() => Object.assign(window.bayflyer.camera.orbit, { yaw: 180, pitch: 15, distance: 13 }));
await page.keyboard.down("ArrowRight");
await page.keyboard.down("ArrowDown");
await sleep(250);
await page.screenshot({ path: `test-output/aircraft-controls-${time}.png` });
await page.keyboard.up("ArrowRight");
await page.keyboard.up("ArrowDown");
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "No page errors.");
await browser.close();
