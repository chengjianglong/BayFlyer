// Builds, signs, installs and launches BayFlyer on a USB/Wi-Fi-connected iPhone or iPad.
// Usage: npm run ios:install [-- <device-udid>]   (needs the login keychain unlocked for codesign)
import { execFileSync } from "node:child_process";

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });
const out = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" });

let udid = process.argv[2];
if (!udid) {
  // First connected physical iPhone/iPad.
  const list = out("xcrun", ["devicectl", "list", "devices"]);
  const line = list.split("\n").find((l) => /connected|available \(paired\)/.test(l) && /physical/.test(l) && /iPad|iPhone/.test(l));
  udid = line?.match(/([0-9A-F]{8}-[0-9A-F]{16})/)?.[1];
  if (!udid) throw new Error("No connected iPhone/iPad found (xcrun devicectl list devices).");
}
console.log(`Device ${udid}`);

run("npm", ["run", "ios:sync"]);
run("xcodebuild", [
  "-project", "ios/App/App.xcodeproj", "-scheme", "App", "-configuration", "Release",
  "-destination", `id=${udid}`, "-derivedDataPath", "build/ios", "-allowProvisioningUpdates", "-quiet", "build",
]);
run("xcrun", ["devicectl", "device", "install", "app", "--device", udid, "build/ios/Build/Products/Release-iphoneos/App.app"]);
run("xcrun", ["devicectl", "device", "process", "launch", "--device", udid, "com.chengjianglong.bayflyer"]);
console.log("BayFlyer installed and launched.");
