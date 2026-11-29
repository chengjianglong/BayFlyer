// Checks every destination: highest terrain within 4 km ahead must be well below the spawn altitude.
// Usage: dev server running, then node scripts/check-destinations.mjs
import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1280, height: 720 },
  protocolTimeout: 600_000,
});
const page = await browser.newPage();
await page.goto("http://localhost:5173/?autostart");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
const points = await page.evaluate(async () => (await import("/src/geo.ts")).SPAWN_POINTS);
let bad = 0;
for (const p of points) {
  const profile = await page.evaluate((p) => window.bayflyer.terrainProfile(p.lon, p.lat, p.heading, 4000, 200), p);
  const known = profile.filter((h) => h !== null);
  const peak = known.length ? Math.max(...known) : NaN;
  const clearance = p.heightMsl - peak;
  const ok = known.length > 10 && clearance >= 150;
  if (!ok) bad++;
  console.log(`${ok ? "ok " : "LOW"} ${p.name.padEnd(28)} spawn ${String(p.heightMsl).padStart(5)} m  peak ahead ${String(peak).padStart(5)} m  clearance ${String(clearance).padStart(5)} m  (${known.length}/${profile.length} samples)`);
}
await browser.close();
console.log(bad ? `${bad} destination(s) need attention` : "All destinations clear the terrain ahead.");
process.exit(bad ? 1 : 0);
