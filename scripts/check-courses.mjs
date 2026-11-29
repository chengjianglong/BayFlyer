// Ring courses: (1) every leg clears the real 3D terrain by 25 m (gates marked `under` excepted),
// (2) an autopilot flies each course through every gate without crashing.
// Usage: node scripts/check-courses.mjs [baseUrl]   (stable build :4173 by default)
import puppeteer from "puppeteer-core";
const base = process.argv[2] ?? process.env.BASE ?? "http://localhost:4173/";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1280, height: 720 },
  protocolTimeout: 900_000,
});
let failures = 0;
const check = (ok, msg) => { console.log(`  ${ok ? "PASS" : "FAIL"}  ${msg}`); if (!ok) failures++; };

// --- 1. Terrain clearance along each leg (live mode: tiles stream on demand).
if (!process.env.SKIP_CLEARANCE) {
  const page = await browser.newPage();
  await page.goto(`${base}?autostart`);
  await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
  const courses = await page.evaluate(async () => window.bayflyer.coursesData);
  for (const c of courses) {
    const pts = [{ ...c.start }, ...c.gates];
    let worst = Infinity, where = "";
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const samples = [];
      for (let k = 0; k <= 20; k++) samples.push([a.lon + (b.lon - a.lon) * (k / 20), a.lat + (b.lat - a.lat) * (k / 20), a.alt + (b.alt - a.alt) * (k / 20)]);
      const heights = await page.evaluate((s) => window.bayflyer.surfaceMsl(s.map((p) => [p[0], p[1]])), samples);
      heights.forEach((h, k) => {
        if (h === null) return;
        const nearUnder = (b.under && k > 14) || (a.under && k < 6);
        if (nearUnder) return;
        const clearance = samples[k][2] - h;
        if (clearance < worst) { worst = clearance; where = `leg ${i}→${i + 1}`; }
      });
    }
    check(worst >= 25, `${c.name}: lowest clearance ${Math.round(worst)} m (${where})`);
  }
  await page.close();
}

// --- 2. Fly each course on autopilot (record mode, fixed steps).
for (const id of ["golden-gate-run", "bay-circuit", "napa-sprint"]) {
  const page = await browser.newPage();
  await page.goto(`${base}?record&spawn=0`);
  await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
  await page.evaluate((id) => window.bayflyer.startCourse(id), id);
  await page.waitForFunction(() => window.bayflyer.courses.status.total > 0, { timeout: 60_000 });
  await page.evaluate(() => window.bayflyer.frame(0, 20000));
  let crashes = 0, wasCrashed = false, st;
  for (let f = 0; f < 30 * 420; f++) {
    st = await page.evaluate(() => {
      const f = window.bayflyer, s = f.courses.status;
      if (!s.finished) {
        // Fly like a player: steep banks toward the next gate, at the gate's altitude.
        const c = f.courses.course, g = c.gates[s.next], gs = f.courses.gates[s.next];
        const p = f.state.position;
        // Pure pursuit of the gate centre (the trainer turns at ~10°/s in a steep bank).
        const t = gs.center;
        // Geodetic latitude (WGS84), not geocentric: they differ by ~0.19° here, about 21 km.
        const e2 = 6.69437999014e-3, geo = (q) => [Math.atan2(q[1], q[0]), Math.atan2(q[2], Math.hypot(q[0], q[1]) * (1 - e2))];
        const [lo, la] = geo(p), [tlo, tla] = geo(t);
        const dE = (tlo - lo) * Math.cos(la), dN = tla - la;
        const heading = (Math.atan2(dE, dN) * 180 / Math.PI + 360) % 360;
        f.autopilot = { heading, altitudeMsl: g.alt, throttle: 0.55, maxBankDeg: 65 };
      }
      return { ...s, crashed: f.crashed };
    });
    if (st.crashed && !wasCrashed) crashes++;
    wasCrashed = st.crashed;
    if (st.finished) break;
    if (f % 300 === 0) console.log(`    ${id}: t=${(f / 30).toFixed(0)} s, gate ${st.next + 1}/${st.total}`);
    await page.evaluate(() => window.bayflyer.frame(1 / 30, 60));
  }
  console.log("    crossings:", JSON.stringify(await page.evaluate(() => window.bayflyer.courses.crossings)));
  check(st.finished && st.missed === 0 && crashes === 0, `${id}: ${st.finished ? "finished" : `stopped at gate ${st.next + 1}/${st.total}`}, missed ${st.missed}, crashes ${crashes}`);
  await page.close();
}
await browser.close();
console.log(failures ? `${failures} check(s) failed` : "All course checks passed.");
process.exit(failures ? 1 : 0);
