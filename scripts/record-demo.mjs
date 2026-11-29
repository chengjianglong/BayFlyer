// BayFlyer demo video: launch screen, flight, aircraft, cockpit, travel, any address, regions,
// water & light, weather, time-lapse, challenges, Bay traffic, stall horn, pause menu, iPhone & iPad, outro — with a soundtrack rendered from the
// flight itself by the game's own synth (engine, wind, stall horn, cockpit muffling, UI taps).
//
// Needs the stable build served on :4173 (npm run build && npx vite preview --port 4173) and ffmpeg.
// Usage: node scripts/record-demo.mjs [--preview]   (--preview: every 5th frame at half size, no audio check)
// Output: renders/bayflyer-demo.mp4 (1080p, AAC) and docs/media/bayflyer-demo-720p.mp4
import puppeteer from "puppeteer-core";
import { webkit, devices } from "playwright";
import { mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:4173/";
const PREVIEW = process.argv.includes("--preview");
const FPS = 30;
const STRIDE = PREVIEW ? 5 : 1;
const [W, H] = PREVIEW ? [960, 540] : [1920, 1080];
const OUT = "renders/demo";
const FRAMES = `${OUT}/frames`;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });
mkdirSync(`${OUT}/mobile`, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** 0 -> 1 over [a, a+d], hold, 1 -> 0 over [b-d, b]. */
const win = (t, a, b, d = 0.4) => Math.min(clamp01((t - a) / d), clamp01((b - t) / d));

let frameIndex = 0; // global output frame counter (at 30 fps / STRIDE)
const telemetry = []; // one entry per output frame
const clicks = []; // seconds into the final video
const now = () => (frameIndex * STRIDE) / FPS;

// ---------------------------------------------------------------- overlays injected into pages
const OVERLAY_CSS = `
#demo-cursor { position: fixed; z-index: 99; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%;
  background: rgba(255,255,255,0.92); border: 2px solid rgba(20,30,40,0.55); box-shadow: 0 4px 14px rgba(0,0,0,0.45);
  pointer-events: none; opacity: 0; }
#demo-tap { position: fixed; z-index: 98; width: 70px; height: 70px; margin: -35px 0 0 -35px; border-radius: 50%;
  border: 3px solid rgba(255,255,255,0.9); pointer-events: none; opacity: 0; }
.help { display: none !important; }
#demo-card { position: fixed; inset: 0; z-index: 97; display: flex; align-items: center; justify-content: center; pointer-events: none;
  opacity: 0; background: radial-gradient(ellipse at center, rgba(3,7,12,0.55), rgba(3,7,12,0.85)); }
#demo-card .inner { text-align: center; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif; }
#demo-card img { width: 150px; height: 150px; border-radius: 34px; box-shadow: 0 14px 40px rgba(0,0,0,0.55); }
#demo-card h1 { margin: 22px 0 6px; font-size: 86px; font-weight: 800; letter-spacing: -0.02em; }
#demo-card .tag { font-size: 28px; opacity: 0.9; }
#demo-card .small { margin-top: 30px; font-size: 20px; opacity: 0.8; line-height: 1.7; }
#demo-card .small b { color: #ffb08a; font-weight: 600; }
`;
async function injectOverlays(page) {
  await page.evaluate((css) => {
    if (document.getElementById("demo-cursor")) return;
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    for (const id of ["demo-cursor", "demo-tap", "demo-card"]) {
      const el = document.createElement("div");
      el.id = id;
      document.body.append(el);
    }
    window.demo = {
      cursor(x, y, opacity, pressed) {
        const c = document.getElementById("demo-cursor");
        c.style.left = `${x}px`;
        c.style.top = `${y}px`;
        c.style.opacity = String(opacity);
        c.style.transform = `scale(${pressed ? 0.8 : 1})`;
      },
      tap(x, y, progress) {
        const t = document.getElementById("demo-tap");
        t.style.left = `${x}px`;
        t.style.top = `${y}px`;
        t.style.opacity = progress <= 0 || progress >= 1 ? "0" : String(1 - progress);
        t.style.transform = `scale(${0.4 + progress * 0.9})`;
      },
      card(html, opacity) {
        const c = document.getElementById("demo-card");
        if (html !== null) c.innerHTML = `<div class="inner">${html}</div>`;
        c.style.opacity = String(opacity);
      },
      center(selector, text) {
        const els = [...document.querySelectorAll(selector)];
        const el = text ? els.find((e) => e.textContent.trim() === text || e.textContent.includes(text)) : els[0];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      },
      click(selector, text) {
        const els = [...document.querySelectorAll(selector)];
        const el = text ? els.find((e) => e.textContent.trim() === text || e.textContent.includes(text)) : els[0];
        el?.click();
      },
    };
  }, OVERLAY_CSS);
}

// ---------------------------------------------------------------- capture
/**
 * Captures `seconds` of video. perFrame(t, T) runs before each frame (t = seconds into the shot).
 * opts.ambient: telemetry for screens without flight (launch, cards): quiet wind only.
 */
async function shot(page, seconds, perFrame, opts = {}) {
  const n = Math.round(seconds * FPS);
  for (let i = 0; i < n; i += STRIDE) {
    const t = i / FPS;
    if (perFrame) await perFrame(t, seconds);
    await page.evaluate((dt) => window.bayflyer.frame(dt, 2500), STRIDE / FPS);
    await page.screenshot({ path: `${opts.dir ?? FRAMES}/f${String(opts.counter ? opts.counter.i++ : frameIndex).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
    const tel = await page.evaluate(() => window.bayflyer.telemetry());
    const entry = opts.ambient ? { rpm: 0, throttle: 0, speed: 18, stalling: false, crashed: false, cockpit: false, paused: false } : tel;
    if (opts.telemetry) opts.telemetry.push(entry);
    else {
      telemetry.push(entry);
      frameIndex++;
    }
  }
  if (!opts.counter) process.stdout.write(`\r  ${now().toFixed(1)} s recorded`);
}

/** Moves the demo cursor from a to b during [t0, t1], clicks at t1 (calls click() once). */
function cursorMove(state, t, a, b, t0, t1, onClick) {
  if (t < t0) return;
  const k = ease((t - t0) / (t1 - t0));
  state.x = a.x + (b.x - a.x) * k;
  state.y = a.y + (b.y - a.y) * k;
  if (t >= t1 && !state.clicked.has(t1)) {
    state.clicked.add(t1);
    state.tapAt = t1;
    state.tapPos = { ...b };
    clicks.push(now());
    onClick?.();
  }
}

const warm = (page, ms = 30000) => page.evaluate((ms) => window.bayflyer.frame(0, ms), ms);
const caption = (page, title, sub, o) => page.evaluate((a) => window.bayflyer.caption(a[0], a[1], a[2]), [title, sub, o]);
const fade = (page, o) => page.evaluate((o) => window.bayflyer.fade(o), o);

async function teleport(page, p, speed, throttle, camera, ap) {
  await page.evaluate(
    ([p, speed, throttle, camera, ap]) => {
      const f = window.bayflyer;
      f.teleport({ name: "", lon: p[0], lat: p[1], heightMsl: p[2], heading: p[3] }, speed, throttle);
      f.autopilot = ap === null ? null : { heading: ap?.heading ?? p[3], altitudeMsl: ap?.alt ?? p[2], throttle: ap?.throttle ?? throttle, maxBankDeg: 25 };
      f.setCameraMode(camera);
    },
    [p, speed, throttle, camera, ap],
  );
}

// =============================================================== Part A: Mac (Chrome)
console.log("Part A: launch screen and flight (Chrome)");
const chrome = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: W, height: H },
  protocolTimeout: 600_000,
});
const page = await chrome.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
await page.goto(`${BASE}?record&launch&spawn=0`);
await page.waitForFunction(() => window.bayflyer?.previewing, { timeout: 120_000 });
await injectOverlays(page);
await page.evaluate(() => {
  // The panel's entrance animation would override an inline opacity; drive it from the script.
  document.querySelector(".launch").style.animation = "none";
  document.querySelector(".launch").style.opacity = "0";
  document.querySelector(".preview-caption").style.opacity = "0";
});
await warm(page);

// A1 Intro card over the live preview.
const INTRO = `<img src="./icons/icon-512.png" alt=""><h1>BayFlyer</h1><div class="tag">Fly above the San Francisco Bay Area.</div>
  <div class="small">Photorealistic flight over the real Bay Area &middot; Mac, iPad &amp; iPhone</div>`;
await page.evaluate((h) => window.demo.card(h, 0), INTRO);
await shot(page, 6, async (t) => {
  await page.evaluate(([o, f]) => { window.demo.card(null, o); window.bayflyer.fade(f); }, [win(t, 0.6, 5.6, 0.7), clamp01(1 - t / 0.8)]);
}, { ambient: true });

// A2 Launch screen with a cursor.
console.log("\n  launch screen");
const C = (sel, text) => page.evaluate(([s, x]) => window.demo.center(s, x), [sel, text]);
const cur = { x: W * 0.62, y: H * 0.62, clicked: new Set(), tapAt: -9, tapPos: { x: 0, y: 0 } };
const P = {};
const plan = [
  ["#region-tabs button", "East Bay", 1.0, 1.9],
  [".dest-card", "Mt. Diablo", 2.3, 3.1],
  ["#tod button", "Sunrise", 5.4, 6.2],
  ["#region-tabs button", "San Francisco", 7.2, 8.0],
  [".dest-card", "Golden Gate", 8.4, 9.2],
  ["#tod button", "Golden hour", 9.8, 10.6],
  ["#start-button", null, 11.6, 12.4],
];
for (const [sel, text] of plan) P[`${sel}|${text}`] = await C(sel, text);
let tookOff = false;
await shot(page, 13.2, async (t) => {
  await page.evaluate((o) => {
    document.querySelector(".launch").style.opacity = String(o);
    document.querySelector(".preview-caption").style.opacity = String(o);
  }, clamp01(t / 0.6));
  let from = { x: W * 0.62, y: H * 0.62 };
  for (const [sel, text, t0, t1] of plan) {
    // Cards for another region only exist once its tab is clicked: fall back to the last point.
    const to = (P[`${sel}|${text}`] ?? (await C(sel, text))) ?? from;
    cursorMove(cur, t, from, to, t0, t1, () => {
      page.evaluate(([s, x]) => window.demo.click(s, x), [sel, text]);
      if (sel === "#start-button") tookOff = true;
    });
    from = to;
  }
  const tp = (t - cur.tapAt) / 0.45;
  await page.evaluate(([c, tap, tp, show]) => { window.demo.cursor(c.x, c.y, show, tp > 0 && tp < 0.3); window.demo.tap(tap.x, tap.y, tp); },
    [cur, cur.tapPos, tp, t < 12.6 ? clamp01(t / 0.5) : 0]);
  await caption(page, "Plan your flight", "23 destinations or any address · time of day · weather · live 3D preview", win(t, 0.6, 5.0));
}, { ambient: true });
if (!tookOff) throw new Error("take off was not clicked");
await page.waitForFunction(() => window.bayflyer.ready, { timeout: 30_000 });
await page.evaluate(() => { window.bayflyer.showUi(true); window.demo.cursor(0, 0, 0, false); window.demo.tap(0, 0, 0); });

// A3 Over the Golden Gate with the HUD.
console.log("\n  flight");
await teleport(page, [-122.4905, 37.8185, 280, 88], 90, 0.85, "chase", { heading: 92 });
await warm(page, 20000);
await shot(page, 13, async (t, T) => {
  await caption(page, "The real Bay Area", "Google Photorealistic 3D Tiles, streamed live", win(t, 0.5, 6));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});

// A4 Control surfaces, close up, flown by keyboard (aileron + rudder + elevator).
console.log("\n  control surfaces");
await teleport(page, [-122.462, 37.822, 320, 92], 75, 0.7, "orbit", null);
await page.evaluate(() => Object.assign(window.bayflyer.camera.orbit, { yaw: 205, pitch: 7, distance: 11, autoRotate: false }));
await warm(page, 20000);
const KEYS = [
  [1.0, 3.0, ["ArrowRight", "KeyD"]],
  [3.6, 5.6, ["ArrowLeft", "KeyA"]],
  [6.2, 7.4, ["ArrowDown"]],
];
const held = new Set();
await shot(page, 9, async (t, T) => {
  const want = new Set(KEYS.filter(([a, b]) => t >= a && t < b).flatMap(([, , k]) => k));
  for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
  await page.evaluate((yaw) => Object.assign(window.bayflyer.camera.orbit, { yaw }), 205 + 25 * Math.sin(t / 3));
  await caption(page, "Every control surface moves", "Ailerons · elevator · rudder · propeller · nav lights", win(t, 0.5, 6.5));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
for (const k of held) await page.keyboard.up(k);

// A5 Cockpit.
console.log("\n  cockpit");
await teleport(page, [-122.44, 37.815, 260, 122], 80, 0.65, "cockpit", { heading: 126 });
await warm(page, 20000);
await shot(page, 8, async (t, T) => {
  await caption(page, "Cockpit view", "Instrument panel, framed windshield, the city ahead", win(t, 0.5, 5.5));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});

// A6 Travel menu -> Napa Valley.
console.log("\n  travel");
await teleport(page, [-122.36, 37.798, 300, 230], 80, 0.6, "chase", {});
await warm(page, 20000);
const curT = { x: W * 0.5, y: H * 0.7, clicked: new Set(), tapAt: -9, tapPos: { x: 0, y: 0 } };
let napa = null;
let opened = false;
await shot(page, 11, async (t, T) => {
  if (t >= 0.8 && !opened) {
    opened = true;
    await page.keyboard.press("KeyM");
    napa = await C(".travel-regions button", "Napa Valley");
  }
  if (napa) cursorMove(curT, t, { x: W * 0.5, y: H * 0.75 }, napa, 1.6, 3.0, () => {
    page.evaluate(() => {
      window.demo.click(".travel-regions button", "Napa Valley");
      window.bayflyer.autopilot = { heading: 325, altitudeMsl: 700, throttle: 0.6, maxBankDeg: 20 };
    });
  });
  const tp = (t - curT.tapAt) / 0.45;
  await page.evaluate(([c, tap, tp, show]) => { window.demo.cursor(c.x, c.y, show, tp > 0 && tp < 0.3); window.demo.tap(tap.x, tap.y, tp); },
    [curT, curT.tapPos, tp, t > 1.2 && t < 3.4 ? 1 : 0]);
  if (t < 3.2) await caption(page, "Fly anywhere", "Jump to any of 23 destinations mid-flight", win(t, 0.4, 3.0, 0.3));
  else await caption(page, "Napa Valley", "North Bay wine country · minimap shows where you are", win(t, 3.6, 10.4));
  await fade(page, clamp01((t - (T - 0.3)) / 0.3));
});

// A6b Fly over any address: search in the travel menu, the autopilot flies there and circles it.
console.log("\n  address");
await page.evaluate(() => { window.bayflyer.autopilot = null; window.bayflyer.timeOfDay.hours = 15.8; });
await teleport(page, [-122.468, 37.795, 380, 20], 75, 0.55, "chase", {});
await warm(page, 20000);
await page.keyboard.press("KeyM");
await page.evaluate(() => {
  document.querySelector("#travel-address input").value = "Palace of Fine Arts, San Francisco";
  document.querySelector("#travel-address button[type=submit]").click();
});
await page.waitForFunction(() => document.querySelector("#travel-address .address-result"), { timeout: 30_000 });
const result = await C("#travel-address .address-result");
const curA = { x: W * 0.55, y: H * 0.8, clicked: new Set(), tapAt: -9, tapPos: { x: 0, y: 0 } };
await shot(page, 4.2, async (t, T) => {
  cursorMove(curA, t, { x: W * 0.55, y: H * 0.8 }, result, 1.0, 2.4, () => page.evaluate(() => window.demo.click("#travel-address .address-result")));
  const tp = (t - curA.tapAt) / 0.45;
  await page.evaluate(([c, tap, tp, show]) => { window.demo.cursor(c.x, c.y, show, tp > 0 && tp < 0.3); window.demo.tap(tap.x, tap.y, tp); },
    [curA, curA.tapPos, tp, t > 0.6 && t < 2.9 ? 1 : 0]);
  await caption(page, "Fly over any address", "Search any address or place, on the launch screen or in flight", win(t, 0.3, 4.0));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
// Off camera: the address lookup samples the 3D tiles for a safe height (needs frames to stream).
for (let i = 0; i < 120 && !(await page.evaluate(() => /Palace/.test(window.bayflyer.place?.label ?? ""))); i++) {
  await page.evaluate(() => window.bayflyer.frame(0, 500));
}
await page.evaluate(() => {
  const f = window.bayflyer, p = f.place;
  // Join the circle south of it, heading east (counter-clockwise: the address on the left).
  f.autopilot = null;
  f.teleport({ name: "", lon: p.lon, lat: p.lat - 650 / 110574, heightMsl: p.altMsl, heading: 90 }, 60, 0.4);
  f.setCameraMode("chase");
});
await warm(page, 25000);
await shot(page, 9, async (t, T) => {
  await caption(page, "Palace of Fine Arts", "The autopilot circles at a safe height · steer any time to take over", win(t, 0.5, 8.5));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
await page.evaluate(() => document.getElementById("place-clear").click());

// A7 Regions montage.
console.log("\n  regions");
const REGIONS = [
  ["Point Reyes", "Wild Pacific headlands", [-122.95, 38.04, 400, 230], "orbit", [40, 10, 16, 95]],
  ["Mt. Diablo", "1,173 m summit over the East Bay", [-122.0, 37.86, 1450, 75], "chase"],
  ["Silicon Valley", "Moffett Field's Hangar One", [-122.06, 37.42, 450, 110], "chase"],
  ["Half Moon Bay", "Coastal cliffs on the Peninsula", [-122.5, 37.45, 350, 330], "chase"],
];
for (const [name, sub, p, cam, orbit] of REGIONS) {
  await teleport(page, p, 80, 0.6, cam, {});
  if (orbit) await page.evaluate((o) => Object.assign(window.bayflyer.camera.orbit, { yaw: o[0], pitch: o[1], distance: o[2], autoRotate: false }), orbit);
  await warm(page, 25000);
  await shot(page, 5.5, async (t, T) => {
    if (orbit) await page.evaluate(([a, b, k]) => Object.assign(window.bayflyer.camera.orbit, { yaw: a + (b - a) * k }), [orbit[0], orbit[3], ease(t / T)]);
    await caption(page, name, sub, win(t, 0.3, T - 0.3));
    await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
  });
}

// A8 Water and light.
console.log("\n  water & light");
await page.evaluate(() => (window.bayflyer.timeOfDay.hours = 16.3));
await teleport(page, [-122.357, 37.8045, 170, 236], 85, 0.65, "chase", { heading: 238 });
await warm(page, 25000);
await shot(page, 7, async (t, T) => {
  await caption(page, "Photographic water and light", "Wind chop · sky reflections · sun glint · aerial haze", win(t, 0.4, 6.4));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});

// A8b Weather: the marine layer pouring through the Golden Gate.
console.log("\n  weather");
await page.evaluate(() => { window.bayflyer.weather.set("marine"); window.bayflyer.timeOfDay.hours = 15.4; });
await teleport(page, [-122.525, 37.8095, 420, 72], 75, 0.55, "orbit", { heading: 72 });
await page.evaluate(() => Object.assign(window.bayflyer.camera.orbit, { yaw: 160, pitch: 14, distance: 22, autoRotate: false }));
await warm(page, 25000);
await shot(page, 8, async (t, T) => {
  await page.evaluate((k) => Object.assign(window.bayflyer.camera.orbit, { yaw: 160 + 25 * k }), ease(t / T));
  await caption(page, "Weather", "Clear · hazy · overcast · the Golden Gate marine layer (F)", win(t, 0.4, 7.5));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
await page.evaluate(() => window.bayflyer.weather.set("clear"));

// A9 Golden hour to night.
console.log("\n  time-lapse");
await teleport(page, [-122.372, 37.791, 270, 236], 80, 0.65, "orbit", {});
await page.evaluate(() => Object.assign(window.bayflyer.camera.orbit, { yaw: 200, pitch: 6, distance: 15, autoRotate: false }));
await warm(page, 20000);
await shot(page, 11, async (t, T) => {
  const k = ease(t / T);
  await page.evaluate(([k]) => {
    window.bayflyer.timeOfDay.hours = 16.8 + 0.8 * k;
    Object.assign(window.bayflyer.camera.orbit, { yaw: 200 + 120 * k, pitch: 6 + 6 * k, distance: 15 + 5 * k });
  }, [k]);
  await caption(page, "The real sun", "Golden hour to night · nav lights and strobes", win(t, 0.4, 7));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});

// A9b Challenges: Golden Gate Run, through the gate under the bridge.
console.log("\n  challenge");
await page.evaluate(() => { window.bayflyer.timeOfDay.hours = 16.4; window.bayflyer.startCourse("golden-gate-run"); });
await page.waitForFunction(() => window.bayflyer.courses.status.total > 0, { timeout: 60_000 });
await page.evaluate(() => {
  const f = window.bayflyer;
  f.teleport({ name: "", lon: -122.4858, lat: 37.8187, heightMsl: 40, heading: 78 }, 65, 0.55);
  f.setCameraMode("chase");
  const c = f.courses;
  c.next = 2; // the gate under the bridge is next
  c.prevPos = undefined;
  c.paint();
});
await warm(page, 25000);
await shot(page, 12, async (t, T) => {
  await page.evaluate(() => {
    // Pure pursuit of the next gate centre (geodetic latitude), as in scripts/check-courses.mjs.
    const f = window.bayflyer, s = f.courses.status;
    if (s.finished) return;
    const g = f.courses.course.gates[s.next], t = f.courses.gates[s.next].center, p = f.state.position;
    const e2 = 6.69437999014e-3, geo = (q) => [Math.atan2(q[1], q[0]), Math.atan2(q[2], Math.hypot(q[0], q[1]) * (1 - e2))];
    const [lo, la] = geo(p), [tlo, tla] = geo(t);
    const heading = (Math.atan2((tlo - lo) * Math.cos(la), tla - la) * 180 / Math.PI + 360) % 360;
    f.autopilot = { heading, altitudeMsl: g.alt, throttle: 0.55, maxBankDeg: 65 };
  });
  await caption(page, "Challenges", "Timed ring courses · under the Golden Gate, around the Bay, up Napa Valley", win(t, 0.5, 11.5));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
await page.evaluate(() => { window.bayflyer.courses.stop(); window.bayflyer.autopilot = null; });

// A9c Bay traffic: alongside a container ship heading for the Golden Gate.
console.log("\n  ships");
const ship = await page.evaluate(() => {
  const v = window.bayflyer.ships.vessels.find((v) => v.route.kind === "container-ship");
  const m = v.model.modelMatrix;
  return { x: m[12], y: m[13], z: m[14], fx: m[0], fy: m[1], fz: m[2] };
});
{
  const e2 = 6.69437999014e-3, r = Math.PI / 180;
  const lat = (Math.atan2(ship.z, Math.hypot(ship.x, ship.y) * (1 - e2)) * 180) / Math.PI;
  const lon = (Math.atan2(ship.y, ship.x) * 180) / Math.PI;
  const la = lat * r, lo = lon * r;
  const east = [-Math.sin(lo), Math.cos(lo), 0];
  const north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = [ship.fx, ship.fy, ship.fz];
  const hdg = Math.atan2(dot(f, east), dot(f, north));
  const back = 700, side = 150;
  const dN = -Math.cos(hdg) * back - Math.sin(hdg) * side, dE = -Math.sin(hdg) * back + Math.cos(hdg) * side;
  const heading = ((hdg / r + 360) % 360) - 6;
  await page.evaluate(() => (window.bayflyer.timeOfDay.hours = 16.0));
  await teleport(page, [lon + dE / (111320 * Math.cos(la)), lat + dN / 111320, 90, heading], 50, 0.35, "chase", { heading, alt: 90, throttle: 0.35 });
}
await warm(page, 25000);
await shot(page, 7, async (t, T) => {
  await caption(page, "Bay traffic", "Ferries, container ships and sailboats · live ADS-B airliners", win(t, 0.4, 6.6));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
await page.evaluate(() => { window.bayflyer.autopilot = null; });

// A10 Stall horn and recovery (keyboard).
console.log("\n  stall");
await page.evaluate(() => (window.bayflyer.timeOfDay.hours = 15.6));
await teleport(page, [-122.47, 37.805, 650, 80], 55, 0.05, "chase", null);
await warm(page, 20000);
const stallHeld = new Set();
await shot(page, 9, async (t, T) => {
  const want = new Set(t < 3.6 ? ["ArrowDown", "KeyS"] : []);
  for (const k of want) if (!stallHeld.has(k)) { await page.keyboard.down(k); stallHeld.add(k); }
  for (const k of [...stallHeld]) if (!want.has(k)) { await page.keyboard.up(k); stallHeld.delete(k); }
  if (t >= 5.2) await page.evaluate(() => { if (!window.bayflyer.autopilot) window.bayflyer.autopilot = { heading: 80, altitudeMsl: 560, throttle: 0.9, maxBankDeg: 20 }; });
  await caption(page, "Stall warning", "Live engine, wind and stall-horn sound, generated in real time", win(t, 0.4, 8.5));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.3)) / 0.3)));
});
for (const k of stallHeld) await page.keyboard.up(k);
await page.evaluate(() => { window.bayflyer.autopilot = null; });

// A11 Pause menu.
console.log("\n  pause");
await teleport(page, [-122.42, 37.81, 300, 100], 80, 0.6, "chase", {});
await warm(page, 20000);
const curP = { x: W * 0.7, y: H * 0.8, clicked: new Set(), tapAt: -9, tapPos: { x: 0, y: 0 } };
let resume = null;
let paused = false;
await shot(page, 6, async (t, T) => {
  if (t >= 1.0 && !paused) {
    paused = true;
    await page.keyboard.press("Escape");
    resume = await C("#pause-resume");
  }
  if (resume) cursorMove(curP, t, { x: W * 0.7, y: H * 0.8 }, resume, 3.0, 4.4, () => page.evaluate(() => window.demo.click("#pause-resume")));
  const tp = (t - curP.tapAt) / 0.45;
  await page.evaluate(([c, tap, tp, show]) => { window.demo.cursor(c.x, c.y, show, tp > 0 && tp < 0.3); window.demo.tap(tap.x, tap.y, tp); },
    [curP, curP.tapPos, tp, t > 2.6 && t < 4.9 ? 1 : 0]);
  await caption(page, "Pause, travel, or end any time", "Esc or ❚❚ · flights resume after a reload", win(t, 0.4, 5.6));
  await fade(page, Math.max(clamp01(1 - t / 0.3), clamp01((t - (T - 0.4)) / 0.4)));
});
const partAEnd = frameIndex;
await chrome.close();

// =============================================================== Part B: iPhone & iPad (WebKit)
console.log("\nPart B: iPhone & iPad (WebKit, touch controls)");
const wk = await webkit.launch();
async function mobile(deviceName, tag, spawn, baseFrame, showcase = "stick") {
  const ctx = await wk.newContext({ ...devices[deviceName], deviceScaleFactor: 2 });
  await ctx.addInitScript(() => { try { localStorage.setItem("bayflyer.touchHelpSeen", "1"); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}?record&spawn=${spawn}`);
  await p.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 120_000 });
  await injectOverlays(p);
  await p.evaluate(() => { window.bayflyer.timeOfDay.hours = 15.8; window.bayflyer.showUi(true); window.bayflyer.autopilot = null; });
  await warm(p, 30000);
  const dir = `${OUT}/mobile/${tag}`;
  mkdirSync(dir, { recursive: true });
  const tel = [];
  const counter = { i: 0 };
  const zone = await p.evaluate(() => { const r = document.querySelector(".stick-zone").getBoundingClientRect(); return { x: r.left + r.width * 0.42, y: r.top + r.height * 0.6, r: 60 }; });
  const thr = await p.evaluate(() => { const r = document.querySelector(".throttle").getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height }; });
  const yaw = await p.evaluate(() => { const r = document.querySelector('.rudder-btn[data-yaw="1"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  let down = false, yawDown = false;
  if (showcase === "cameras") {
    // iPad: chase -> cockpit -> photo orbit, then drag to look around the aircraft.
    await p.evaluate(() => {
      const orig = Element.prototype.setPointerCapture; // synthetic touch ids can't be captured
      Element.prototype.setPointerCapture = function (id) { try { orig.call(this, id); } catch {} };
    });
    const cam = await p.evaluate(() => { const r = document.querySelector('[data-action="camera"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const vw = await p.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    const taps = [1.0, 3.4];
    const done = new Set();
    await shot(p, 9, async (t) => {
      for (const at of taps) {
        if (t >= at && !done.has(at)) {
          done.add(at);
          clicks.push(((baseFrame + counter.i) * STRIDE) / FPS);
          await p.evaluate(() => document.querySelector('[data-action="camera"]').click());
        }
      }
      const sinceTap = Math.min(...taps.map((a) => (t >= a ? t - a : 9)));
      // Drag on the open view to orbit (4.4 - 7.8 s).
      const dragging = t >= 4.4 && t < 7.8;
      const k = (t - 4.4) / 3.4;
      const dx = vw.w * 0.62 - Math.sin(k * Math.PI) * vw.w * 0.22;
      const dy = vw.h * 0.5 + Math.sin(k * Math.PI * 2) * 40;
      await p.evaluate(([dragging, down, x, y, cam, sinceTap]) => {
        const c = window.bayflyer.viewer.scene.canvas;
        const ev = (type) => c.dispatchEvent(new PointerEvent(type, { pointerId: 41, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }));
        if (dragging && !down) ev("pointerdown");
        if (dragging) ev("pointermove");
        if (!dragging && down) ev("pointerup");
        if (dragging) window.demo.tap(x, y, 0.15);
        else window.demo.tap(cam.x, cam.y, sinceTap < 0.45 ? sinceTap / 0.45 : 1);
      }, [dragging, down, dx, dy, cam, sinceTap]);
      down = dragging;
    }, { dir, counter, telemetry: tel });
    await ctx.close();
    return { dir, tel, frames: counter.i };
  }
  await shot(p, 7, async (t) => {
    // Throttle up at 0.6 s.
    if (t >= 0.6 && t < 0.6 + STRIDE / FPS) {
      await p.evaluate((thr) => { const el = document.querySelector(".throttle"); const y = thr.top + thr.h * 0.15;
        el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 3, clientX: thr.x, clientY: y, bubbles: true, pointerType: "touch" }));
        el.dispatchEvent(new PointerEvent("pointerup", { pointerId: 3, clientX: thr.x, clientY: y, bubbles: true, pointerType: "touch" })); }, thr);
    }
    // Left thumb: bank right, then left (1.2 - 5 s).
    const active = t >= 1.2 && t < 5.0;
    const dx = active ? Math.sin(((t - 1.2) / 3.8) * Math.PI * 2) * zone.r * 0.9 : 0;
    await p.evaluate(([z, dx, active, down]) => {
      const el = document.querySelector(".stick-zone");
      const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 5, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }));
      if (active && !down) ev("pointerdown", z.x, z.y);
      if (active) ev("pointermove", z.x + dx, z.y + 6);
      if (!active && down) ev("pointerup", z.x, z.y);
      window.demo.tap(z.x + dx, z.y, active ? 0.15 : 1);
    }, [zone, dx, active, down]);
    down = active;
    // Right thumb on ▶ YAW (5.2 - 6.4 s).
    const yawActive = t >= 5.2 && t < 6.4;
    if (yawActive !== yawDown) {
      await p.evaluate((on) => document.querySelector('.rudder-btn[data-yaw="1"]').dispatchEvent(new PointerEvent(on ? "pointerdown" : "pointerup", { pointerId: 7, bubbles: true, pointerType: "touch" })), yawActive);
      yawDown = yawActive;
      if (yawActive) clicks.push(((baseFrame + counter.i) * STRIDE) / FPS);
    }
    if (yawActive) await p.evaluate((y) => window.demo.tap(y.x, y.y, 0.15), yaw);
  }, { dir, counter, telemetry: tel });
  await ctx.close();
  return { dir, tel, frames: counter.i };
}
const phone = await mobile("iPhone 15 Pro landscape", "iphone", 3, frameIndex);
const pad = await mobile("iPad Pro 11 landscape", "ipad", 0, frameIndex + phone.frames, "cameras");
await wk.close();

// Compose the device recordings into 1080p frames with device frames and titles (an HTML stage).
console.log("  composing device frames");
const stage = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  defaultViewport: { width: W, height: H },
  args: ["--allow-file-access-from-files"],
});
const sp = await stage.newPage();
const STAGE = `<!doctype html><html><head><style>
  html,body{margin:0;width:100%;height:100%;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",sans-serif;color:#fff;
    background:radial-gradient(ellipse at 50% 40%, #1d3550 0%, #0b1420 55%, #04070c 100%)}
  .title{position:absolute;top:5%;left:0;right:0;text-align:center}
  .title h1{margin:0;font-size:${PREVIEW ? 30 : 60}px;font-weight:750;letter-spacing:-0.01em}
  .title p{margin:8px 0 0;font-size:${PREVIEW ? 13 : 26}px;opacity:0.8}
  .device{position:absolute;left:50%;top:57%;transform:translate(-50%,-50%);background:#0a0a0c;border:2px solid #3a3f46;
    box-shadow:0 30px 80px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(255,255,255,0.06)}
  .device img{display:block;width:100%;height:100%;object-fit:cover}
  #fade{position:absolute;inset:0;background:#000;opacity:0}
</style></head><body><div class="title"><h1 id="h"></h1><p id="s"></p></div><div class="device" id="d"><img id="i"></div><div id="fade"></div></body></html>`;
writeFileSync(`${OUT}/stage.html`, STAGE);
await sp.goto(`file://${resolve(OUT, "stage.html")}`);
async function compose(rec, title, sub, devW, aspect, bezel, radius) {
  await sp.evaluate(([title, sub, w, a, bz, r]) => {
    document.getElementById("h").textContent = title;
    document.getElementById("s").textContent = sub;
    const d = document.getElementById("d");
    d.style.width = `${w}px`;
    d.style.height = `${w / a}px`;
    d.style.padding = `${bz}px`;
    d.style.borderRadius = `${r}px`;
    d.querySelector("img").style.borderRadius = `${r - bz}px`;
  }, [title, sub, devW, aspect, bezel, radius]);
  const files = readdirSync(rec.dir).filter((f) => f.endsWith(".jpg")).sort();
  for (const [i, f] of files.entries()) {
    const t = (i * STRIDE) / FPS, T = (files.length * STRIDE) / FPS;
    await sp.evaluate(([src, o]) => new Promise((res) => {
      const img = document.getElementById("i");
      document.getElementById("fade").style.opacity = String(o);
      img.onload = () => res();
      img.src = src;
    }), [`file://${resolve(rec.dir, f)}`, Math.max(clamp01(1 - t / 0.35), clamp01((t - (T - 0.35)) / 0.35))]);
    await sp.screenshot({ path: `${FRAMES}/f${String(frameIndex).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
    telemetry.push(rec.tel[i]);
    frameIndex++;
  }
}
const s = PREVIEW ? 0.5 : 1;
await compose(phone, "iPhone", "Native app · floating stick, throttle lever, rudder", 1500 * s, 852 / 393, 18 * s, 70 * s);
await compose(pad, "iPad", "Chase, cockpit and photo views · drag to look around, pinch to zoom", 1000 * s, 1194 / 834, 22 * s, 46 * s);
await stage.close();

// =============================================================== Part C: Outro (Chrome)
console.log("\nPart C: outro");
const chrome2 = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: W, height: H },
  protocolTimeout: 600_000,
});
const page2 = await chrome2.newPage();
await page2.goto(`${BASE}?record&spawn=0`);
await page2.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
await injectOverlays(page2);
await page2.evaluate(() => {
  const f = window.bayflyer;
  f.timeOfDay.hours = 16.4;
  f.teleport({ name: "", lon: -122.4955, lat: 37.8175, heightMsl: 260, heading: 85 }, 60, 0.45);
  f.autopilot = { heading: 85, altitudeMsl: 260, throttle: 0.45 };
  f.setCameraMode("orbit");
  Object.assign(f.camera.orbit, { yaw: 140, pitch: 9, distance: 16, autoRotate: false });
});
await warm(page2);
const OUTRO = `<img src="./icons/icon-512.png" alt=""><h1>BayFlyer</h1><div class="tag">Fly above the San Francisco Bay Area.</div>
  <div class="small">Native apps for Mac, iPad &amp; iPhone, or play in the browser<br>
  <b>github.com/chengjianglong/BayFlyer</b><br>Developed by Chengjiang Long &middot; chengjianglong.com</div>`;
await page2.evaluate((h) => window.demo.card(h, 0), OUTRO);
await shot(page2, 8, async (t, T) => {
  await page2.evaluate(([o, f, yaw]) => { window.demo.card(null, o); window.bayflyer.fade(f); Object.assign(window.bayflyer.camera.orbit, { yaw }); },
    [clamp01((t - 0.8) / 0.8), Math.max(clamp01(1 - t / 0.4), clamp01((t - (T - 1.2)) / 1.2)), 140 + 40 * (t / T)]);
});
await chrome2.close();
console.log(`\nVideo frames: ${frameIndex} (${now().toFixed(1)} s)`);

// =============================================================== Soundtrack
console.log("Rendering the soundtrack from the flight telemetry");
const audioBrowser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  protocolTimeout: 900_000,
});
const ap = await audioBrowser.newPage();
await ap.goto(`${BASE}?record`); // loads BayFlyerSynth; the game itself isn't needed
await ap.waitForFunction(() => window.BayFlyerSynth);
const audio = await ap.evaluate(async ({ telemetry, clicks, step, duration }) => {
  const SR = 44100;
  const ctx = new OfflineAudioContext(1, Math.ceil(SR * duration), SR);
  const synth = new window.BayFlyerSynth(ctx);
  // UI taps: a soft two-tone tick.
  for (const at of clicks) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(1800, at);
    o.frequency.exponentialRampToValueAtTime(900, at + 0.05);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.22, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + 0.1);
  }
  telemetry.forEach((f, i) => {
    const at = Math.round(i * step * 1000) / 1000;
    if (at >= duration) return;
    ctx.suspend(at).then(() => {
      synth.update({ ...f, time: at });
      ctx.resume();
    });
  });
  const buf = await ctx.startRendering();
  const x = buf.getChannelData(0);
  // Fade in over 1.2 s and out over the last 1.6 s; normalise peaks.
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const norm = peak > 0 ? 0.89 / peak : 1;
  const fin = SR * 1.2, fout = SR * 1.6;
  const pcm = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const env = Math.min(1, i / fin, (x.length - i) / fout);
    pcm[i] = Math.max(-32768, Math.min(32767, x[i] * norm * env * 32767));
  }
  const bytes = new Uint8Array(44 + pcm.byteLength);
  const dv = new DataView(bytes.buffer);
  const str = (o, s) => [...s].forEach((ch, i) => dv.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); dv.setUint32(4, 36 + pcm.byteLength, true); str(8, "WAVE"); str(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, SR, true);
  dv.setUint32(28, SR * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, pcm.byteLength, true);
  bytes.set(new Uint8Array(pcm.buffer), 44);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { wav: btoa(bin), peak };
}, { telemetry, clicks, step: STRIDE / FPS, duration: now() });
await audioBrowser.close();
writeFileSync(`${OUT}/soundtrack.wav`, Buffer.from(audio.wav, "base64"));
console.log(`  soundtrack: ${now().toFixed(1)} s, peak ${audio.peak.toFixed(3)} before normalising, ${clicks.length} UI taps`);

// =============================================================== Mux
const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: "inherit" });
const final = PREVIEW ? "renders/bayflyer-demo-preview.mp4" : "renders/bayflyer-demo.mp4";
ff("-framerate", String(FPS / STRIDE), "-i", `${FRAMES}/f%05d.jpg`, "-i", `${OUT}/soundtrack.wav`,
  "-c:v", "libx264", "-preset", "slow", "-crf", PREVIEW ? "24" : "18", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", final);
if (!PREVIEW) {
  ff("-i", final, "-vf", "scale=1280:-2", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "docs/media/bayflyer-demo-720p.mp4");
}
writeFileSync(`${OUT}/telemetry.json`, JSON.stringify({ frames: frameIndex, partAEnd, clicks }));
if (pageErrors.length) console.log(`Page errors:\n${pageErrors.slice(0, 5).join("\n")}`);
console.log(`Wrote ${final}${PREVIEW ? "" : " and docs/media/bayflyer-demo-720p.mp4"}`);
