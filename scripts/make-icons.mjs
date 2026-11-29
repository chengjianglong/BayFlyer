// Builds every BayFlyer icon from the key art (docs/brand/bayflyer-key-art.webp):
// iOS app icon (1024, opaque), web-app icons (512/192), Apple touch icon (180), favicon (64),
// and the iOS launch screen (2732, icon centred on the game's dark background).
// Usage: node scripts/make-icons.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";

const SRC = "docs/brand/bayflyer-key-art.webp";
const tmp = mkdtempSync(join(tmpdir(), "bayflyer-icons-"));
const ff = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);

// 1) Square crop of the artwork inside the card's border, above the subtitle line.
const raw = join(tmp, "raw.png");
ff("-i", SRC, "-vf", "crop=588:588:374:58,scale=1024:1024:flags=lanczos,format=rgb24", raw);

// 2) Paint out the card border that clips the top corners: inside each corner, dark pixels take the
//    sky colour from the same row just inside the corner.
const png = PNG.sync.read(readFileSync(raw));
const { width: W, height: H, data } = png;
const px = (x, y) => (y * W + x) * 4;
const luma = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
for (const corner of ["left", "right"]) {
  for (let y = 0; y < 220; y++) {
    // Walk inward from the edge to the first sky pixel (the border is dark navy).
    let sky = -1;
    for (let d = 0; d < 220; d++) {
      const i = px(corner === "left" ? d : W - 1 - d, y);
      if (luma(i) > 85) {
        sky = i;
        break;
      }
    }
    if (sky < 0) continue;
    for (let d = 0; d < 220; d++) {
      const i = px(corner === "left" ? d : W - 1 - d, y);
      if (i === sky) break;
      for (let k = 0; k < 3; k++) data[i + k] = data[sky + k];
    }
  }
}
const icon = join(tmp, "icon1024.png");
writeFileSync(icon, PNG.sync.write(png, { colorType: 2 })); // RGB, no alpha (App Store requirement)

// 3) Every size.
const out = {
  "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png": 1024,
  "public/icons/icon-512.png": 512,
  "public/icons/icon-192.png": 192,
  "public/icons/apple-touch-icon.png": 180,
  "public/icons/favicon-64.png": 64,
  "docs/brand/bayflyer-icon-1024.png": 1024,
};
for (const [path, size] of Object.entries(out)) {
  ff("-i", icon, "-vf", `scale=${size}:${size}:flags=lanczos,format=rgb24`, path);
}

// 4) iOS launch screen: the icon, rounded, centred on the game's background colour.
const splash = 2732, s = 640;
const rounded = join(tmp, "rounded.png");
ff("-i", icon, "-vf", `scale=${s}:${s},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(hypot(max(0,abs(X-${s / 2})-${s / 2 - 140}),max(0,abs(Y-${s / 2})-${s / 2 - 140})),140),0,255)'`, rounded);
for (const name of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) {
  ff("-f", "lavfi", "-i", `color=c=0x05080c:s=${splash}x${splash}`, "-i", rounded, "-filter_complex", `[0][1]overlay=${(splash - s) / 2}:${(splash - s) / 2}`, "-frames:v", "1", `ios/App/App/Assets.xcassets/Splash.imageset/${name}`);
}
console.log("Icons and launch screens written.");
