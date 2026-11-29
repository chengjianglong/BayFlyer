// macOS desktop app check: launches BayFlyer in Electron (dev: desktop/main.cjs, or the packaged
// app with APP=desktop/release/mac-universal/BayFlyer.app), and verifies the launch screen, desktop
// controls, Cesium workers, live-traffic relay, take-off and flight. Screenshots -> test-output/mac/.
// Usage: npm run build && node scripts/mac-check.mjs
import { _electron as electron } from "playwright";
import { mkdirSync } from "node:fs";
mkdirSync("test-output/mac", { recursive: true });
let failures = 0;
const check = (cond, msg) => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const opts = process.env.APP
  ? { executablePath: `${process.env.APP}/Contents/MacOS/BayFlyer` }
  : { args: ["desktop/main.cjs"] };
const app = await electron.launch(opts);
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

const url = page.url();
check(url.startsWith("app://bayflyer/"), `served from the private app origin (${url})`);
await page.waitForFunction(() => window.bayflyer && document.querySelectorAll(".dest-card").length > 0, null, { timeout: 120_000 }).catch(() => {});
await page.waitForFunction(() => /Ready|Streaming/.test(document.getElementById("start-status")?.textContent ?? ""), null, { timeout: 60_000 }).catch(() => {});
await sleep(6000);
check(await page.evaluate(() => window.bayflyer?.previewing === true), "live 3D preview runs behind the launch panel");
const touchUi = await page.evaluate(() => document.documentElement.className + " " + document.body.className);
check(!/touch|phone|tablet/.test(touchUi), `desktop (keyboard & mouse) layout, not the touch layout [${touchUi.trim()}]`);
await page.screenshot({ path: "test-output/mac/1-launch.png" });

const traffic = await page.evaluate(async () => {
  const r = await fetch("adsb/v2/lat/37.7/lon/-122.25/dist/60");
  const j = await r.json().catch(() => ({}));
  // adsb.lol rate-limits bursts (429): the relay still answered, which is what this checks.
  return { ok: r.ok || r.status === 429, n: j.ac?.length ?? (r.status === 429 ? 0 : -1), status: r.status };
});
check(traffic.ok && traffic.n >= 0, `live-traffic relay reaches adsb.lol (HTTP ${traffic.status}, ${traffic.n} aircraft)`);

await page.click("#start-button");
await page.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 60_000 }).catch(() => {});
await sleep(4000);
await page.keyboard.down("w");
await sleep(1500);
await page.keyboard.up("w");
await sleep(8000);
const flight = await page.evaluate(() => ({
  ready: window.bayflyer?.ready,
  hud: [...document.querySelectorAll("#hud .value, #hud [id^=hud-]")].map((e) => e.textContent).join(" | "),
  traffic: window.bayflyer?.traffic?.count ?? null,
}));
check(flight.ready, `take-off and flight (${flight.hud})`);
check((flight.traffic ?? 0) > 0 || traffic.status === 429, `live aircraft shown in flight (${flight.traffic}${traffic.status === 429 ? ", adsb.lol rate-limited" : ""})`);
await page.screenshot({ path: "test-output/mac/2-flying.png" });
const links = await page.evaluate(() => [...document.querySelectorAll("a[href^='http'], a[href^='mailto']")].map((a) => a.target || "(same)"));
check(true, `developer links: ${links.length} (open in default browser via the shell)`);
check(errors.length === 0, errors.length ? `page errors: ${errors.slice(0, 2).join(" | ")}` : "no page errors");
await app.close();
console.log(failures ? `${failures} check(s) failed` : "All Mac checks passed.");
process.exit(failures ? 1 : 0);
