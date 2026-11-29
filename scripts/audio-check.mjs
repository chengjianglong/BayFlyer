// Live audio check in Chrome (Mac) and WebKit (iPad): starts on the Take-off tap, follows throttle and
// speed, muffles in the cockpit, falls silent when paused or muted, and remembers mute.
// Usage: stable build served (npm run build && npx vite preview --port 4173), then node scripts/audio-check.mjs
import puppeteer from "puppeteer-core";
import { webkit, devices } from "playwright";
const base = process.argv[2] ?? "http://localhost:4173/";
let failures = 0;
const check = (cond, msg) => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(label, page, { tap, key }) {
  console.log(label);
  await page.goto(base);
  await page.waitForFunction(() => document.getElementById("spawn-select").options.length > 0);
  await tap("#start-button");
  await page.waitForFunction(() => window.bayflyer?.ready);
  await page.evaluate(() => {
    try { localStorage.setItem("bayflyer.touchHelpSeen", "1"); } catch {}
    document.getElementById("touch-help").hidden = true;
  });
  await page.evaluate(() => document.getElementById("touch-help-close")?.click());
  await sleep(1500);
  const dbg = () => page.evaluate(() => ({ running: window.bayflyer.audio.running, ...window.bayflyer.audio.synth?.debug() }));
  let d = await dbg();
  check(d.running && d.master > 0.3, `audio started by the Take-off tap (master ${d.master.toFixed(2)})`);
  const idle = d;
  // Full throttle via the flight state, then let the engine spool up.
  await page.evaluate(() => { window.bayflyer.state.throttle = 1; });
  await sleep(4000);
  d = await dbg();
  check(d.engineHz > idle.engineHz + 5 && d.engineGain > idle.engineGain, `engine pitch and level rise with throttle (${idle.engineHz.toFixed(0)} -> ${d.engineHz.toFixed(0)} Hz)`);
  check(d.windGain > idle.windGain, `wind grows with airspeed (${idle.windGain.toFixed(3)} -> ${d.windGain.toFixed(3)})`);
  await key("KeyC");
  await sleep(800);
  d = await dbg();
  check(d.cabinHz < 3000, `cockpit view muffles the sound (cabin low-pass ${Math.round(d.cabinHz)} Hz)`);
  await key("KeyC");
  await key("Escape");
  await sleep(800);
  check((await dbg()).master < 0.02, "pausing silences the audio");
  await key("Escape");
  await key("KeyU");
  await sleep(1500);
  check((await dbg()).master < 0.02, "U mutes");
  await page.reload();
  await page.waitForFunction(() => window.bayflyer?.ready);
  await key("KeyW"); // a key press restarts audio after a reload
  await sleep(1500);
  d = await dbg();
  check(d.master < 0.02 && (await page.evaluate(() => document.getElementById("pause-sound").textContent)) === "Sound: off", "mute is remembered after a reload");
  await key("KeyU");
  await sleep(1500);
  check((await dbg()).master > 0.3, "U unmutes");
}

const chrome = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1280, height: 720 },
});
const cp = await chrome.newPage();
await run("Chrome (Mac)", cp, { tap: (s) => cp.click(s), key: (k) => cp.keyboard.press(k) });
await chrome.close();

const wk = await webkit.launch();
const ctx = await wk.newContext({ ...devices["iPad Pro 11 landscape"] });
const wp = await ctx.newPage();
await run("WebKit (iPad)", wp, { tap: (s) => wp.tap(s), key: (k) => wp.keyboard.press(k) });
// Touch SND button toggles sound too.
await wp.tap('[data-action="sound"]');
await sleep(1200);
const muted = await wp.evaluate(() => window.bayflyer.audio.muted && document.querySelector('[data-action="sound"]').classList.contains("off"));
check(muted, "iPad SND button mutes (button shown struck through)");
await wp.tap('[data-action="sound"]');
await wk.close();
console.log(failures ? `${failures} check(s) failed` : "All audio checks passed.");
process.exit(failures ? 1 : 0);
