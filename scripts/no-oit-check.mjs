// Renders on a GPU path without order-independent translucency (?oit=0), as on the iPad 10th gen,
// through every weather preset: Cesium sorts translucent commands by distance there, and any command
// without a bounding volume (e.g. Cesium's clouds) throws on every frame and nothing renders.
// Usage: (stable build on :4173) node scripts/no-oit-check.mjs
import puppeteer from "puppeteer-core";
const b = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1200, height: 800 },
});
const p = await b.newPage();
const errs = [];
p.on("console", (m) => /Render error/.test(m.text()) && errs.push(m.text().slice(0, 160)));
p.on("pageerror", (e) => errs.push(e.message));
await p.goto(`${process.argv[2] ?? "http://localhost:4173/"}?autostart&oit=0`);
await p.waitForFunction(() => window.bayflyer?.ready, { timeout: 120_000 });
let failures = 0;
for (let i = 0; i < 4; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const r = await p.evaluate(() => {
    const s = window.bayflyer.viewer.scene;
    return {
      weather: window.bayflyer.weather.current.label,
      oit: s.orderIndependentTranslucency,
      missing: s.frameState.commandList.filter((c) => c.pass === 10 && !c.boundingVolume).length,
    };
  });
  const ok = !r.oit && r.missing === 0 && errs.length === 0;
  if (!ok) failures++;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${r.weather}: renders without OIT (translucent commands without bounds: ${r.missing}, errors: ${errs.length})`);
  await p.keyboard.press("KeyF");
}
if (errs.length) console.log("   ", errs[0]);
await b.close();
console.log(failures ? `${failures} check(s) failed` : "All no-OIT checks passed.");
process.exit(failures ? 1 : 0);
