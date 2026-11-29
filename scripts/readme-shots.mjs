// Captures the README's UI screenshots from the stable build (:4173):
// Mac in-flight HUD, travel menu, pause menu; iPhone launch + flight (landscape/portrait); iPad flight.
// Usage: npm run build && npx vite preview --port 4173, then node scripts/readme-shots.mjs
import puppeteer from "puppeteer-core";
import { webkit, devices } from "playwright";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const base = process.argv[2] ?? "http://localhost:4173/";
const raw = "test-output/readme";
mkdirSync(raw, { recursive: true });
mkdirSync("docs/media/mobile", { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jpg = (src, dest, width) =>
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, "-vf", `scale=${width}:-2`, "-q:v", "3", dest]);
const waitTiles = async (page, ms = 25000) => {
  await page.waitForFunction(() => window.bayflyer?.tileset?.tilesLoaded, null, { timeout: ms }).catch(() => {});
  await sleep(1500);
};

// --- Mac (Chrome) ---
const chrome = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1440, height: 900 },
  protocolTimeout: 300_000,
});
const cp = await chrome.newPage();
await cp.goto(`${base}?autostart&spawn=3&time=15.5`);
await cp.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
await sleep(4000);
await waitTiles(cp);
await cp.screenshot({ path: `${raw}/mac-flying.png` });
await cp.keyboard.press("KeyM");
await sleep(600);
await cp.screenshot({ path: `${raw}/mac-travel.png` });
await cp.keyboard.press("KeyM");
await cp.keyboard.press("Escape");
await sleep(600);
await cp.screenshot({ path: `${raw}/mac-pause.png` });
await chrome.close();
jpg(`${raw}/mac-flying.png`, "docs/media/gameplay-hud.jpg", 1280);
jpg(`${raw}/mac-travel.png`, "docs/media/travel-menu.jpg", 1100);
jpg(`${raw}/mac-pause.png`, "docs/media/pause-menu.jpg", 1100);

// --- iPhone / iPad (WebKit) ---
const wk = await webkit.launch();
async function phone(device, tag, { launchShot = true, flyShot = true } = {}) {
  const ctx = await wk.newContext({ ...devices[device] });
  const p = await ctx.newPage();
  await p.goto(base);
  await p.waitForFunction(() => window.bayflyer?.previewing, null, { timeout: 120_000 });
  await sleep(5000);
  await waitTiles(p);
  if (launchShot) await p.screenshot({ path: `${raw}/${tag}-launch.png` });
  if (flyShot) {
    await p.tap("#start-button");
    await p.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 60_000 });
    if (await p.isVisible("#touch-help-close")) await p.tap("#touch-help-close");
    await sleep(3000);
    await waitTiles(p);
    await p.screenshot({ path: `${raw}/${tag}-flying.png` });
  }
  await ctx.close();
}
await phone("iPhone 15 Pro landscape", "iphone");
await phone("iPhone 15 Pro", "iphone-portrait", { flyShot: false });
await phone("iPad Pro 11 landscape", "ipad", { launchShot: false });
await wk.close();
jpg(`${raw}/iphone-launch.png`, "docs/media/mobile/iphone-launch.jpg", 900);
jpg(`${raw}/iphone-flying.png`, "docs/media/mobile/iphone-landscape.jpg", 900);
jpg(`${raw}/iphone-portrait-launch.png`, "docs/media/mobile/iphone-portrait.jpg", 420);
jpg(`${raw}/ipad-flying.png`, "docs/media/mobile/ipad-flying.jpg", 900);
console.log("README screenshots updated.");
