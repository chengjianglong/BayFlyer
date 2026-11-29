// Original high-wing, four-seat light aircraft ("BayFlyer Trainer"). Design frame [f, l, u] in metres:
// f forward, l left, u up; origin near the centre of gravity.
import { MeshBuilder, add, airfoilRing, clamp, ellipsoid, lerp, loft, mul, norm, revolve, rotate, smoothstep, sub, teardrop } from "./mesh.mjs";

// ---------- Fuselage ----------
// Stations: [f, halfWidth, top, bottom]
const STATIONS = [
  [3.25, 0.33, 0.22, -0.3],
  [3.05, 0.47, 0.38, -0.44],
  [2.75, 0.55, 0.48, -0.52],
  [2.3, 0.58, 0.54, -0.56],
  [1.9, 0.59, 0.58, -0.58],
  [1.6, 0.6, 0.74, -0.58],
  [1.3, 0.6, 0.93, -0.58],
  [1.1, 0.6, 0.99, -0.58],
  [0.5, 0.6, 1.0, -0.58],
  [-0.4, 0.6, 1.0, -0.56],
  [-0.9, 0.58, 0.97, -0.52],
  [-1.4, 0.52, 0.86, -0.44],
  [-2.0, 0.42, 0.7, -0.33],
  [-2.7, 0.31, 0.57, -0.2],
  [-3.4, 0.21, 0.47, -0.06],
  [-4.1, 0.13, 0.4, 0.06],
  [-4.6, 0.07, 0.35, 0.14],
  [-4.78, 0.03, 0.3, 0.18],
];
export const F_MIN = -4.78;
export const F_MAX = 3.25;

/** Catmull-Rom through the station table (stations are ordered by descending f). */
export function section(f) {
  const S = STATIONS;
  f = clamp(f, F_MIN, F_MAX);
  let i = 0;
  while (i < S.length - 2 && f < S[i + 1][0]) i++;
  const p0 = S[Math.max(i - 1, 0)], p1 = S[i], p2 = S[i + 1], p3 = S[Math.min(i + 2, S.length - 1)];
  const t = (p1[0] - f) / (p1[0] - p2[0]);
  const cr = (a, b, c, d) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  const v = (k) => cr(p0[k], p1[k], p2[k], p3[k]);
  // Boxier through the cabin, rounder at the nose and tail.
  const n = 2 + 0.7 * smoothstep(2.6, 1.6, f) * smoothstep(-2.6, -1.2, f);
  return { hw: v(1), top: v(2), bot: v(3), n };
}

const spow = (x, e) => Math.sign(x) * Math.abs(x) ** e;

/** Surface point at station f and ring angle phi (0 = belly, pi/2 = left side, pi = top). */
export function fuselagePoint(f, phi) {
  const { hw, top, bot, n } = section(f);
  const c = (top + bot) / 2;
  const h = (top - bot) / 2;
  return [f, hw * spow(Math.sin(phi), 2 / n), c - h * spow(Math.cos(phi), 2 / n)];
}

function buildFuselage() {
  const mb = new MeshBuilder();
  const K = 64;
  const rows = 90;
  const ringsAt = (inset) => {
    const rings = [];
    for (let i = 0; i <= rows; i++) {
      const f = F_MAX - (i / rows) * (F_MAX - F_MIN);
      const { top, bot } = section(f);
      const c = [f, 0, (top + bot) / 2];
      const ring = [];
      for (let j = 0; j < K; j++) {
        const p = fuselagePoint(f, (j / K) * Math.PI * 2);
        // Pull the point toward the section centre by `inset` metres.
        const d = sub(p, c);
        const r = Math.hypot(d[1], d[2]);
        ring.push(r > inset * 2 ? add(c, mul(d, (r - inset) / r)) : p);
      }
      rings.push(ring);
    }
    return rings;
  };
  const loftOpts = {
    uvU: (j, k) => j / k,
    uvV: (i, n) => 1 - i / (n - 1), // v = 0 at tail, 1 at nose
    center: (ring) => {
      const f = ring[0][0];
      const { top, bot } = section(f);
      return [f, 0, (top + bot) / 2];
    },
  };
  const rings = ringsAt(0);
  loft(mb, rings, { ...loftOpts, capEnd: true, capUv: [0.5, 0.002] });
  // Glass: the same surface, drawn with a transparent material that is only opaque-ish in the windows.
  const glass = loft(new MeshBuilder(), rings, loftOpts);
  // Cabin lining: an inward-facing skin 3 cm inside, with the same window cut-outs.
  const lining = loft(new MeshBuilder(), ringsAt(0.03), { ...loftOpts, inward: true });
  // Cowling face (dark, with the inlets) as its own part.
  const face = new MeshBuilder();
  const ring = rings[0];
  const c = [F_MAX + 0.01, 0, (section(F_MAX).top + section(F_MAX).bot) / 2];
  const g = face.newGroup();
  const ci = face.v(c, [0, 0], g);
  const ids = ring.map((p) => face.v(p, [0, 0], g));
  for (let j = 0; j < K; j++) face.tri(ci, ids[j], ids[(j + 1) % K], [1, 0, 0]);
  return { skin: mb, cowlFace: face, glass, lining };
}

// ---------- Lifting surfaces ----------
const WING = {
  rootChord: 1.6,
  tipChord: 1.15,
  taperStart: 2.6,
  halfSpan: 5.5,
  rootLE: 0.78,
  tipLE: 0.6,
  u: 1.065,
  dihedralDeg: 1.7,
  aileron: { from: 2.9, to: 5.05, hinge: 0.74 },
};

function wingStation(l) {
  const a = Math.abs(l);
  const t = clamp((a - WING.taperStart) / (WING.halfSpan - WING.taperStart), 0, 1);
  return {
    chord: lerp(WING.rootChord, WING.tipChord, t),
    le: lerp(WING.rootLE, WING.tipLE, t),
    u: WING.u + a * Math.tan((WING.dihedralDeg * Math.PI) / 180),
    incidence: lerp(2.0, 0.0, a / WING.halfSpan), // washout, degrees
  };
}

/** Maps chord coords [x, y] at span station l to the design frame. */
function wingPoint(l, [x, y], thicknessScale = 1, chordScale = 1) {
  const s = wingStation(l);
  const c = s.chord * chordScale;
  const qcF = s.le - 0.25 * s.chord;
  const i = (s.incidence * Math.PI) / 180;
  const a = -(x - 0.25) * c;
  const b = y * c * thicknessScale;
  return [qcF + a * Math.cos(i) - b * Math.sin(i), l, s.u + a * Math.sin(i) + b * Math.cos(i)];
}

const WING_AIRFOIL = [0.02, 0.4, 0.12]; // NACA 2412
const TAIL_AIRFOIL = [0, 0.3, 0.1]; // NACA 0010

function wingSegment(mb, ls, x0, x1, opts = {}) {
  const ring = airfoilRing(x0, x1, 20, ...WING_AIRFOIL);
  const rings = ls.map((l, k) => ring.map((p) => wingPoint(l, p, opts.thick?.[k] ?? 1, opts.chord?.[k] ?? 1)));
  loft(mb, rings, { capStart: opts.capStart, capEnd: opts.capEnd });
}

function buildWing() {
  const main = new MeshBuilder();
  const tips = new MeshBuilder();
  const A = WING.aileron;
  const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  // Centre section, full chord.
  wingSegment(main, span(-A.from, A.from, 28), 0, 1);
  for (const side of [1, -1]) {
    // Outer section ahead of the aileron.
    wingSegment(main, span(side * A.from, side * A.to, 10), 0, A.hinge);
    // Tip: full chord, rounding off.
    const tl = [A.to, 5.2, 5.33, 5.43, 5.5].map((x) => side * x);
    wingSegment(tips, tl, 0, 1, { thick: [1, 1, 0.85, 0.55, 0.12], chord: [1, 1, 0.98, 0.93, 0.8], capEnd: true });
  }
  const ailerons = {};
  for (const [name, side] of [["AileronL", 1], ["AileronR", -1]]) {
    const mb = new MeshBuilder();
    wingSegment(mb, span(side * A.from, side * A.to, 6), A.hinge, 1, { capStart: true, capEnd: true });
    const p0 = wingPoint(side * A.from, [A.hinge, 0]);
    const p1 = wingPoint(side * A.to, [A.hinge, 0]);
    let axis = norm(sub(p1, p0));
    if (axis[1] > 0) axis = mul(axis, -1); // point to the right: + rotation = trailing edge down
    ailerons[name] = { mesh: mb.translate(mul(p0, -1)), pivot: p0, axis };
  }
  return { main, tips, ailerons };
}

function buildStruts() {
  const mb = new MeshBuilder();
  for (const side of [1, -1]) {
    const a = [0.12, side * 0.6, -0.36];
    const b = [0.38, side * 2.75, wingStation(2.75).u - 0.05];
    const dir = norm(sub(b, a));
    const rings = [a, b].map((c) => {
      const ring = [];
      for (let j = 0; j < 16; j++) {
        const t = (j / 16) * Math.PI * 2;
        // Streamlined section: long axis along f.
        const local = [Math.cos(t) * 0.055, 0, Math.sin(t) * 0.022];
        const side3 = norm([-dir[1] * 0, dir[2], -dir[1]]);
        ring.push(add(c, add([local[0], 0, 0], mul(side3, local[2]))));
      }
      return ring;
    });
    loft(mb, rings, { capStart: true, capEnd: true });
  }
  return mb;
}

function buildTail() {
  const fixed = new MeshBuilder();
  // Horizontal stabiliser.
  const H = { rootChord: 1.05, tipChord: 0.8, rootLE: -3.72, tipLE: -3.86, half: 1.75, u: 0.36, hinge: 0.6 };
  const hPoint = (l, [x, y], th = 1) => {
    const t = Math.abs(l) / H.half;
    const c = lerp(H.rootChord, H.tipChord, t);
    return [lerp(H.rootLE, H.tipLE, t) - x * c, l, H.u + y * c * th];
  };
  const hs = Array.from({ length: 11 }, (_, i) => lerp(-H.half, H.half, i / 10));
  const hRing = airfoilRing(0, H.hinge, 16, ...TAIL_AIRFOIL);
  loft(fixed, hs.map((l) => hRing.map((p) => hPoint(l, p))), { capStart: true, capEnd: true });
  const elevator = new MeshBuilder();
  const eRing = airfoilRing(H.hinge, 1, 10, ...TAIL_AIRFOIL);
  loft(elevator, hs.map((l) => eRing.map((p) => hPoint(l, p))), { capStart: true, capEnd: true });
  const e0 = hPoint(0, [H.hinge, 0]);
  const elevatorPart = { mesh: elevator.translate(mul(e0, -1)), pivot: e0, axis: [0, -1, 0] };

  // Vertical fin.
  const V = { rootChord: 1.5, tipChord: 0.85, rootLE: -3.15, tipLE: -4.02, rootU: 0.38, tipU: 1.78, hinge: 0.62 };
  const vPoint = (u, [x, y]) => {
    const t = (u - V.rootU) / (V.tipU - V.rootU);
    const c = lerp(V.rootChord, V.tipChord, t);
    return [lerp(V.rootLE, V.tipLE, t) - x * c, y * c * 0.9, u];
  };
  const us = Array.from({ length: 9 }, (_, i) => lerp(V.rootU, V.tipU, i / 8));
  const finRing = airfoilRing(0, V.hinge, 16, ...TAIL_AIRFOIL);
  const fin = new MeshBuilder();
  loft(fin, us.map((u) => finRing.map((p) => vPoint(u, p))), { capStart: true, capEnd: true });
  // Dorsal fillet blending the fin into the fuselage.
  const dorsal = new MeshBuilder();
  const dRing = airfoilRing(0, 1, 12, ...TAIL_AIRFOIL);
  const dorsalPoint = (u, [x, y]) => {
    const t = (u - 0.42) / 0.25;
    const c = lerp(1.9, 0.0, t) + 0.001;
    return [lerp(-1.9, -3.2, t) - x * c, y * c * 0.12, u];
  };
  loft(dorsal, [0.45, 0.52, 0.6, 0.66].map((u) => dRing.map((p) => dorsalPoint(u, p))), { capEnd: true });

  const rudder = new MeshBuilder();
  const rRing = airfoilRing(V.hinge, 1, 10, ...TAIL_AIRFOIL);
  loft(rudder, us.map((u) => rRing.map((p) => vPoint(u, p))), { capStart: true, capEnd: true });
  const r0 = vPoint(V.rootU, [V.hinge, 0]);
  const r1 = vPoint(V.tipU, [V.hinge, 0]);
  const rudderPart = { mesh: rudder.translate(mul(r0, -1)), pivot: r0, axis: norm(sub(r1, r0)) };

  return { fixed, fin, dorsal, elevator: elevatorPart, rudder: rudderPart, finTip: vPoint(V.tipU, [0.4, 0]) };
}

// ---------- Propeller & spinner ----------
export const PROP_HUB = [3.42, 0, -0.02];
function buildProp() {
  const spinner = new MeshBuilder();
  const profile = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    profile.push([-0.14 + t * 0.48, 0.19 * (1 - t * t) ** 0.55]);
  }
  revolve(spinner, [0, 0, 0], [1, 0, 0], [0, 0, 1], profile, 40);

  const blades = new MeshBuilder();
  const tips = new MeshBuilder();
  const R = 0.95;
  for (const side of [0, Math.PI]) {
    const rs = [0.13, 0.2, 0.3, 0.42, 0.55, 0.68, 0.8, 0.84, 0.9, 0.94, R];
    const ring = airfoilRing(0, 1, 10, 0.02, 0.4, 0.1);
    const sec = (r, k) => {
      const t = r / R;
      const chord = (0.075 + 0.11 * Math.sin(Math.PI * Math.min(t * 1.25, 1))) * (k === rs.length - 1 ? 0.5 : 1);
      const twist = ((38 - 26 * t) * Math.PI) / 180; // blade angle to the plane of rotation
      return ring.map(([x, y]) => {
        // Chord along the rotation direction (+u for the upward blade), thickness along -f (axial).
        const a = (x - 0.35) * chord;
        const b = y * chord;
        const tang = a * Math.cos(twist) - b * Math.sin(twist);
        const axial = a * Math.sin(twist) + b * Math.cos(twist);
        const p = [axial, -tang, r]; // [f, l, u] for a blade pointing up
        return rotate(p, [1, 0, 0], side);
      });
    };
    const inner = rs.filter((r) => r <= 0.84);
    const outer = rs.filter((r) => r >= 0.84);
    loft(blades, inner.map((r) => sec(r, rs.indexOf(r))), { capStart: true });
    loft(tips, outer.map((r) => sec(r, rs.indexOf(r))), { capEnd: true });
  }

  // Blur disc (transparent), slightly behind the blades.
  const disc = new MeshBuilder();
  const g = disc.newGroup();
  const N = 64;
  const center = disc.v([0.01, 0, 0], [0.5, 0.5], g);
  const ring = [];
  for (let j = 0; j < N; j++) {
    const a = (j / N) * Math.PI * 2;
    ring.push(disc.v([0.01, Math.cos(a) * R, Math.sin(a) * R], [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)], g));
  }
  for (let j = 0; j < N; j++) disc.tri(center, ring[j], ring[(j + 1) % N], [1, 0, 0]);
  return { spinner, blades, tips, disc };
}

// ---------- Landing gear ----------
function wheel(mbTire, mbHub, c, r, w) {
  const profile = [];
  for (let i = 0; i <= 12; i++) {
    const t = -1 + (2 * i) / 12;
    const rr = r * (1 - 0.35 * t ** 6);
    profile.push([(t * w) / 2, rr]);
  }
  revolve(mbTire, c, [0, 1, 0], [1, 0, 0], profile, 32);
  ellipsoid(mbHub, c, [r * 0.5, w * 0.52, r * 0.5], 6, 16);
}

function buildGear() {
  const tires = new MeshBuilder();
  const hubs = new MeshBuilder();
  const pants = new MeshBuilder();
  const legs = new MeshBuilder();
  const chrome = new MeshBuilder();
  for (const side of [1, -1]) {
    const axle = [-0.15, side * 1.22, -1.12];
    wheel(tires, hubs, axle, 0.21, 0.14);
    teardrop(pants, add(axle, [0.06, 0, 0.06]), 0.92, 0.25, 0.42);
    // Spring-steel leg: flat, swept down and out.
    const a = [-0.12, side * 0.42, -0.5];
    const b = add(axle, [0, -side * 0.06, 0.15]);
    const rings = [a, b].map((c) => {
      const ring = [];
      for (let j = 0; j < 12; j++) {
        const t = (j / 12) * Math.PI * 2;
        ring.push(add(c, [Math.cos(t) * 0.07, 0, Math.sin(t) * 0.022]));
      }
      return ring;
    });
    loft(legs, rings, { capStart: true, capEnd: true });
  }
  const noseAxle = [2.62, 0, -1.11];
  wheel(tires, hubs, noseAxle, 0.17, 0.12);
  teardrop(pants, add(noseAxle, [0.04, 0, 0.06]), 0.74, 0.21, 0.36);
  revolve(chrome, [2.55, 0, -0.95], [0.12, 0, 1], [1, 0, 0], [[0, 0.035], [0.5, 0.035]], 12, { capStart: true, capEnd: true });
  revolve(legs, [2.5, 0, -0.62], [0.12, 0, 1], [1, 0, 0], [[-0.35, 0.05], [0.1, 0.05]], 12, { capStart: true, capEnd: true });
  return { tires, hubs, pants, legs, chrome };
}

// ---------- Small details ----------
function buildDetails() {
  const metal = new MeshBuilder();
  const black = new MeshBuilder();
  // Exhaust stack under the cowl.
  revolve(metal, [2.35, 0.16, -0.5], [-0.4, 0, -1], [0, 1, 0], [[0, 0.03], [0.14, 0.03]], 12, { capStart: true });
  // Pitot tube under the left wing.
  revolve(metal, [0.9, 3.6, wingStation(3.6).u - 0.1], [1, 0, 0], [0, 0, 1], [[-0.3, 0.008], [0.12, 0.008]], 8, {
    capEnd: true,
  });
  // Comm antennas: thin swept blades on the tailcone top and belly.
  const blade = (base, height, up) => {
    const ring = airfoilRing(0, 1, 6, 0, 0.3, 0.12);
    const rings = [0, 1].map((k) =>
      ring.map(([x, y]) => [base[0] - x * lerp(0.16, 0.08, k) - k * 0.08, y * 0.12 * lerp(0.16, 0.08, k), base[2] + up * k * height]),
    );
    loft(black, rings, { capEnd: true });
  };
  blade([-2.0, 0, fuselagePoint(-2.0, Math.PI)[2] - 0.01], 0.22, 1);
  blade([-1.0, 0, fuselagePoint(-1.0, 0)[2] + 0.01], 0.2, -1);
  return { metal, black };
}

// ---------- Lights ----------
export function lights(finTip) {
  const tipL = [WING.rootLE - 0.65, WING.halfSpan + 0.02, wingStation(WING.halfSpan).u];
  const tipR = [tipL[0], -tipL[1], tipL[2]];
  return {
    navLeft: tipL, // red
    navRight: tipR, // green
    navTail: [-4.82, 0, 0.32], // white
    beacon: add(finTip, [0, 0, 0.04]),
  };
}

// ---------- Cabin interior ----------
function box(mb, c, size, round = 0.35) {
  // Rounded box: a superellipsoid-ish teardrop-free shape built from an ellipsoid with flattened sides.
  const g = new MeshBuilder();
  ellipsoid(g, [0, 0, 0], [0.5, 0.5, 0.5], 10, 16);
  const base = mb.pos.length;
  const shape = (x) => Math.sign(x) * Math.abs(2 * x) ** round * 0.5;
  g.pos.forEach((p, i) => mb.v(add(c, [shape(p[0]) * size[0], shape(p[1]) * size[1], shape(p[2]) * size[2]]), g.uv[i], g.group[i] + 50000 + base));
  for (let t = 0; t < g.idx.length; t += 3) {
    const [a, b, d] = [g.idx[t] + base, g.idx[t + 1] + base, g.idx[t + 2] + base];
    mb.tri(a, b, d, sub(centroid3(mb.pos[a], mb.pos[b], mb.pos[d]), c));
  }
  return mb;
}
const centroid3 = (a, b, c) => mul(add(add(a, b), c), 1 / 3);

function buildInterior() {
  const seats = new MeshBuilder();
  for (const f0 of [0.05, -0.85]) {
    for (const side of [1, -1]) {
      const l = side * 0.29;
      box(seats, [f0, l, -0.18], [0.5, 0.46, 0.12]); // cushion
      box(seats, [f0 - 0.27, l, 0.2], [0.12, 0.44, 0.62]); // back
      box(seats, [f0 - 0.3, l, 0.58], [0.1, 0.24, 0.16]); // headrest
    }
  }
  // Instrument panel with gauges (textured), glareshield above it, yokes.
  const panel = new MeshBuilder();
  const g = panel.newGroup();
  const P = { f: 1.38, l0: -0.56, l1: 0.56, u0: 0.02, u1: 0.5 };
  const pv = [
    panel.v([P.f, P.l0, P.u0], [1, 1], g),
    panel.v([P.f, P.l1, P.u0], [0, 1], g),
    panel.v([P.f + 0.04, P.l1, P.u1], [0, 0], g),
    panel.v([P.f + 0.04, P.l0, P.u1], [1, 0], g),
  ];
  panel.tri(pv[0], pv[1], pv[2], [-1, 0, 0.1]);
  panel.tri(pv[0], pv[2], pv[3], [-1, 0, 0.1]);
  const dark = new MeshBuilder();
  box(dark, [1.5, 0, 0.53], [0.32, 1.12, 0.07], 0.5); // glareshield
  for (const side of [1, -1]) {
    revolve(dark, [1.36, side * 0.3, 0.26], [-1, 0, 0], [0, 0, 1], [[0, 0.018], [0.32, 0.018]], 10, { capEnd: true });
    box(dark, [1.03, side * 0.3, 0.26], [0.04, 0.3, 0.07], 0.5); // yoke handles
  }
  // Pilot in the left seat: torso, arms, head with headset.
  const jacket = new MeshBuilder();
  const skin = new MeshBuilder();
  const headset = new MeshBuilder();
  const L = 0.29;
  ellipsoid(jacket, [0.0, L, 0.2], [0.15, 0.21, 0.3], 10, 16);
  ellipsoid(jacket, [0.1, L, -0.08], [0.28, 0.17, 0.11], 8, 14); // lap
  for (const s of [1, -1]) ellipsoid(jacket, [0.32, L + s * 0.16, 0.2], [0.28, 0.06, 0.06], 8, 10); // arms to the yoke
  ellipsoid(skin, [0.06, L, 0.66], [0.11, 0.09, 0.12], 10, 16);
  revolve(headset, [0.05, L, 0.66], [0, 1, 0], [0, 0, 1], [[-0.11, 0.055], [-0.085, 0.06], [0.085, 0.06], [0.11, 0.055]], 14, {
    capStart: true,
    capEnd: true,
  });
  box(headset, [0.05, L, 0.79], [0.04, 0.2, 0.03], 0.6);
  return { seats, panel, dark, pilot: { jacket, skin, headset } };
}

export function buildAircraft() {
  const fuselage = buildFuselage();
  const wing = buildWing();
  const tail = buildTail();
  const prop = buildProp();
  const gear = buildGear();
  const details = buildDetails();
  const struts = buildStruts();
  const lightPos = lights(tail.finTip);
  const interior = buildInterior();
  const lightMesh = (p, r = 0.035) => ellipsoid(new MeshBuilder(), p, [r * 1.4, r, r], 6, 10);
  return { fuselage, wing, tail, prop, gear, details, struts, lightPos, lightMesh, interior };
}
