// Packages the macOS app (iMac / MacBook, Apple Silicon + Intel) from the web build.
// Stages a minimal Electron app in desktop/app (main.cjs + dist/), then runs electron-builder,
// producing desktop/release/BayFlyer-<version>-universal.dmg and a .zip of BayFlyer.app.
// Usage: npm run mac:package   (runs `npm run build` first)
import { cpSync, rmSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const APP = "desktop/app";

rmSync(APP, { recursive: true, force: true });
mkdirSync(APP, { recursive: true });
cpSync("dist", `${APP}/dist`, { recursive: true });
cpSync("desktop/main.cjs", `${APP}/main.cjs`);
writeFileSync(
  `${APP}/package.json`,
  JSON.stringify(
    { name: "bayflyer", productName: "BayFlyer", version: pkg.version, description: pkg.description, author: pkg.author, homepage: pkg.homepage, main: "main.cjs" },
    null,
    2,
  ),
);

const args = ["electron-builder", "--mac", "--config", "desktop/electron-builder.json", "--publish", "never", ...process.argv.slice(2)];
execFileSync("npx", args, { stdio: "inherit" });
