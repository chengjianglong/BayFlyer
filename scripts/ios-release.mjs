// Prepares an App Store build of the iPhone/iPad app:
//  1. requires your own Cesium ion token (VITE_CESIUM_ION_TOKEN in .env.production.local, which git
//     ignores); Cesium's shared demo token is for evaluation only and isn't allowed in a release;
//  2. syncs the version (package.json -> MARKETING_VERSION) and stamps a new build number
//     (CURRENT_PROJECT_VERSION = YYYYMMDDHHmm; every upload needs a higher one);
//  3. builds the web app in production mode and copies it into the iOS project;
//  4. opens Xcode: Product > Archive, then Distribute App > App Store Connect.
// Usage: npm run ios:release
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

const env = {};
for (const f of [".env.production.local", ".env.local", ".env.production", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
    if (m && !(m[1] in env)) env[m[1]] = m[2].trim();
  }
}
const token = process.env.VITE_CESIUM_ION_TOKEN ?? env.VITE_CESIUM_ION_TOKEN ?? "";
const ionSource = readFileSync("node_modules/@cesium/engine/Source/Core/Ion.js", "utf8");
const demoToken = (ionSource.match(/defaultAccessToken =\s*"([^"]+)"/) ?? [])[1];
if (!token || token === demoToken) {
  console.error(`✖ No Cesium ion token of your own.
  Create one at https://ion.cesium.com/tokens (with access to Google Photorealistic 3D Tiles, asset 2275207),
  then put it in .env.production.local (git ignores it):
      VITE_CESIUM_ION_TOKEN=eyJhbGciOi...
  and run npm run ios:release again.`);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const d = new Date();
const p2 = (n) => String(n).padStart(2, "0");
const build = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}`;
const pbx = "ios/App/App.xcodeproj/project.pbxproj";
writeFileSync(
  pbx,
  readFileSync(pbx, "utf8")
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${pkg.version};`)
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`),
);
console.log(`Version ${pkg.version} (build ${build})`);

execSync("npx tsc --noEmit && npx vite build --mode production && npx cap sync ios", { stdio: "inherit" });
const bundle = execSync("ls dist/assets/index-*.js").toString().trim().split("\n")[0];
if (!readFileSync(bundle, "utf8").includes(token)) {
  console.error("✖ The token didn't make it into the build; check .env.production.local.");
  process.exit(1);
}
execSync("open ios/App/App.xcodeproj");
console.log(`
✔ Ready to archive BayFlyer ${pkg.version} (${build}).
  In Xcode: choose "Any iOS Device (arm64)" as the destination, then Product > Archive.
  In the Organizer: Distribute App > App Store Connect > Upload.`);
