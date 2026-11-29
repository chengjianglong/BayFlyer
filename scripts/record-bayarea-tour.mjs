// Renders a cinematic tour of the whole Bay Area to renders/bayflyer-bayarea-tour.mp4.
// Needs the dev server (npm run dev) and ffmpeg. Usage: node scripts/record-bayarea-tour.mjs [--preview]
//   --preview renders every 6th frame at 960x540 for a quick look at framing.
import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

const preview = process.argv.includes("--preview");
const FPS = 30;
const STRIDE = preview ? 6 : 1;
const [W, H] = preview ? [960, 540] : [1920, 1080];
const framesDir = `renders/bayarea-frames${preview ? "-preview" : ""}`;
const out = `renders/bayflyer-bayarea-tour${preview ? "-preview" : ""}.mp4`;
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });

/**
 * Each shot starts at a destination (by name, optionally offset), at a Bay Area clock time,
 * with a camera and an autopilot target. `orbit` animates the photo camera from -> to.
 */
const SHOTS = [
  { at: "Golden Gate", lon: -122.4955, lat: 37.8175, alt: 260, heading: 85, time: 15.6, seconds: 7, speed: 55, throttle: 0.4,
    camera: "orbit", orbit: { from: [120, 8, 14], to: [210, 12, 18] }, title: true, caption: ["Golden Gate", "San Francisco · 3:36 PM"] },
  { at: "Golden Gate", lon: -122.4905, lat: 37.8185, alt: 280, heading: 88, time: 15.6, seconds: 6, speed: 90, throttle: 0.85,
    camera: "chase", caption: ["Over the Golden Gate Bridge", "San Francisco"] },
  { at: "Alcatraz", time: 15.7, seconds: 6, speed: 80, throttle: 0.6, camera: "cockpit", caption: ["Downtown San Francisco", "Cockpit view from over the Bay"] },
  { at: "Napa Valley", time: 15.4, seconds: 7, speed: 80, throttle: 0.6, camera: "chase", caption: ["Napa Valley", "North Bay · vineyards"] },
  { at: "Point Reyes", time: 15.2, seconds: 6, speed: 70, throttle: 0.5, camera: "orbit", orbit: { from: [40, 10, 16], to: [100, 14, 18] },
    caption: ["Point Reyes", "North Bay · Pacific coast"] },
  { at: "Mt. Diablo", time: 15.3, seconds: 7, speed: 80, throttle: 0.6, camera: "chase", caption: ["Mt. Diablo", "East Bay · 1,173 m summit ahead"] },
  { at: "Silicon Valley", time: 15.3, seconds: 6, speed: 80, throttle: 0.6, camera: "chase", caption: ["Silicon Valley", "South Bay"] },
  { at: "Downtown San Jose", time: 15.3, seconds: 6, speed: 80, throttle: 0.6, camera: "orbit", orbit: { from: [200, 14, 16], to: [150, 18, 18] },
    caption: ["Downtown San Jose", "South Bay"] },
  { at: "Half Moon Bay", time: 16.3, seconds: 6, speed: 80, throttle: 0.6, camera: "chase", caption: ["Half Moon Bay", "Peninsula coast · 4:18 PM"] },
  { at: "Bay Bridge", lon: -122.357, lat: 37.8045, alt: 270, heading: 228, time: 16.75, seconds: 7, speed: 80, throttle: 0.65, autopilotHeading: 236,
    camera: "chase", caption: ["Bay Bridge at Sunset", "Toward the city skyline · 4:45 PM"] },
  { at: "Bay Bridge", lon: -122.372, lat: 37.791, alt: 270, heading: 236, time: 16.85, timeTo: 17.45, seconds: 9, speed: 80, throttle: 0.65,
    camera: "orbit", orbit: { from: [200, 6, 15], to: [320, 12, 20] }, endTitle: true, caption: ["Dusk over the Bay", "Time-lapse · nav lights on"] },
];

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: W, height: H },
  protocolTimeout: 300_000,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
// Use the stable build by default: the dev server reloads the page whenever a file changes.
await page.goto(`${process.env.BASE ?? "http://localhost:4173/"}?autostart&record&time=15.6`);
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
await page.evaluate(() => window.bayflyer.showMinimap(true));
const points = await page.evaluate(() => window.bayflyer.spawnPoints);

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

let index = 0;
const t0 = Date.now();
const total = SHOTS.reduce((n, s) => n + Math.ceil((s.seconds * FPS) / STRIDE), 0);
for (const shot of SHOTS) {
  const dest = points.find((p) => p.name === shot.at);
  if (!dest) throw new Error(`Unknown destination ${shot.at}`);
  const start = {
    name: dest.name,
    lon: shot.lon ?? dest.lon,
    lat: shot.lat ?? dest.lat,
    heightMsl: shot.alt ?? dest.heightMsl,
    heading: shot.heading ?? dest.heading,
  };
  await page.evaluate(
    (shot, start) => {
      const f = window.bayflyer;
      f.timeOfDay.hours = shot.time;
      f.teleport(start, shot.speed, shot.throttle);
      f.autopilot = { heading: shot.autopilotHeading ?? start.heading, altitudeMsl: start.heightMsl, throttle: shot.throttle, maxBankDeg: 20 };
      f.setCameraMode(shot.camera);
      if (shot.orbit) {
        const [yaw, pitch, distance] = shot.orbit.from;
        Object.assign(f.camera.orbit, { yaw, pitch, distance, autoRotate: false });
      }
      f.caption("", "", 0);
      f.titleCard(0);
    },
    shot,
    start,
  );
  // Let the new location stream in fully before the shot's first frame.
  await page.evaluate(() => window.bayflyer.frame(0, 30000));

  const n = Math.round(shot.seconds * FPS);
  for (let i = 0; i < n; i += STRIDE) {
    const t = i / FPS;
    const T = shot.seconds;
    const s = smooth(t / T);
    await page.evaluate(
      (shot, t, T, s) => {
        const f = window.bayflyer;
        if (shot.orbit) {
          const [a, b] = [shot.orbit.from, shot.orbit.to];
          Object.assign(f.camera.orbit, { yaw: a[0] + (b[0] - a[0]) * s, pitch: a[1] + (b[1] - a[1]) * s, distance: a[2] + (b[2] - a[2]) * s });
        }
        if (shot.timeTo) f.timeOfDay.hours = shot.time + (shot.timeTo - shot.time) * s;
        // Dip to black between shots (the first shot fades in from black, the last fades out slowly).
        const fadeIn = shot.title ? 0.9 : 0.25;
        const fadeOut = shot.endTitle ? 1.4 : 0.25;
        f.fade(Math.max(1 - t / fadeIn, (t - (T - fadeOut)) / fadeOut, 0));
        // Caption: in at 0.5 s, out at 4 s (title shot: after the title card).
        const [c0, c1] = shot.title ? [3.6, T - 0.4] : [0.5, Math.min(4.2, T - 0.4)];
        const cap = Math.min(Math.max(0, (t - c0) / 0.4), Math.max(0, (c1 - t) / 0.4), 1);
        f.caption(shot.caption[0], shot.caption[1], cap);
        if (shot.title) f.titleCard(Math.min(Math.max(0, (t - 0.5) / 0.6), Math.max(0, (3.2 - t) / 0.6), 1));
        if (shot.endTitle) f.titleCard(Math.min(1, Math.max(0, (t - (T - 3.2)) / 0.8)));
      },
      shot, t, T, s,
    );
    await page.evaluate((dt) => window.bayflyer.frame(dt, 2500), STRIDE / FPS);
    await page.screenshot({ path: `${framesDir}/f${String(index).padStart(5, "0")}.jpg`, type: "jpeg", quality: 93 });
    index++;
    if (index % 60 === 0 || index === total) {
      const rate = (Date.now() - t0) / 1000 / index;
      console.log(`${shot.caption[0]}: frame ${index}/${total}, ${rate.toFixed(2)} s/frame, ~${Math.round(((total - index) * rate) / 60)} min left`);
    }
  }
  if (await page.evaluate(() => window.bayflyer.crashed)) console.log(`WARNING: crashed during "${shot.caption[0]}"`);
}
await browser.close();
if (errors.length) console.log(`Page errors:\n${errors.join("\n")}`);

execFileSync("ffmpeg", [
  "-y", "-loglevel", "error",
  "-framerate", String(FPS / STRIDE),
  "-i", `${framesDir}/f%05d.jpg`,
  "-c:v", "libx264", "-preset", "slow", "-crf", preview ? "23" : "17",
  "-pix_fmt", "yuv420p", "-movflags", "+faststart",
  out,
]);
console.log(`Wrote ${out}`);
