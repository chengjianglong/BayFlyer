// Renders the README's weather, challenge and Bay-traffic images into docs/media/.
// Usage: node scripts/readme-features.mjs [baseUrl]   (stable build :4173 by default; live traffic needs the proxy)
import puppeteer from "puppeteer-core";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? process.env.BASE ?? "http://localhost:4173/";
const out = "test-output/readme-features";
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1600, height: 900 },
  protocolTimeout: 600_000,
});
const page = await browser.newPage();
await page.goto(`${base}?autostart&record`);
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
const settle = async (seconds = 1) => {
  await page.evaluate(() => window.bayflyer.frame(0, 30000));
  for (let i = 0; i < seconds * 30; i++) await page.evaluate(() => window.bayflyer.frame(1 / 30, 200));
  await page.evaluate(() => window.bayflyer.frame(0, 20000));
};
const fly = (v) =>
  page.evaluate((v) => {
    const f = window.bayflyer;
    f.timeOfDay.hours = v.time;
    f.teleport({ name: "shot", lon: v.lon, lat: v.lat, heightMsl: v.alt, heading: v.heading }, 70, 0.55);
    f.autopilot = { heading: v.heading, altitudeMsl: v.alt, throttle: 0.55 };
    f.setCameraMode(v.camera);
    if (v.orbit) Object.assign(f.camera.orbit, { yaw: v.orbit[0], pitch: v.orbit[1], distance: v.orbit[2], autoRotate: false });
  }, v);

// 1. Weather: the same view of the Golden Gate in each preset.
for (const wx of ["clear", "hazy", "marine", "overcast"]) {
  await page.evaluate((wx) => window.bayflyer.weather.set(wx), wx);
  await fly({ lon: -122.525, lat: 37.8095, alt: 420, heading: 72, time: 15.2, camera: "orbit", orbit: [160, 14, 22] });
  await settle(1);
  await page.screenshot({ path: `${out}/wx-${wx}.jpg`, type: "jpeg", quality: 92 });
}
await page.evaluate(() => window.bayflyer.weather.set("clear"));

// 2. Challenge: Golden Gate Run, lining up for the gate under the bridge.
await page.evaluate(() => window.bayflyer.startCourse("golden-gate-run"));
await page.waitForFunction(() => window.bayflyer.courses.status.total > 0, { timeout: 60_000 });
await fly({ lon: -122.4885, lat: 37.8183, alt: 45, heading: 80, time: 16.4, camera: "chase" });
await page.evaluate(() => {
  const c = window.bayflyer.courses;
  c.next = 2; // the gate under the bridge is next
  c.prevPos = undefined;
  c.paint();
  window.bayflyer.showUi?.();
});
await settle(1);
await page.screenshot({ path: `${out}/challenge.jpg`, type: "jpeg", quality: 92 });
await page.evaluate(() => window.bayflyer.courses.stop());

// 3. Ships: beside a container ship, then live traffic over SFO.
const ship = await page.evaluate(() => {
  const v = window.bayflyer.ships.vessels.find((v) => v.route.kind === "container-ship");
  const m = v.model.modelMatrix;
  return { x: m[12], y: m[13], z: m[14], fx: m[0], fy: m[1], fz: m[2] };
});
{
  const e2 = 6.69437999014e-3;
  const lat = (Math.atan2(ship.z, Math.hypot(ship.x, ship.y) * (1 - e2)) * 180) / Math.PI;
  const lon = (Math.atan2(ship.y, ship.x) * 180) / Math.PI;
  // Chase the ship from behind and to one side, along its heading.
  const r = Math.PI / 180, la = lat * r, lo = lon * r;
  const east = [-Math.sin(lo), Math.cos(lo), 0];
  const north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const f = [ship.fx, ship.fy, ship.fz];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const hdg = Math.atan2(dot(f, east), dot(f, north));
  const back = 650, side = 140;
  const dN = -Math.cos(hdg) * back - Math.sin(hdg) * side, dE = -Math.sin(hdg) * back + Math.cos(hdg) * side;
  await fly({ lon: lon + dE / (111320 * Math.cos(la)), lat: lat + dN / 111320, alt: 85, heading: (hdg / r + 360) % 360 - 8, time: 16.0, camera: "chase" });
  await page.evaluate(() => window.bayflyer.frame(0, 30000));
  for (let i = 0; i < 8; i++) await page.evaluate(() => window.bayflyer.frame(1 / 30, 200));
  await page.evaluate(() => window.bayflyer.frame(0, 20000));
  await page.screenshot({ path: `${out}/ships.jpg`, type: "jpeg", quality: 92 });
}
await page.evaluate(() => window.bayflyer.traffic.start());
await page.waitForFunction(() => window.bayflyer.traffic.count > 5, { timeout: 60_000 }).catch(() => {});
await fly({ lon: -122.3, lat: 37.585, alt: 700, heading: 320, time: 15.0, camera: "chase" });
await settle(2);
await page.screenshot({ path: `${out}/traffic.jpg`, type: "jpeg", quality: 92 });
console.log("traffic contacts:", await page.evaluate(() => window.bayflyer.traffic.count));
await browser.close();

const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
ff(["-i", `${out}/wx-clear.jpg`, "-i", `${out}/wx-hazy.jpg`, "-i", `${out}/wx-marine.jpg`, "-i", `${out}/wx-overcast.jpg`,
  "-filter_complex", "[0]scale=800:-2[a];[1]scale=800:-2[b];[2]scale=800:-2[c];[3]scale=800:-2[d];[a][b]hstack[t];[c][d]hstack[u];[t][u]vstack",
  "-q:v", "3", "docs/media/weather.jpg"]);
ff(["-i", `${out}/challenge.jpg`, "-vf", "scale=1280:-2", "-q:v", "3", "docs/media/challenge.jpg"]);
ff(["-i", `${out}/ships.jpg`, "-i", `${out}/traffic.jpg`, "-filter_complex", "[0]scale=800:-2[a];[1]scale=800:-2[b];[a][b]hstack", "-q:v", "3", "docs/media/bay-traffic.jpg"]);
console.log("Wrote docs/media/weather.jpg, challenge.jpg, bay-traffic.jpg");
