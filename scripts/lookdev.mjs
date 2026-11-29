// Renders fixed reference views (no HUD) for comparing visual changes.
// Usage: dev server running, then node scripts/lookdev.mjs <tag>   -> test-output/lookdev/<tag>-<view>.jpg
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const tag = process.argv[2] ?? "current";
mkdirSync("test-output/lookdev", { recursive: true });

const VIEWS = [
  // The user's reported framing: chase over Yerba Buena toward Oakland.
  { name: "oakland", lon: -122.372, lat: 37.808, alt: 300, heading: 100, time: 14.5, camera: "chase" },
  { name: "goldengate", lon: -122.4955, lat: 37.8175, alt: 260, heading: 85, time: 15.6, camera: "orbit", orbit: [150, 10, 15] },
  { name: "napa", lon: -122.3, lat: 38.32, alt: 700, heading: 325, time: 15.4, camera: "chase" },
  { name: "halfmoon", lon: -122.5, lat: 37.45, alt: 350, heading: 330, time: 16.3, camera: "chase" },
  { name: "sunset", lon: -122.357, lat: 37.8045, alt: 270, heading: 228, time: 16.75, camera: "chase" },
];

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
await page.goto(`${process.env.BASE ?? "http://localhost:4173/"}?autostart&record${process.env.QUERY ? "&" + process.env.QUERY : ""}`);
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
for (const v of VIEWS) {
  await page.evaluate((v) => {
    const f = window.bayflyer;
    f.timeOfDay.hours = v.time;
    f.teleport({ name: v.name, lon: v.lon, lat: v.lat, heightMsl: v.alt, heading: v.heading }, 70, 0.55);
    f.autopilot = { heading: v.heading, altitudeMsl: v.alt, throttle: 0.55 };
    f.setCameraMode(v.camera);
    if (v.orbit) Object.assign(f.camera.orbit, { yaw: v.orbit[0], pitch: v.orbit[1], distance: v.orbit[2], autoRotate: false });
  }, v);
  await page.evaluate(() => window.bayflyer.frame(0, 30000));
  // A second of flight so the chase camera settles, then a fully streamed frame.
  for (let i = 0; i < 30; i++) await page.evaluate(() => window.bayflyer.frame(1 / 30, 200));
  await page.evaluate(() => window.bayflyer.frame(0, 15000));
  await page.screenshot({ path: `test-output/lookdev/${tag}-${v.name}.jpg`, type: "jpeg", quality: 92 });
}
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : `Rendered ${VIEWS.length} views as "${tag}".`);
await browser.close();
