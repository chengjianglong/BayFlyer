// Builds every BayFlyer icon from the icon design (docs/brand/bayflyer-icon-source.webp):
// iOS app icon (1024, opaque), web-app icons (512/192), Apple touch icon (180), favicon (64),
// and the iOS launch screen (2732, icon centred on the game's dark background).
// Usage: npm run icons
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";

const SRC = "docs/brand/bayflyer-icon-source.webp";
const NAVY = [23, 54, 87]; // the card's frame colour
const tmp = mkdtempSync(join(tmpdir(), "bayflyer-icons-"));
const ff = (...args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);

// 1) Find the card (the navy-framed rounded square) on its white background, and crop to it.
const full = join(tmp, "full.png");
ff("-i", SRC, "-vf", "format=rgb24", full);
const src = PNG.sync.read(readFileSync(full));
{
  const { width: W, height: H, data } = src;
  const dark = (x, y) => {
    const i = (y * W + x) * 4;
    return (data[i] + data[i + 1] + data[i + 2]) / 3 < 200;
  };
  let L = 0, R = W - 1, T = 0, B = H - 1;
  while (!dark(L, H >> 1)) L++;
  while (!dark(R, H >> 1)) R--;
  while (!dark(W >> 1, T)) T++;
  while (!dark(W >> 1, B)) B--;
  const size = Math.max(R - L, B - T) + 1;
  var crop = { x: Math.round((L + R + 1 - size) / 2), y: Math.round((T + B + 1 - size) / 2), size };
}
const raw = join(tmp, "raw.png");
ff("-i", full, "-vf", `crop=${crop.size}:${crop.size}:${crop.x}:${crop.y},scale=1024:1024:flags=lanczos,format=rgb24`, raw);

// 2) The card's rounded corners leave white wedges: flood-fill them from the image corners with
//    the frame's navy (iOS masks the corners anyway; square web icons then get a clean edge).
const png = PNG.sync.read(readFileSync(raw));
const { width: W, height: H, data } = png;
const light = (i) => (data[i] + data[i + 1] + data[i + 2]) / 3 > 150;
const seen = new Uint8Array(W * H);
const stack = [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]];
while (stack.length) {
  const [x, y] = stack.pop();
  if (x < 0 || y < 0 || x >= W || y >= H || seen[y * W + x]) continue;
  seen[y * W + x] = 1;
  const i = (y * W + x) * 4;
  if (!light(i)) continue;
  data[i] = NAVY[0];
  data[i + 1] = NAVY[1];
  data[i + 2] = NAVY[2];
  stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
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
