// Address flight check, on the launch screen and in flight:
//  A) start from an address: the flight begins circling it;
//  B) start from a general location with a destination address: the autopilot flies there at a safe
//     height and circles it; any input takes over, O resumes; the travel menu flies to another address.
// Screenshots -> test-output/address/. Usage: (stable build on :4173) node scripts/address-check.mjs [url]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:4173/";
const START = process.env.START ?? "742 Valencia St, San Francisco";
const GOAL = process.env.GOAL ?? "Palace of Fine Arts, San Francisco";
const SECOND = process.env.SECOND ?? "Coit Tower";
mkdirSync("test-output/address", { recursive: true });
let failures = 0;
const check = (cond, msg) => {
  console.log(`  ${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1440, height: 900 },
  protocolTimeout: 300_000,
});
const errors = [];

async function open() {
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.bayflyer && document.querySelectorAll(".dest-card").length > 0, { timeout: 120_000 });
  return page;
}
async function searchAndPick(page, form, text) {
  await page.click(`${form} input`, { clickCount: 3 });
  await page.type(`${form} input`, text);
  await page.keyboard.press("Enter");
  await page.waitForSelector(`${form} .address-result`, { timeout: 20_000 });
  const first = await page.$eval(`${form} .address-result`, (b) => b.textContent);
  await page.click(`${form} .address-result`);
  return first;
}
const ready = (page) =>
  page.waitForFunction(() => /^Ready/.test(document.getElementById("start-status").textContent), { timeout: 90_000 }).catch(() => {});
const status = (page) =>
  page.evaluate(() => {
    const b = window.bayflyer;
    const [x, y, z] = b.state.position;
    const lon = (Math.atan2(y, x) * 180) / Math.PI;
    const lat = (Math.atan2(z, Math.hypot(x, y) * (1 - 6.69437999014e-3)) * 180) / Math.PI;
    const p = b.place;
    const k = Math.cos(((p?.lat ?? 0) * Math.PI) / 180);
    const alt = Math.hypot(x, y, z) ? Number(document.getElementById("hud-alt").textContent.replace(/,/g, "")) / 3.28084 : 0;
    return {
      d: p ? Math.hypot((lon - p.lon) * 111320 * k, (lat - p.lat) * 110574) : NaN,
      circling: b.circling,
      crashed: b.crashed,
      alt: Math.round(alt),
      place: p,
    };
  });
async function track(page, seconds, tag) {
  const ds = [];
  let crashed = false;
  for (let t = 0; t < seconds; t += 4) {
    await sleep(4000);
    const s = await status(page);
    crashed ||= s.crashed;
    ds.push(Math.round(s.d));
    if (tag && t === 20) await page.screenshot({ path: `test-output/address/${tag}.png` });
  }
  return { ds, crashed };
}

// A) Start from an address.
console.log("A) start from an address");
let page = await open();
await page.click('#start-mode [data-mode="address"]');
check(!(await page.$eval("#start-address-box", (e) => e.hidden)) && (await page.$eval("#start-general", (e) => e.hidden)), "“An address” shows the start-address search instead of the location cards");
const startPick = await searchAndPick(page, "#start-address", START);
check(/Finding/.test(await page.$eval("#start-status", (e) => e.textContent)), "the status says the address is being looked up");
await ready(page);
check(!!(await page.evaluate(() => window.bayflyer.place)), "“Ready” only once the start address is ready");
let s = await status(page);
const caption = await page.$eval("#preview-name", (e) => e.textContent);
check(!!s.place && Math.abs(s.d - 650) < 120, `preview starts on the circle around the start address (${caption}, ${Math.round(s.d)} m out, circling at ${s.place?.altMsl} m)`);
await sleep(6000);
await page.screenshot({ path: "test-output/address/A1-preview.png" });
await page.click("#start-button");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 60_000 });
let run = await track(page, 40, "A2-circling-start");
console.log(`    distance every 4 s: ${run.ds.join(", ")}`);
check((await status(page)).circling && run.ds.every((d) => d > 350 && d < 1100) && !run.crashed, "takes off circling the start address, without a crash");
// Back to a general location: the cards and the default flow still work.
await page.close();

// B) General location + destination address.
console.log("B) general start + destination address");
page = await open();
await page.click('.dest-card[data-spawn="0"]');
const goalPick = await searchAndPick(page, "#goal-address", GOAL);
await ready(page);
s = await status(page);
const label = await page.$eval("#start-button", (e) => e.textContent.trim());
const meta = await page.$eval("#preview-meta", (e) => e.textContent);
check(/fly there/i.test(label) && meta.includes("→"), `destination chosen (${goalPick.replace(/\s+/g, " ").slice(0, 40)}): "${label}", caption "${meta}"`);
check(s.d > 2500, `the preview stays at the general start location (${Math.round(s.d)} m from the destination)`);
await sleep(4000);
await page.screenshot({ path: "test-output/address/B1-preview.png" });
await page.click("#start-button");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 60_000 });
run = await track(page, 150, "B2-on-the-way");
console.log(`    distance every 4 s: ${run.ds.join(", ")}`);
const last = run.ds.slice(-6);
check(Math.min(...run.ds) < 1000 && last.every((d) => d > 350 && d < 1100), `autopilot flies from the start to the destination and circles it (last: ${last.join(", ")})`);
check(!run.crashed, "no crash on the way or while circling");
await page.screenshot({ path: "test-output/address/B3-circling-goal.png" });

// Take over, resume.
await page.keyboard.down("ArrowLeft");
await sleep(400);
await page.keyboard.up("ArrowLeft");
await sleep(300);
check(!(await page.evaluate(() => window.bayflyer.circling)), "any stick input takes the controls back from the autopilot");
await page.keyboard.press("KeyO");
await sleep(300);
check(await page.evaluate(() => window.bayflyer.circling), "O resumes circling");

// In flight: search from the travel menu.
await page.keyboard.press("KeyM");
await searchAndPick(page, "#travel-address", SECOND);
await page.waitForFunction(() => /Coit/i.test(window.bayflyer.place?.label ?? ""), { timeout: 60_000 }).catch(() => {});
await sleep(3000);
s = await status(page);
check(/Coit/i.test(s.place?.label ?? "") && s.d > 900 && s.d < 2200 && s.circling, `travel-menu search flies to another address (${s.place?.label}, ${Math.round(s.d)} m out)`);
await sleep(20000);
await page.screenshot({ path: "test-output/address/C-travel.png" });

check(errors.length === 0, errors.length ? `page errors: ${errors.slice(0, 2).join(" | ")}` : "no page errors");
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "All address checks passed.");
process.exit(failures ? 1 : 0);
