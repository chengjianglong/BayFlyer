// Mobile check in WebKit (Safari's engine) with iPhone and iPad screen sizes and touch:
// quality profile, layout, virtual stick and throttle, buttons, and screenshots.
// Usage: dev server running, then node scripts/mobile-check.mjs [baseUrl]
import { webkit, devices } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:5173/";
mkdirSync("test-output/mobile", { recursive: true });

const DEVICES = ["iPhone 15 Pro landscape", "iPhone 15 Pro", "iPad Pro 11 landscape"];
const browser = await webkit.launch();
let failures = 0;
const check = (cond, msg) => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};

for (const name of DEVICES) {
  console.log(name);
  const context = await browser.newContext({ ...devices[name] });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const tag = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

  await page.goto(base);
  await page.waitForFunction(() => document.getElementById("spawn-select").options.length > 0);
  await page.screenshot({ path: `test-output/mobile/${tag}-0-start.png` });
  await page.tap("#start-button");
  await page.waitForFunction(() => window.flybay?.ready, null, { timeout: 120_000 });
  await page.waitForTimeout(6000);

  const q = await page.evaluate(() => window.flybay.quality);
  check(q.touch, `touch UI on (${q.device} profile: SSE ${q.maximumScreenSpaceError}, cache ${q.cacheMB} MB, MSAA ${q.msaaSamples})`);
  const visible = await page.evaluate(() => ({
    controls: !document.getElementById("touch-controls").hidden,
    help: getComputedStyle(document.getElementById("help")).display !== "none",
  }));
  check(visible.controls && !visible.help, "stick, throttle and buttons shown; keyboard help hidden");
  await page.screenshot({ path: `test-output/mobile/${tag}-1-flying.png` });

  // Throttle lever to full.
  const thr = await page.locator(".throttle").boundingBox();
  await page.evaluate(({ x, y }) => {
    const el = document.querySelector(".throttle");
    const ev = (type, cy) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x, clientY: cy, bubbles: true, pointerType: "touch" }));
    ev("pointerdown", y + 10);
    ev("pointerup", y + 10);
  }, { x: thr.x + thr.width / 2, y: thr.y });
  // Stick: hold hard right for half a second.
  const stick = await page.locator(".stick").boundingBox();
  const cx = stick.x + stick.width / 2, cy = stick.y + stick.height / 2;
  await page.evaluate(({ cx, cy, r }) => {
    const el = document.querySelector(".stick");
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 9, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }));
    ev("pointerdown", cx, cy);
    ev("pointermove", cx + r, cy);
  }, { cx, cy, r: stick.width / 2 });
  await page.waitForTimeout(500);
  const banked = await page.evaluate(() => {
    const s = window.flybay.state;
    const sky = s.position.map((x) => x / Math.hypot(...s.position));
    const right = [s.forward[1] * s.up[2] - s.forward[2] * s.up[1], s.forward[2] * s.up[0] - s.forward[0] * s.up[2], s.forward[0] * s.up[1] - s.forward[1] * s.up[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return (Math.atan2(-dot(right, sky), dot(s.up, sky)) * 180) / Math.PI;
  });
  await page.screenshot({ path: `test-output/mobile/${tag}-2-bank.png` });
  await page.evaluate(() => document.querySelector(".stick").dispatchEvent(new PointerEvent("pointerup", { pointerId: 9, bubbles: true })));
  check(banked > 15, `virtual stick banks the aircraft right (${banked.toFixed(0)}°)`);

  // Buttons: camera cycles, MAP opens the travel menu.
  await page.tap('[data-action="camera"]');
  check((await page.evaluate(() => window.flybay.camera.mode)) === "cockpit", "CAM switches to the cockpit view");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `test-output/mobile/${tag}-3-cockpit.png` });
  const throttle = await page.evaluate(() => window.flybay.state.throttle);
  check(throttle > 0.85, `throttle lever drives the throttle (${Math.round(throttle * 100)}%)`);
  await page.tap('[data-action="camera"]');
  await page.tap('[data-action="camera"]');
  await page.tap('[data-action="travel"]');
  check(await page.evaluate(() => !document.getElementById("travel").hidden), "MAP opens the travel menu");
  await page.screenshot({ path: `test-output/mobile/${tag}-4-travel.png` });
  await page.tap("text=Napa Valley");
  await page.waitForTimeout(6000);
  check(await page.evaluate(() => document.getElementById("hud-spawn").textContent === "Napa Valley"), "travel by tap works (Napa Valley)");
  await page.screenshot({ path: `test-output/mobile/${tag}-5-napa.png` });

  check(errors.length === 0, errors.length ? `page errors: ${[...new Set(errors)].slice(0, 3).join(" | ")}` : "no page errors");
  await context.close();
}
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "All mobile checks passed.");
process.exit(failures ? 1 : 0);
