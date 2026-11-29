// Renders a cinematic tour of the Bay to renders/bayflyer-tour.mp4.
// Needs the dev server (npm run dev) and ffmpeg. Usage: node scripts/record-video.mjs [--preview]
//   --preview renders every 6th frame at 960x540 for a quick look at framing.
import puppeteer from "puppeteer-core";
import { mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

const preview = process.argv.includes("--preview");
const FPS = 30;
const STRIDE = preview ? 6 : 1;
const [W, H] = preview ? [960, 540] : [1920, 1080];
const framesDir = `renders/frames${preview ? "-preview" : ""}`;
const out = `renders/bayflyer-tour${preview ? "-preview" : ""}.mp4`;
rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: W, height: H },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto("http://localhost:5173/?autostart&record&time=15.75");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });

const ev = (fn, ...args) => page.evaluate(fn, ...args);
const smooth = (t) => t * t * (3 - 2 * t);
const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
/** Fade in over [a, a+0.5s], hold, fade out over [b-0.5s, b]. */
const window01 = (t, a, b) => Math.min(ramp(t, a, a + 0.5), 1 - ramp(t, b - 0.5, b));

const shots = [
  {
    name: "Golden Gate orbit",
    seconds: 8,
    setup: () =>
      ev(() => {
        const f = window.bayflyer;
        f.timeOfDay.hours = 15.75;
        f.teleport({ name: "", lon: -122.4955, lat: 37.8175, heightMsl: 260, heading: 85 }, 55, 0.4);
        f.autopilot = { heading: 85, altitudeMsl: 260, throttle: 0.4 };
        f.setCameraMode("orbit");
        Object.assign(f.camera.orbit, { yaw: 120, pitch: 8, distance: 14, autoRotate: false });
      }),
    frame: (t, T) =>
      ev(
        (t, T, s) => {
          const f = window.bayflyer;
          Object.assign(f.camera.orbit, { yaw: 120 + 95 * s, distance: 14 + 4 * s, pitch: 8 + 4 * s });
          f.fade(Math.max(0, 1 - t / 0.8));
          f.titleCard(Math.min(Math.min(1, (t - 0.6) / 0.6), Math.max(0, (3.4 - t) / 0.6)));
          f.caption("Golden Gate", "Marin Headlands · 3:45 PM", Math.min(Math.max(0, (t - 4) / 0.5), Math.max(0, (T - 0.2 - t) / 0.5)));
        },
        t, T, smooth(t / T),
      ),
  },
  {
    name: "Over the bridge",
    seconds: 12,
    setup: () =>
      ev(() => {
        const f = window.bayflyer;
        f.autopilot = { heading: 92, altitudeMsl: 280, throttle: 0.85 };
        f.setCameraMode("chase");
      }),
    frame: (t, T) => ev((o) => window.bayflyer.caption("Over the Golden Gate Bridge", "Chase camera", o), window01(t, 0.6, 4.6)),
  },
  {
    name: "Cockpit waterfront",
    seconds: 10,
    setup: () =>
      ev(() => {
        const f = window.bayflyer;
        f.timeOfDay.hours = 16.2;
        f.teleport({ name: "", lon: -122.406, lat: 37.8155, heightMsl: 240, heading: 128 }, 75, 0.6);
        f.autopilot = { heading: 128, altitudeMsl: 240, throttle: 0.6 };
        f.setCameraMode("cockpit");
      }),
    frame: (t, T) => ev((o) => window.bayflyer.caption("San Francisco Waterfront", "Cockpit view · toward the Bay Bridge", o), window01(t, 0.6, 4.6)),
  },
  {
    name: "Bay Bridge sunset",
    seconds: 10,
    setup: () =>
      ev(() => {
        const f = window.bayflyer;
        f.timeOfDay.hours = 16.75;
        f.teleport({ name: "", lon: -122.357, lat: 37.8045, heightMsl: 270, heading: 228 }, 80, 0.65);
        f.autopilot = { heading: 236, altitudeMsl: 270, throttle: 0.65, maxBankDeg: 20 };
        f.setCameraMode("chase");
      }),
    frame: (t, T) => ev((o) => window.bayflyer.caption("Bay Bridge at Sunset", "Toward the city skyline · 4:45 PM", o), window01(t, 0.6, 4.6)),
  },
  {
    name: "Dusk time-lapse",
    seconds: 10,
    setup: () =>
      ev(() => {
        const f = window.bayflyer;
        f.setCameraMode("orbit");
        Object.assign(f.camera.orbit, { yaw: 200, pitch: 6, distance: 15, autoRotate: false });
      }),
    frame: (t, T) =>
      ev(
        (t, T, s) => {
          const f = window.bayflyer;
          f.timeOfDay.hours = 16.85 + 0.6 * s; // 4:51 PM -> 5:27 PM
          Object.assign(f.camera.orbit, { yaw: 200 + 120 * s, pitch: 6 + 6 * s, distance: 15 + 5 * s });
          f.caption("Dusk over the Bay", "Time-lapse · nav lights on", Math.min(Math.max(0, (t - 0.6) / 0.5), Math.max(0, (5.6 - t) / 0.5)));
          f.titleCard(Math.min(1, Math.max(0, (t - 6.5) / 0.8)));
          f.fade(Math.max(0, (t - (T - 1.2)) / 1.2));
        },
        t, T, smooth(t / T),
      ),
  },
];

let index = 0;
const t0 = Date.now();
const total = shots.reduce((n, s) => n + Math.ceil((s.seconds * FPS) / STRIDE), 0);
for (const shot of shots) {
  await shot.setup();
  // Let the new view stream in fully before the first frame of the shot.
  await ev(() => window.bayflyer.frame(0, 25000));
  const n = Math.round(shot.seconds * FPS);
  for (let i = 0; i < n; i += STRIDE) {
    const t = i / FPS;
    await shot.frame(t, shot.seconds);
    await ev((dt) => window.bayflyer.frame(dt, 2500), STRIDE / FPS);
    await page.screenshot({ path: `${framesDir}/f${String(index).padStart(5, "0")}.jpg`, type: "jpeg", quality: 93 });
    index++;
    if (index % 30 === 0 || index === total) {
      const rate = (Date.now() - t0) / 1000 / index;
      console.log(`${shot.name}: frame ${index}/${total}, ${rate.toFixed(2)} s/frame, ~${Math.round(((total - index) * rate) / 60)} min left`);
    }
  }
  const crashed = await ev(() => window.bayflyer.crashed);
  if (crashed) console.log(`WARNING: aircraft crashed during "${shot.name}"`);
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
