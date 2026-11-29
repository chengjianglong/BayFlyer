// Copies package.json's version into the iOS app (MARKETING_VERSION, shown in the App Store), so the
// version the game compares with the App Store's is the one the store knows it by.
// Runs as part of `npm run ios:sync`.
import { readFileSync, writeFileSync } from "node:fs";
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const pbx = "ios/App/App.xcodeproj/project.pbxproj";
const before = readFileSync(pbx, "utf8");
const after = before.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`);
if (after !== before) writeFileSync(pbx, after);
console.log(`iOS MARKETING_VERSION = ${version}${after === before ? " (unchanged)" : ""}`);
