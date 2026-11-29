// App Store screenshots, at Apple's required sizes, with the touch interface:
//   iPhone 6.3" (2622 x 1206, required), iPhone 6.9" (2868 x 1320) and iPad 13" (2752 x 2064), landscape.
// Scenes: launch screen, Golden Gate flight, circling an address, marine layer, ring challenge.
// Output: docs/appstore/iphone-6.9/*.png and docs/appstore/ipad-13/*.png
// Usage: (stable build on :4173) node scripts/appstore-shots.mjs [url]
// For the real listing, build with your own Cesium ion token first (npx vite build --mode production),
// so Cesium's "default access token" notice isn't in the pictures.
import { webkit } from "playwright";
import { mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const base = process.argv[2] ?? "http://localhost:4173/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL = [
  // Required by App Store Connect: iPhone with Dynamic Island, medium display (6.1"/6.3"): 2622 x 1206.
  { dir: "docs/appstore/iphone-6.3", viewport: { width: 874, height: 402 }, scale: 3 },
  // Optional larger iPhone (6.9"): 2868 x 1320.
  { dir: "docs/appstore/iphone-6.9", viewport: { width: 956, height: 440 }, scale: 3 },
  { dir: "docs/appstore/ipad-13", viewport: { width: 1376, height: 1032 }, scale: 2 },
];
// ONLY=iphone-6.3 renders just that set.
const DEVICES = process.env.ONLY ? ALL.filter((d) => d.dir.endsWith(process.env.ONLY)) : ALL;
const browser = await webkit.launch();
for (const d of DEVICES) {
  mkdirSync(d.dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: d.viewport, deviceScaleFactor: d.scale, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" });
  await ctx.addInitScript(() => { try { localStorage.setItem("bayflyer.touchHelpSeen", "1"); } catch {} });
  const shot = async (p, name) => {
    // App Store Connect rejects screenshots with an alpha channel: flatten to RGB.
    const tmp = `${d.dir}/${name}.rgba.png`;
    await p.screenshot({ path: tmp });
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", tmp, "-pix_fmt", "rgb24", `${d.dir}/${name}.png`]);
    rmSync(tmp);
    console.log(`  ${d.dir}/${name}.png`);
  };

  // 1. Launch screen: Golden Gate at golden hour, flying on to an address.
  let p = await ctx.newPage();
  await p.goto(`${base}?to=${encodeURIComponent("Palace of Fine Arts, San Francisco")}`);
  await p.waitForFunction(() => window.bayflyer?.previewing, null, { timeout: 120_000 });
  await p.waitForFunction(() => /^Ready/.test(document.getElementById("start-status").textContent), null, { timeout: 120_000 }).catch(() => {});
  await sleep(6000);
  await p.waitForFunction(() => window.bayflyer.tileset.tilesLoaded, null, { timeout: 90_000 }).catch(() => {});
  await sleep(2000);
  await shot(p, "1-launch");
  await p.close();

  // In-flight scenes, rendered frame by frame (record mode) so every tile is sharp.
  p = await ctx.newPage();
  await p.goto(`${base}?record&spawn=0`);
  await p.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 120_000 });
  await p.evaluate(() => window.bayflyer.showUi(true));
  const settle = async (seconds = 1) => {
    await p.evaluate(() => window.bayflyer.frame(0, 40000));
    for (let i = 0; i < seconds * 30; i++) await p.evaluate(() => window.bayflyer.frame(1 / 30, 150));
    await p.evaluate(() => window.bayflyer.frame(0, 30000));
  };
  const fly = (v) =>
    p.evaluate((v) => {
      const f = window.bayflyer;
      f.timeOfDay.hours = v.time;
      f.weather.set(v.weather ?? "clear");
      f.teleport({ name: "shot", lon: v.lon, lat: v.lat, heightMsl: v.alt, heading: v.heading }, 70, 0.55);
      f.autopilot = { heading: v.heading, altitudeMsl: v.alt, throttle: 0.55 };
      f.setCameraMode(v.camera ?? "chase");
      if (v.orbit) Object.assign(f.camera.orbit, { yaw: v.orbit[0], pitch: v.orbit[1], distance: v.orbit[2], autoRotate: false });
    }, v);

  // 2. Past the Golden Gate, toward the city.
  await fly({ lon: -122.4905, lat: 37.8185, alt: 260, heading: 92, time: 16.2 });
  await settle(1.5);
  await shot(p, "2-golden-gate");

  // 3. Circling an address (the Palace of Fine Arts), found by search.
  await p.evaluate(() => { window.bayflyer.autopilot = null; window.__place = window.bayflyer.flyToPlace("Palace of Fine Arts, San Francisco"); });
  for (let i = 0; i < 160 && !(await p.evaluate(() => /Palace/.test(window.bayflyer.place?.label ?? ""))); i++) {
    await p.evaluate(() => window.bayflyer.frame(0, 500));
  }
  await p.evaluate(() => {
    const f = window.bayflyer, pl = f.place;
    f.timeOfDay.hours = 15.8;
    f.teleport({ name: "", lon: pl.lon + 300 / 88000, lat: pl.lat - 580 / 110574, heightMsl: pl.altMsl, heading: 70 }, 60, 0.4);
    f.setCameraMode("chase");
  });
  await settle(3);
  await shot(p, "3-any-address");
  await p.evaluate(() => document.getElementById("place-clear").click());

  // 4. The marine layer pouring in through the Golden Gate.
  await fly({ lon: -122.525, lat: 37.8095, alt: 420, heading: 72, time: 15.2, weather: "marine", camera: "orbit", orbit: [165, 14, 22] });
  await settle(1);
  await shot(p, "4-marine-layer");

  // 5. Ring challenge: lining up for the gate under the bridge.
  await p.evaluate(() => { window.bayflyer.weather.set("clear"); window.bayflyer.startCourse("golden-gate-run"); });
  await p.waitForFunction(() => window.bayflyer.courses.status.total > 0, null, { timeout: 60_000 });
  await fly({ lon: -122.4885, lat: 37.8183, alt: 45, heading: 80, time: 16.4 });
  await p.evaluate(() => { const c = window.bayflyer.courses; c.next = 2; c.prevPos = undefined; c.paint(); });
  await settle(1);
  await shot(p, "5-challenge");
  await p.close();
  await ctx.close();
}
await browser.close();
console.log("App Store screenshots written.");
