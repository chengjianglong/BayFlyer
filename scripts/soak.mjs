// Continuous-flight soak test: flies for several minutes, travels between regions, crashes on
// purpose, reloads the page mid-flight, and checks that the flight never ends on its own.
// Usage: node scripts/soak.mjs [baseUrl=http://localhost:4173/] [minutes=8]
import puppeteer from "puppeteer-core";
const base = process.argv[2] ?? "http://localhost:4173/";
const minutes = Number(process.argv[3] ?? 8);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1280, height: 720 },
  protocolTimeout: 300_000,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const status = () =>
  page.evaluate(() => ({
    flying: !!window.bayflyer?.ready && document.getElementById("start").hidden,
    crashed: window.bayflyer?.crashed,
    pos: window.bayflyer?.state.position.map((x) => Math.round(x)),
    near: document.getElementById("hud-spawn")?.textContent,
    alt: document.getElementById("hud-alt")?.textContent,
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null,
  }));
let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};

// Start a normal flight from the start screen.
await page.goto(base);
// Wait until the game's script has initialised the start screen (it fills the destination list).
await page.waitForFunction(() => document.getElementById("spawn-select").options.length > 0);
await page.click("#start-button");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
await sleep(3000);
let s = await status();
check(s.flying, `flight started near ${s.near}`);

// 1) A page reload mid-flight resumes the same flight.
await sleep(5000);
const before = (await status()).pos;
await page.reload();
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
await sleep(2000);
s = await status();
const moved = Math.hypot(...s.pos.map((x, i) => x - before[i]));
check(s.flying && moved < 1500, `reload resumed the flight (${Math.round(moved)} m from where it was, not back at the start screen)`);

// 2) A crash recovers above the crash site instead of ending the flight or teleporting away.
const crashFrom = s.pos;
await page.keyboard.down("ArrowUp");
await page.waitForFunction(() => window.bayflyer.crashed, { timeout: 60_000 }).catch(() => {});
await page.keyboard.up("ArrowUp");
check((await status()).crashed, "dived into the Bay and crashed");
await page.waitForFunction(() => !window.bayflyer.crashed, { timeout: 10_000 }).catch(() => {});
await sleep(1500);
s = await status();
const fromCrash = Math.hypot(...s.pos.map((x, i) => x - crashFrom[i]));
check(s.flying && !s.crashed && fromCrash < 3000, `recovered near the crash site (${Math.round(fromCrash)} m away, alt ${s.alt} ft)`);

// 3) Long flight with travel between regions, checking every 30 s that we're still flying.
const stops = ["Napa Valley", "Mt. Diablo", "Downtown San Jose", "Point Reyes", "Half Moon Bay", "Golden Gate"];
const end = Date.now() + minutes * 60_000;
let tick = 0, lastHeap = null;
while (Date.now() < end) {
  if (tick % 4 === 0) {
    const name = stops[(tick / 4) % stops.length];
    await page.keyboard.press("KeyM");
    await sleep(200);
    await page.evaluate((n) => [...document.querySelectorAll(".travel-regions button")].find((b) => b.textContent === n).click(), name);
  }
  // Gentle manoeuvring so the flight isn't just a straight line.
  const key = ["ArrowLeft", "ArrowRight", "ArrowDown", "KeyW"][tick % 4];
  await page.keyboard.down(key);
  await sleep(600);
  await page.keyboard.up(key);
  await sleep(29_400);
  s = await status();
  lastHeap = s.heapMB;
  const mins = ((minutes * 60_000 - (end - Date.now())) / 60_000).toFixed(1);
  check(s.flying, `t+${mins} min: still flying near ${s.near}, alt ${s.alt} ft, JS heap ${s.heapMB} MB`);
  tick++;
}

// 4) Esc pauses (the aircraft stops) and Esc again resumes.
await page.keyboard.press("Escape");
await sleep(300);
const p0 = (await status()).pos;
await sleep(2000);
const p1 = (await status()).pos;
const pausedOk = (await page.evaluate(() => window.bayflyer.paused)) && Math.hypot(...p1.map((x, i) => x - p0[i])) < 1;
await page.keyboard.press("Escape");
await sleep(1500);
const p2 = (await status()).pos;
check(pausedOk && Math.hypot(...p2.map((x, i) => x - p1[i])) > 20, "Esc pauses the flight (aircraft stops) and Esc resumes it");

// 5) The player ends the flight on purpose: back to the start screen, and no resume afterwards.
await page.keyboard.press("KeyM");
await sleep(200);
await page.click("#end-flight");
await page.waitForSelector("#pause-end-yes", { visible: true });
await page.click("#pause-end-yes");
await page.waitForSelector("#start-button");
await sleep(1500);
const ended = await page.evaluate(() => !document.getElementById("start").hidden && !window.bayflyer);
check(ended, "End flight returns to the start screen without resuming");

console.log(errors.length ? `Page errors (${errors.length}):\n${[...new Set(errors)].slice(0, 10).join("\n")}` : "No page errors.");
console.log(failures ? `${failures} check(s) failed` : "All continuity checks passed.");
await browser.close();
process.exit(failures ? 1 : 0);
