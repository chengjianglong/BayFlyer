// Dives the plane into the Bay and checks that it crashes and then respawns.
import puppeteer from "puppeteer-core";
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  defaultViewport: { width: 1280, height: 720 },
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.goto("http://localhost:5173/?autostart&spawn=1");
await page.waitForFunction(() => window.bayflyer?.ready, { timeout: 90_000 });
await new Promise((r) => setTimeout(r, 5000));
await page.keyboard.down("ArrowUp"); // push the nose down
const t0 = Date.now();
await page.waitForFunction(() => window.bayflyer.crashed, { timeout: 30_000 });
await page.keyboard.up("ArrowUp");
console.log(`crashed after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
await page.screenshot({ path: "test-output/6-crash.png" });
await page.waitForFunction(() => !window.bayflyer.crashed, { timeout: 10_000 });
console.log("respawned:", await page.evaluate(() => document.getElementById("hud-alt").textContent), "ft");
console.log(errors.length ? `ERRORS: ${errors.join(" | ")}` : "No page errors.");
await browser.close();
