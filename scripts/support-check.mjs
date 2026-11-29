// "Support BayFlyer" tips UI with the simulated store (?tips=demo): the link on the launch screen and
// in the pause menu, three tips with prices, a purchase and the thank-you; and that the browser
// doesn't offer tips without the simulation. Screenshots -> test-output/support/.
// Usage: (stable build on :4173) node scripts/support-check.mjs [url]
import { webkit, chromium, devices } from "playwright";
const base = process.argv[2] ?? "http://localhost:4173/";
let failures = 0;
const check = (c, m) => { console.log(`  ${c ? "PASS" : "FAIL"}  ${m}`); if (!c) failures++; };
const wk = await webkit.launch();
const ch = await chromium.launch({ channel: "chrome" });
for (const [tag, browser, opts] of [
  ["iphone-portrait", wk, devices["iPhone 15 Pro"]],
  ["iphone-landscape", wk, devices["iPhone 15 Pro landscape"]],
  ["mac", ch, { viewport: { width: 1440, height: 900 } }],
]) {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(() => { try { localStorage.setItem("bayflyer.touchHelpSeen", "1"); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${base}?tips=demo`);
  await p.waitForFunction(() => document.querySelectorAll(".dest-card").length > 0, null, { timeout: 120_000 });
  const link = p.locator(".launch [data-support]");
  check(await link.isVisible(), `${tag}: the launch screen offers "Support BayFlyer"`);
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await p.waitForSelector(".support-tip", { timeout: 10_000 });
  const tips = await p.$$eval(".support-tip", (bs) => bs.map((b) => b.querySelector("b").textContent + " " + b.querySelector(".support-price").textContent));
  check(tips.length === 3, `${tag}: three tips with prices (${tips.join(" · ")})`);
  await p.screenshot({ path: `test-output/support/${tag}-tips.png` });
  await p.locator(".support-tip").nth(1).click();
  await p.waitForFunction(() => /Thank you/.test(document.getElementById("support-status").textContent), null, { timeout: 5000 }).catch(() => {});
  check(/Thank you/.test(await p.textContent("#support-status")) && !(await p.locator("#support-thanks").isHidden()), `${tag}: a tip says thank you`);
  await p.screenshot({ path: `test-output/support/${tag}-thanks.png` });
  await p.click("#support-close");
  check(await p.locator("#support").isHidden(), `${tag}: Close closes it`);
  if (tag === "mac") {
    // In flight: pause menu -> Support -> Escape closes the dialog, the game stays paused.
    await p.click("#start-button");
    await p.waitForFunction(() => window.bayflyer?.ready, null, { timeout: 60_000 });
    await p.keyboard.press("Escape");
    await p.click("#pause-menu [data-support]");
    await p.waitForSelector(".support-tip");
    await p.keyboard.press("Escape");
    check((await p.locator("#support").isHidden()) && (await p.evaluate(() => window.bayflyer.paused)), "pause menu → Support; Escape closes it and the game stays paused");
  }
  await ctx.close();
}
const ctx = await ch.newContext({ viewport: { width: 1200, height: 800 } });
const p = await ctx.newPage();
await p.goto(base);
await p.waitForFunction(() => document.querySelectorAll(".dest-card").length > 0, null, { timeout: 120_000 });
check(await p.locator("[data-support]").first().isHidden(), "the browser version doesn't offer tips");
await wk.close();
await ch.close();
console.log(failures ? `${failures} check(s) failed` : "All support checks passed.");
process.exit(failures ? 1 : 0);
