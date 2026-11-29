// Mobile check in WebKit (Safari's engine) with iPhone and iPad screen sizes and touch:
// quality profile, layout, virtual stick and throttle, buttons, and screenshots.
// Usage: dev server running, then node scripts/mobile-check.mjs [baseUrl]
import { webkit, devices } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:4173/";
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
  await page.waitForFunction(() => document.querySelectorAll(".dest-card").length > 0);
  await page.screenshot({ path: `test-output/mobile/${tag}-0-start.png` });
  await page.tap("#start-button");
  await page.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 120_000 });
  await page.waitForTimeout(6000);

  // First flight: the "How to fly" card explains the touch controls, and the game waits for it.
  check(await page.evaluate(() => !document.getElementById("touch-help").hidden), "first flight shows the How-to-fly card");
  await page.screenshot({ path: `test-output/mobile/${tag}-0b-help.png` });
  await page.tap("#touch-help-close");
  check(await page.evaluate(() => document.getElementById("touch-help").hidden), "Got it closes the card");

  const q = await page.evaluate(() => window.bayflyer.quality);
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
  // Floating stick: put the thumb somewhere in the middle of the left half (not on the drawn stick)
  // and push hard right for half a second.
  const zone = await page.locator(".stick-zone").boundingBox();
  const stick = await page.locator(".stick").boundingBox();
  const cx = zone.x + zone.width * 0.55, cy = zone.y + zone.height * 0.45;
  await page.evaluate(({ cx, cy, r }) => {
    const el = document.querySelector(".stick-zone");
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 9, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }));
    ev("pointerdown", cx, cy);
    ev("pointermove", cx + r, cy);
  }, { cx, cy, r: stick.width / 2 });
  await page.waitForTimeout(500);
  const banked = await page.evaluate(() => {
    const s = window.bayflyer.state;
    const sky = s.position.map((x) => x / Math.hypot(...s.position));
    const right = [s.forward[1] * s.up[2] - s.forward[2] * s.up[1], s.forward[2] * s.up[0] - s.forward[0] * s.up[2], s.forward[0] * s.up[1] - s.forward[1] * s.up[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return (Math.atan2(-dot(right, sky), dot(s.up, sky)) * 180) / Math.PI;
  });
  await page.screenshot({ path: `test-output/mobile/${tag}-2-bank.png` });
  const moved = await page.evaluate(() => document.querySelector(".stick").classList.contains("active"));
  await page.evaluate(() => document.querySelector(".stick-zone").dispatchEvent(new PointerEvent("pointerup", { pointerId: 9, bubbles: true })));
  check(banked > 15, `floating stick (thumb anywhere on the left) banks right (${banked.toFixed(0)}°)`);
  check(moved, "the stick appears under the thumb");

  // Pull back to climb, let go, and the nose levels itself.
  const pitch = () =>
    page.evaluate(() => {
      const s = window.bayflyer.state;
      const sky = s.position.map((x) => x / Math.hypot(...s.position));
      return (Math.asin(s.forward[0] * sky[0] + s.forward[1] * sky[1] + s.forward[2] * sky[2]) * 180) / Math.PI;
    });
  await page.evaluate(({ cx, cy, r }) => {
    const el = document.querySelector(".stick-zone");
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 11, clientX: x, clientY: y, bubbles: true, pointerType: "touch" }));
    ev("pointerdown", cx, cy);
    ev("pointermove", cx, cy + r * 0.8);
  }, { cx, cy, r: stick.width / 2 });
  await page.waitForTimeout(900);
  const climbing = await pitch();
  await page.evaluate(() => document.querySelector(".stick-zone").dispatchEvent(new PointerEvent("pointerup", { pointerId: 11, bubbles: true })));
  await page.waitForTimeout(4000);
  const settled = await pitch();
  check(climbing > 8 && Math.abs(settled) < 4, `nose levels itself after letting go (${climbing.toFixed(0)}° climb -> ${settled.toFixed(1)}°)`);

  // Rudder: hold ▶ YAW for a second; the heading swings right and the rudder surface deflects.
  const heading = () => page.evaluate(() => Number(document.getElementById("hud-hdg").textContent));
  const h0 = await heading();
  await page.evaluate(() => {
    const b = document.querySelector('.rudder-btn[data-yaw="1"]');
    b.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 21, bubbles: true, pointerType: "touch" }));
  });
  await page.waitForTimeout(1000);
  const held = await page.evaluate(() => document.querySelector('.rudder-btn[data-yaw="1"]').classList.contains("held"));
  await page.screenshot({ path: `test-output/mobile/${tag}-2b-yaw.png` });
  await page.evaluate(() => {
    const b = document.querySelector('.rudder-btn[data-yaw="1"]');
    b.dispatchEvent(new PointerEvent("pointerup", { pointerId: 21, bubbles: true, pointerType: "touch" }));
  });
  const h1 = await heading();
  const turned = ((h1 - h0 + 540) % 360) - 180;
  check(held && turned > 15, `holding ▶ YAW swings the nose right (${h0}° -> ${h1}°, +${turned}°)`);

  const hits = await page.evaluate(() =>
    [...document.querySelectorAll(".rudder-btn")].every((b) => {
      const r = b.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b;
    }),
  );
  check(hits, "rudder buttons are not covered by other controls (real hit test)");

  // Buttons: camera cycles, MAP opens the travel menu.
  await page.tap('[data-action="camera"]');
  check((await page.evaluate(() => window.bayflyer.camera.mode)) === "cockpit" && (await page.textContent('[data-action="camera"]')) === "COCKPIT", "camera button switches to the cockpit view (labelled COCKPIT)");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `test-output/mobile/${tag}-3-cockpit.png` });
  const throttle = await page.evaluate(() => window.bayflyer.state.throttle);
  check(throttle > 0.85, `throttle lever drives the throttle (${Math.round(throttle * 100)}%)`);
  // Photo orbit: drag on the open view to look around, pinch to zoom.
  await page.tap('[data-action="camera"]');
  const orbit0 = await page.evaluate(() => ({ mode: window.bayflyer.camera.mode, label: document.querySelector('[data-action="camera"]').textContent, ...window.bayflyer.camera.orbit }));
  await page.evaluate(() => {
    // Synthetic touches have pointer ids the browser doesn't know, so Cesium's own pointer capture
    // throws; real touches don't. Tolerate it for these test gestures only.
    const orig = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function (id) { try { orig.call(this, id); } catch {} };
    const c = window.bayflyer.viewer.scene.canvas;
    const r = c.getBoundingClientRect();
    const x = r.left + r.width * 0.7, y = r.top + r.height * 0.45;
    const ev = (type, id, px, py) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: px, clientY: py, bubbles: true, pointerType: "touch" }));
    ev("pointerdown", 31, x, y); ev("pointermove", 31, x - 120, y + 40); ev("pointerup", 31, x - 120, y + 40);
    ev("pointerdown", 32, x - 60, y); ev("pointerdown", 33, x + 60, y);
    ev("pointermove", 33, x + 160, y); ev("pointerup", 32, x - 60, y); ev("pointerup", 33, x + 160, y);
  });
  const orbit1 = await page.evaluate(() => ({ ...window.bayflyer.camera.orbit }));
  check(orbit0.mode === "orbit" && orbit0.label === "PHOTO" && orbit1.yaw !== orbit0.yaw && orbit1.distance < orbit0.distance && !orbit1.autoRotate,
    `photo orbit: drag rotates (${orbit0.yaw.toFixed(0)}° -> ${orbit1.yaw.toFixed(0)}°), pinch zooms (${orbit0.distance.toFixed(0)} -> ${orbit1.distance.toFixed(1)} m)`);
  await page.screenshot({ path: `test-output/mobile/${tag}-3b-photo.png` });
  await page.tap('[data-action="camera"]');
  await page.tap('[data-action="travel"]');
  check(await page.evaluate(() => !document.getElementById("travel").hidden), "MAP opens the travel menu");
  await page.screenshot({ path: `test-output/mobile/${tag}-4-travel.png` });
  await page.tap("text=Napa Valley");
  await page.waitForTimeout(6000);
  check(await page.evaluate(() => document.getElementById("hud-spawn").textContent === "Napa Valley"), "travel by tap works (Napa Valley)");
  await page.screenshot({ path: `test-output/mobile/${tag}-5-napa.png` });

  // A hardware keyboard (iPad Magic Keyboard): keys fly the plane and the key guide appears.
  await page.keyboard.down("KeyC");
  await page.keyboard.up("KeyC");
  const kb = await page.evaluate(() => ({
    guide: getComputedStyle(document.getElementById("help")).display !== "none",
    mode: window.bayflyer.camera.mode,
  }));
  check(kb.guide, "a hardware keyboard shows the key guide, as on a Mac");

  // Stop flying any time: pause freezes the aircraft; Resume continues; End flight asks once.
  const pos = () => page.evaluate(() => window.bayflyer.state.position);
  await page.tap('[data-action="pause"]');
  const a = await pos();
  await page.waitForTimeout(1500);
  const b = await pos();
  check((await page.evaluate(() => window.bayflyer.paused)) && Math.hypot(...b.map((x, i) => x - a[i])) < 1, "pause button stops the flight");
  await page.screenshot({ path: `test-output/mobile/${tag}-6-paused.png` });
  await page.tap("#pause-end");
  check(await page.isVisible("#pause-end-yes"), "End flight asks for confirmation");
  await page.screenshot({ path: `test-output/mobile/${tag}-7-confirm.png` });
  await page.tap("#pause-end-no");
  await page.waitForTimeout(1200);
  const c = await pos();
  check(!(await page.evaluate(() => window.bayflyer.paused)) && Math.hypot(...c.map((x, i) => x - b[i])) > 20, "Keep flying resumes the flight");
  await page.tap('[data-action="pause"]');
  await page.tap("#pause-end");
  await page.tap("#pause-end-yes");
  await page.waitForFunction(() => !document.getElementById("start").hidden && !window.bayflyer?.ready, null, { timeout: 15000 }).catch(() => {});
  check(await page.evaluate(() => !document.getElementById("start").hidden && !window.bayflyer?.ready), "End flight returns to the start screen");

  // Dropped map-tile downloads ("Failed to load resource") are network noise, not game errors.
  const net = errors.filter((e) => e.startsWith("Failed to load resource"));
  const real = errors.filter((e) => !e.startsWith("Failed to load resource"));
  if (net.length) console.log(`  note  ${net.length} map-tile download(s) dropped by the network (retried by Cesium)`);
  check(real.length === 0, real.length ? `page errors: ${[...new Set(real)].slice(0, 3).join(" | ")}` : "no page errors");
  await context.close();
}
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "All mobile checks passed.");
process.exit(failures ? 1 : 0);
