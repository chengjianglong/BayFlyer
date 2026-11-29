// Procedural fuselage textures: livery, windows, panel lines, subtle wear. Pure functions -> PNG buffers.
import { PNG } from "pngjs";
import { F_MAX, F_MIN, fuselagePoint, section } from "./design.mjs";
import { clamp, smoothstep } from "./mesh.mjs";

export const TEX_W = 1024; // around the fuselage (u)
export const TEX_H = 2048; // along the fuselage (v = 0 tail .. 1 nose)

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const s = (t) => t * t * (3 - 2 * t);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * s(xf) + (c - a) * s(yf) + (a - b - c + d) * s(xf) * s(yf);
}
const fbm = (x, y) => 0.55 * valueNoise(x, y) + 0.3 * valueNoise(x * 2.1, y * 2.1) + 0.15 * valueNoise(x * 4.3, y * 4.3);

/** Signed distance to a rounded rectangle in (f, u) space; negative inside. */
function roundRect(f, u, f0, f1, u0, u1, r) {
  const cf = (f0 + f1) / 2, cu = (u0 + u1) / 2;
  const hf = (f1 - f0) / 2 - r, hu = (u1 - u0) / 2 - r;
  const qf = Math.abs(f - cf) - hf, qu = Math.abs(u - cu) - hu;
  return Math.hypot(Math.max(qf, 0), Math.max(qu, 0)) + Math.min(Math.max(qf, qu), 0) - r;
}

const WHITE = [0.9, 0.9, 0.88];
const BLUE = [0.05, 0.14, 0.38];
const RED = [0.62, 0.06, 0.05];
const GLASS = [0.015, 0.02, 0.026];
const SEAL = [0.08, 0.08, 0.085];

/** Classifies a fuselage surface point. Returns colour, roughness, and whether it's glass. */
function shade(f, phi) {
  const [, l, u] = fuselagePoint(f, phi);
  const { top } = section(f);
  const side = Math.abs(Math.sin(phi)); // 1 on the flanks
  let color = WHITE;
  let rough = 0.3;
  let glass = false;

  // Livery: a blue band sweeping up toward the tail, red pinstripe beneath.
  const rise = clamp((1.2 - f) / 6.0, 0, 1);
  const bandLo = -0.2 + 0.48 * rise ** 1.3;
  const bandHi = bandLo + lerpN(0.2, 0.12, rise);
  if (side > 0.35 && u > bandLo && u < bandHi) color = BLUE;
  if (side > 0.35 && u > bandLo - 0.07 && u < bandLo - 0.035) color = RED;
  // Blue lower cowl and belly stripe.
  if (f > 2.25 && u < -0.05 && side > 0.2) color = BLUE;

  // Windows.
  let seal = false;
  const windows = [];
  // Wraparound windshield: the sloped top from the cowl to the cabin roof.
  if (f > 1.12 && f < 1.92) {
    const d = Math.max(0.56 - u, Math.max(f - 1.9, 1.14 - f));
    if (Math.abs(l) < 0.02) seal = d < 0.0 ? true : seal;
    else windows.push(d);
  }
  if (side > 0.55) {
    windows.push(roundRect(f, u, 0.18, 1.06, 0.47, 0.9, 0.07)); // door window
    windows.push(roundRect(f, u, -1.05, 0.06, 0.47, 0.88, 0.07)); // rear side window
    windows.push(roundRect(f, u, -1.95, -1.14, 0.5, Math.min(top - 0.06, 0.82), 0.1)); // aft window
  }
  const dWin = Math.min(...windows, 1);
  if (dWin < 0) {
    color = GLASS;
    rough = 0.035;
    glass = true;
  } else if (dWin < 0.018 || seal) {
    color = SEAL;
    rough = 0.6;
  }

  // Panel lines (thin grooves): cowl seam, door outline, baggage door, skin seams, oil door.
  let line = 0;
  const near = (x, x0, w = 0.006) => Math.abs(x - x0) < w;
  if (near(f, 2.24) || near(f, -2.35) || near(f, -3.35)) line = 1;
  if (side > 0.5 && Math.abs(roundRect(f, u, 0.1, 1.12, -0.38, 0.96, 0.04)) < 0.006) line = 1;
  if (l > 0 && side > 0.5 && Math.abs(roundRect(f, u, -1.72, -1.26, -0.2, 0.3, 0.03)) < 0.006) line = 1;
  if (Math.cos(phi) < -0.9 && Math.abs(roundRect(f, l, 2.48, 2.9, -0.14, 0.14, 0.03)) < 0.006) line = 1;
  if (f > -2.35 && f < 2.24 && side < 0.25 && Math.cos(phi) > 0 && near(Math.abs(l), 0.22)) line = 1; // belly seams
  if (line && !glass) {
    color = color.map((c) => c * 0.55);
    rough = 0.5;
  }

  // Wear: oil/exhaust staining along the belly behind the exhaust, faint grime near the tail.
  if (!glass) {
    const belly = smoothstep(0.75, 0.98, Math.cos(phi));
    const streak = belly * smoothstep(2.6, 2.2, f) * smoothstep(-1.8, 0.6, f) * (0.6 + 0.4 * fbm(f * 3, l * 9));
    const grime = 0.04 * fbm(f * 6, phi * 12);
    const k = 1 - 0.35 * streak - grime;
    color = color.map((c) => c * k);
    rough = clamp(rough + 0.08 * streak + 0.06 * (fbm(f * 9, phi * 20) - 0.5), 0.02, 1);
  }
  return { color, rough, glass };
}

function lerpN(a, b, t) {
  return a + (b - a) * t;
}

const toByte = (x) => Math.round(clamp(x, 0, 1) * 255);
const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

export function fuselageTextures() {
  const color = new PNG({ width: TEX_W, height: TEX_H });
  const mr = new PNG({ width: TEX_W, height: TEX_H });
  const glass = new PNG({ width: TEX_W, height: TEX_H });
  const lining = new PNG({ width: TEX_W, height: TEX_H });
  for (let y = 0; y < TEX_H; y++) {
    // Image rows run top-down; glTF v = 0 is the image top. Our v = 0 is the tail.
    const v = (y + 0.5) / TEX_H;
    const f = F_MIN + v * (F_MAX - F_MIN);
    for (let x = 0; x < TEX_W; x++) {
      const phi = ((x + 0.5) / TEX_W) * Math.PI * 2;
      const s = shade(f, phi);
      const i = (y * TEX_W + x) * 4;
      color.data[i] = toByte(srgb(s.color[0]));
      color.data[i + 1] = toByte(srgb(s.color[1]));
      color.data[i + 2] = toByte(srgb(s.color[2]));
      color.data[i + 3] = s.glass ? 0 : 255; // windows are cut out (alpha mask)
      // Glass: smoky tint, opaque enough for reflections to read; invisible elsewhere.
      glass.data.set([toByte(srgb(0.02)), toByte(srgb(0.03)), toByte(srgb(0.035)), s.glass ? 115 : 0], i);
      // Lining: warm grey fabric with the window holes.
      const n = 0.9 + 0.2 * fbm(x * 0.15, y * 0.15);
      lining.data.set([toByte(srgb(0.11 * n)), toByte(srgb(0.105 * n)), toByte(srgb(0.1 * n)), s.glass ? 0 : 255], i);
      mr.data[i] = 255; // occlusion (unused)
      mr.data[i + 1] = toByte(s.rough);
      mr.data[i + 2] = 0; // non-metallic paint and glass
      mr.data[i + 3] = 255;
    }
  }
  return {
    color: PNG.sync.write(color),
    metallicRoughness: PNG.sync.write(mr),
    glass: PNG.sync.write(glass),
    lining: PNG.sync.write(lining),
  };
}

/** Radial motion-blur texture for the spinning propeller disc (RGBA, straight alpha). */
export function propDiscTexture(size = 256) {
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5, dy = (y + 0.5) / size - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const a = Math.atan2(dy, dx);
      const i = (y * size + x) * 4;
      const blade = smoothstep(0.2, 0.32, r) * smoothstep(1.0, 0.93, r);
      const tip = smoothstep(0.86, 0.89, r) * smoothstep(1.0, 0.95, r);
      // Two faint smeared blades.
      const smear = 0.75 + 0.25 * Math.cos(2 * a) ** 8;
      // Mostly a faint dark smear; the painted tips leave only a hint of a yellow circle.
      const alpha = blade * (0.1 + 0.08 * smear) * (1 - 0.6 * tip);
      const k = 0.35 * tip;
      const c = [0.05 + k * 0.8, 0.05 + k * 0.6, 0.05];
      png.data[i] = toByte(srgb(c[0]));
      png.data[i + 1] = toByte(srgb(c[1]));
      png.data[i + 2] = toByte(srgb(c[2]));
      png.data[i + 3] = toByte(alpha);
    }
  }
  return PNG.sync.write(png);
}

/** Instrument panel: six-pack gauges, a radio stack and switches on a dark panel. */
export function panelTexture(w = 1024, h = 448) {
  const png = new PNG({ width: w, height: h });
  // Panel spans l from +0.56 (u = 0, image left) to -0.56 (image right) and u 0.02..0.5 (image bottom..top).
  const gauges = [];
  const R = 0.055;
  for (const [row, uc] of [[0, 0.37], [1, 0.22]]) {
    for (let k = 0; k < 3; k++) gauges.push({ l: 0.47 - k * 0.13, u: uc, row, k });
  }
  for (let k = 0; k < 2; k++) gauges.push({ l: 0.08 - k * 0.12, u: 0.37, small: true }); // engine gauges
  for (let y = 0; y < h; y++) {
    const u = 0.5 - ((y + 0.5) / h) * 0.48;
    for (let x = 0; x < w; x++) {
      const l = 0.56 - ((x + 0.5) / w) * 1.12;
      let c = [0.055, 0.057, 0.06];
      // Radio stack on the right of the panel.
      if (l < -0.12 && l > -0.42 && u > 0.12 && u < 0.46) {
        c = [0.02, 0.02, 0.022];
        const row = Math.floor((u - 0.12) / 0.068);
        const ry = (u - 0.12) - row * 0.068;
        if (ry < 0.004) c = [0.1, 0.1, 0.1];
        if (l > -0.3 && l < -0.2 && ry > 0.02 && ry < 0.045) c = row % 2 ? [0.9, 0.45, 0.05] : [0.1, 0.75, 0.25]; // displays
      }
      for (const g of gauges) {
        const r = Math.hypot(l - g.l, u - g.u) / (g.small ? R * 0.7 : R);
        if (r < 1.12 && r >= 1.0) c = [0.12, 0.12, 0.13]; // bezel
        if (r < 1.0) {
          c = [0.02, 0.02, 0.025];
          const a = Math.atan2(u - g.u, l - g.l);
          const tick = r > 0.8 && r < 0.93 && Math.abs(((a * 12) / Math.PI) % 1) < 0.12;
          if (tick) c = [0.85, 0.85, 0.85];
          // Attitude indicator: blue sky over brown ground.
          if (g.row === 0 && g.k === 1 && r < 0.78) c = u > g.u ? [0.12, 0.35, 0.75] : [0.42, 0.25, 0.1];
          // Needle.
          const na = (g.l * 37 + g.u * 11) % (Math.PI * 2);
          const along = (l - g.l) * Math.cos(na) + (u - g.u) * Math.sin(na);
          const across = Math.abs(-(l - g.l) * Math.sin(na) + (u - g.u) * Math.cos(na));
          if (!(g.row === 0 && g.k === 1) && along > 0 && along < R * 0.75 && across < 0.0025) c = [0.95, 0.95, 0.95];
        }
      }
      // Switch row along the bottom.
      if (u > 0.05 && u < 0.07 && l > 0.1 && l < 0.5 && Math.abs(((l * 100) % 4) - 2) < 0.6) c = [0.75, 0.75, 0.75];
      const i = (y * w + x) * 4;
      png.data.set([toByte(srgb(c[0])), toByte(srgb(c[1])), toByte(srgb(c[2])), 255], i);
    }
  }
  return PNG.sync.write(png);
}
