// Small mesh toolkit for the aircraft generator. Design frame: [f, l, u] = forward, left, up (metres).
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 1];
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const centroid = (pts) => mul(pts.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / pts.length);

/** Rotates v about unit axis k by angle a (right-handed). */
export function rotate(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}

/** Indexed triangle mesh with smooth normals per smoothing group, built in the design frame. */
export class MeshBuilder {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.group = [];
    this.idx = [];
    this.nextGroup = 1;
  }
  newGroup() {
    return this.nextGroup++;
  }
  v(p, uv = [0, 0], group = 0) {
    this.pos.push(p);
    this.uv.push(uv);
    this.group.push(group);
    return this.pos.length - 1;
  }
  /** Adds a triangle, flipping it if its normal points against `outward`. */
  tri(a, b, c, outward) {
    const P = this.pos;
    const n = cross(sub(P[b], P[a]), sub(P[c], P[a]));
    if (len(n) < 1e-14) return;
    if (outward && dot(n, outward) < 0) [b, c] = [c, b];
    this.idx.push(a, b, c);
  }
  /** Area-weighted smooth normals; vertices at the same spot in the same group share a normal. */
  normals() {
    const acc = new Map();
    const key = (i) => `${this.group[i]}|${this.pos[i].map((x) => x.toFixed(5)).join(",")}`;
    for (let t = 0; t < this.idx.length; t += 3) {
      const [a, b, c] = [this.idx[t], this.idx[t + 1], this.idx[t + 2]];
      const n = cross(sub(this.pos[b], this.pos[a]), sub(this.pos[c], this.pos[a]));
      for (const i of [a, b, c]) {
        const k = key(i);
        acc.set(k, add(acc.get(k) ?? [0, 0, 0], n));
      }
    }
    return this.pos.map((_, i) => norm(acc.get(key(i)) ?? [0, 0, 1]));
  }
  /** Moves every vertex by -pivot (for parts parented to a hinge/prop node). */
  translate(offset) {
    this.pos = this.pos.map((p) => add(p, offset));
    return this;
  }
}

/**
 * Lofts closed rings (each the same point count) into a skin.
 * opts.uvU(j, K), opts.uvV(i) give texture coords; opts.capStart/capEnd add flat fans.
 */
export function loft(mb, rings, opts = {}) {
  const K = rings[0].length;
  const group = opts.group ?? mb.newGroup();
  const ids = rings.map((ring, i) => {
    const row = [];
    for (let j = 0; j <= K; j++) {
      const p = ring[j % K];
      const u = opts.uvU ? opts.uvU(j, K) : j / K;
      const v = opts.uvV ? opts.uvV(i, rings.length) : i / (rings.length - 1);
      row.push(mb.v(p, [u, v], group));
    }
    return row;
  });
  const centers = rings.map((r) => opts.center?.(r) ?? centroid(r));
  for (let i = 0; i < rings.length - 1; i++) {
    const c = lerp3(centers[i], centers[i + 1], 0.5);
    for (let j = 0; j < K; j++) {
      const a = ids[i][j], b = ids[i][j + 1], d = ids[i + 1][j], e = ids[i + 1][j + 1];
      const quadCenter = centroid([mb.pos[a], mb.pos[b], mb.pos[d], mb.pos[e]]);
      const out = opts.inward ? sub(c, quadCenter) : sub(quadCenter, c);
      mb.tri(a, b, e, out);
      mb.tri(a, e, d, out);
    }
  }
  const cap = (ringIndex, neighbourIndex, capUv) => {
    const g = mb.newGroup();
    const c = centers[ringIndex];
    const out = sub(c, centers[neighbourIndex]);
    const ci = mb.v(c, capUv, g);
    const r = rings[ringIndex].map((p) => mb.v(p, capUv, g));
    for (let j = 0; j < K; j++) mb.tri(ci, r[j], r[(j + 1) % K], out);
  };
  if (opts.capStart) cap(0, 1, opts.capUv ?? [0, 0]);
  if (opts.capEnd) cap(rings.length - 1, rings.length - 2, opts.capUv ?? [0, 0]);
  return mb;
}

/** Surface of revolution about an axis through `origin`. profile: [[axial, radius], ...]. */
export function revolve(mb, origin, axis, ref, profile, segments, opts = {}) {
  axis = norm(axis);
  ref = norm(sub(ref, mul(axis, dot(ref, axis))));
  const rings = profile.map(([a, r]) => {
    const ring = [];
    for (let j = 0; j < segments; j++) {
      const dir = rotate(ref, axis, (j / segments) * Math.PI * 2);
      ring.push(add(add(origin, mul(axis, a)), mul(dir, Math.max(r, 1e-5))));
    }
    return ring;
  });
  return loft(mb, rings, {
    ...opts,
    center: (ring) => {
      const c = centroid(ring);
      return c;
    },
  });
}

/** Ellipsoid centred at c with semi-axes [sf, sl, su]. */
export function ellipsoid(mb, c, s, rings = 14, segs = 24) {
  const profile = [];
  for (let i = 0; i <= rings; i++) {
    const t = -1 + (2 * i) / rings;
    const a = Math.sin((t * Math.PI) / 2);
    profile.push([a * s[0], Math.cos((t * Math.PI) / 2)]);
  }
  // Revolve a unit profile about f, then scale l/u.
  const tmp = new MeshBuilder();
  revolve(tmp, [0, 0, 0], [1, 0, 0], [0, 0, 1], profile, segs);
  const base = mb.pos.length;
  tmp.pos.forEach((p, i) => mb.v(add(c, [p[0], p[1] * s[1], p[2] * s[2]]), tmp.uv[i], tmp.group[i] + 10000 * mb.nextGroup));
  mb.nextGroup++;
  for (let t = 0; t < tmp.idx.length; t += 3) {
    const [a, b, d] = [tmp.idx[t] + base, tmp.idx[t + 1] + base, tmp.idx[t + 2] + base];
    const out = sub(centroid([mb.pos[a], mb.pos[b], mb.pos[d]]), c);
    mb.tri(a, b, d, out);
  }
  return mb;
}

/** NACA 4-digit half-thickness and camber at chord fraction x (closed trailing edge). */
export function naca(x, m, p, t) {
  const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  let yc = 0, dyc = 0;
  if (m > 0) {
    if (x < p) {
      yc = (m / (p * p)) * (2 * p * x - x * x);
      dyc = ((2 * m) / (p * p)) * (p - x);
    } else {
      yc = (m / ((1 - p) ** 2)) * (1 - 2 * p + 2 * p * x - x * x);
      dyc = ((2 * m) / ((1 - p) ** 2)) * (p - x);
    }
  }
  const th = Math.atan(dyc);
  return {
    upper: [x - yt * Math.sin(th), yc + yt * Math.cos(th)],
    lower: [x + yt * Math.sin(th), yc - yt * Math.cos(th)],
  };
}

/**
 * Closed airfoil ring in chord coordinates [x (0 = LE .. 1 = TE), y], covering chord range [x0, x1].
 * Order: upper surface x1 -> x0, then lower surface x0 -> x1.
 */
export function airfoilRing(x0, x1, n, m, p, t) {
  const xs = [];
  for (let i = 0; i <= n; i++) {
    // Cosine spacing clusters points at the leading edge.
    const c = (1 - Math.cos((i / n) * Math.PI)) / 2;
    xs.push(x0 + (x1 - x0) * c);
  }
  const ring = [];
  for (let i = n; i >= 0; i--) ring.push(naca(xs[i], m, p, t).upper);
  const start = x0 <= 1e-6 ? 1 : 0; // the LE point is shared when the ring includes x = 0
  for (let i = start; i <= n; i++) ring.push(naca(xs[i], m, p, t).lower);
  if (x1 >= 1 - 1e-6) ring.pop(); // closed TE: upper and lower meet
  return ring;
}

/** Streamlined teardrop (blunt nose, tapered tail) centred at c: length along f, width along l, height along u. */
export function teardrop(mb, c, length, width, height, rings = 18, segs = 24) {
  const front = 0.38 * length, back = 0.62 * length;
  const profile = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings; // 0 = tail tip, 1 = nose tip
    const a = -back + t * length;
    const r = a >= 0 ? Math.sqrt(Math.max(0, 1 - (a / front) ** 2)) : Math.max(0, 1 - (-a / back) ** 2) ** 0.75;
    profile.push([a, r]);
  }
  const tmp = new MeshBuilder();
  revolve(tmp, [0, 0, 0], [1, 0, 0], [0, 0, 1], profile, segs);
  const base = mb.pos.length;
  const g = mb.newGroup() * 1000;
  tmp.pos.forEach((p, i) => mb.v(add(c, [p[0], (p[1] * width) / 2, (p[2] * height) / 2]), tmp.uv[i], tmp.group[i] + g));
  for (let t = 0; t < tmp.idx.length; t += 3) {
    const [a, b, d] = [tmp.idx[t] + base, tmp.idx[t + 1] + base, tmp.idx[t + 2] + base];
    mb.tri(a, b, d, sub(centroid([mb.pos[a], mb.pos[b], mb.pos[d]]), c));
  }
  return mb;
}
