// "Update available" card: with a simulated App Store version (?update=…) it appears on the launch
// screen (Mac, iPhone portrait/landscape), Later hides it, Update opens the App Store page; without a
// newer version (and in the browser) nothing shows. Usage: node scripts/update-check.mjs [url]
import { webkit, chromium, devices } from "playwright";
const base = process.argv[2] ?? "http://localhost:4173/";
let failures = 0;
const check = (c, m) => { console.log(`  ${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failures++; };
const visible = (p) => p.evaluate(() => !document.getElementById("update-card").hidden);
const ch = await chromium.launch({ channel: "chrome" });
const wk = await webkit.launch();
for (const [tag, browser, ctxOpts] of [
  ["mac", ch, { viewport: { width: 1440, height: 900 } }],
  ["iphone-portrait", wk, devices["iPhone 15 Pro"]],
  ["iphone-landscape", wk, devices["iPhone 15 Pro landscape"]],
]) {
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  await p.goto(`${base}?update=1.1`);
  await p.waitForFunction(() => !document.getElementById("update-card").hidden, null, { timeout: 30_000 }).catch(() => {});
  check(await visible(p), `${tag}: a newer App Store version shows the card (${(await p.textContent("#update-text"))?.trim()})`);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `test-output/update/${tag}.png` });
  if (tag === "mac") {
    const [popup] = await Promise.all([ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null), p.click("#update-now")]);
    check(!!popup && /apps\.apple\.com/.test(popup.url()), `Update opens the App Store page (${popup?.url()})`);
    check(!(await visible(p)), "the card closes after Update");
  } else {
    await p.click("#update-later");
    check(!(await visible(p)), `${tag}: Later hides the card`);
  }
  await ctx.close();
}
// Same version as the app, and no simulation at all (the browser never checks): no card.
for (const q of ["?update=1.0", ""]) {
  const ctx = await ch.newContext({ viewport: { width: 1200, height: 800 } });
  const p = await ctx.newPage();
  await p.goto(`${base}${q}`);
  await p.waitForTimeout(6000);
  check(!(await visible(p)), `no card ${q ? "when the store version is the installed one" : "in the browser"}`);
  await ctx.close();
}
await ch.close();
await wk.close();
console.log(failures ? `${failures} check(s) failed` : "All update checks passed.");
process.exit(failures ? 1 : 0);
