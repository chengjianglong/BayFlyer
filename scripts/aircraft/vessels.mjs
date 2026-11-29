// Generates the Bay's traffic models: public/models/{ferry,container-ship,sailboat,airliner}.glb.
// Design frame as for the trainer: [f, l, u] = forward, left, up (metres); written as glTF
// [x = left, y = up, z = forward]. Ships include a translucent wake behind the stern.
// Run: node scripts/aircraft/vessels.mjs
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRMaterialsUnlit } from "@gltf-transform/extensions";
import { MeshBuilder, airfoilRing, ellipsoid, loft, revolve, teardrop } from "./mesh.mjs";

const toGltf = ([f, l, u]) => [l, u, f];

/** Axis-aligned box from min to max corners (design frame), flat-shaded. */
function box(mb, min, max) {
  const [f0, l0, u0] = min, [f1, l1, u1] = max;
  const c = [(f0 + f1) / 2, (l0 + l1) / 2, (u0 + u1) / 2];
  const faces = [
    [[f1, l0, u0], [f1, l1, u0], [f1, l1, u1], [f1, l0, u1]],
    [[f0, l1, u0], [f0, l0, u0], [f0, l0, u1], [f0, l1, u1]],
    [[f0, l1, u0], [f1, l1, u0], [f1, l1, u1], [f0, l1, u1]],
    [[f1, l0, u0], [f0, l0, u0], [f0, l0, u1], [f1, l0, u1]],
    [[f0, l0, u1], [f1, l0, u1], [f1, l1, u1], [f0, l1, u1]],
    [[f0, l0, u0], [f0, l1, u0], [f1, l1, u0], [f1, l0, u0]],
  ];
  for (const q of faces) {
    const g = mb.newGroup();
    const ids = q.map((p) => mb.v(p, [0, 0], g));
    const out = [q[0][0] + q[2][0] - 2 * c[0], q[0][1] + q[2][1] - 2 * c[1], q[0][2] + q[2][2] - 2 * c[2]];
    mb.tri(ids[0], ids[1], ids[2], out);
    mb.tri(ids[0], ids[2], ids[3], out);
  }
  return mb;
}

/** A ship hull: lofted sections with a pointed bow and a flat transom. */
function hull(mb, length, beam, depth, freeboard) {
  const rings = [];
  const N = 16;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12; // 0 = stern, 1 = bow
    const f = -length / 2 + t * length;
    const w = (beam / 2) * (t < 0.7 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.7) / 0.3) ** 2)) * 0.98 + 0.02);
    const ring = [];
    for (let j = 0; j < N; j++) {
      const a = (j / N) * Math.PI * 2;
      const l = Math.cos(a) * w;
      // Flat-topped deck, rounded bilge.
      const u = Math.sin(a) > 0 ? freeboard : -depth * Math.pow(Math.abs(Math.sin(a)), 0.6);
      ring.push([f, l, u]);
    }
    rings.push(ring);
  }
  return loft(mb, rings, { capStart: true, capEnd: true });
}

/** Wake: a fading V of white water behind the stern (vertex alpha). */
function wake(sternF, beam, length) {
  const mb = new MeshBuilder();
  const g = mb.newGroup();
  const alpha = [];
  const rows = 12;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const f = sternF - t * length;
    const half = beam * 0.5 + t * length * 0.35;
    const a = (1 - t) ** 1.8 * 0.5;
    for (const s of [-1, -0.35, 0.35, 1]) {
      mb.v([f, s * half, 0.25], [0, 0], g);
      alpha.push(Math.abs(s) > 0.5 ? a : a * 0.45);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < 3; k++) {
      const a = i * 4 + k, b = a + 1, c = a + 4, d = a + 5;
      mb.tri(a, c, d, [0, 0, 1]);
      mb.tri(a, d, b, [0, 0, 1]);
    }
  }
  mb.alpha = alpha;
  return mb;
}

const io = new NodeIO().registerExtensions([KHRMaterialsUnlit]);

async function writeModel(file, parts) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const unlit = doc.createExtension(KHRMaterialsUnlit);
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const mesh = doc.createMesh(file);
  const mats = new Map();
  for (const [mb, color, opts = {}] of parts) {
    if (!mb.idx.length) continue;
    const key = color.join(",") + JSON.stringify(opts);
    if (!mats.has(key)) {
      const m = doc.createMaterial(key).setBaseColorFactor([...color, 1]).setRoughnessFactor(opts.rough ?? 0.6).setMetallicFactor(opts.metal ?? 0);
      if (opts.wake) m.setAlphaMode("BLEND").setDoubleSided(true).setExtension("KHR_materials_unlit", unlit.createUnlit());
      if (opts.glass) m.setRoughnessFactor(0.1);
      mats.set(key, m);
    }
    const prim = doc
      .createPrimitive()
      .setAttribute("POSITION", acc("VEC3", new Float32Array(mb.pos.flatMap(toGltf))))
      .setAttribute("NORMAL", acc("VEC3", new Float32Array(mb.normals().flatMap(toGltf))))
      .setIndices(acc("SCALAR", mb.pos.length > 65535 ? new Uint32Array(mb.idx) : new Uint16Array(mb.idx)))
      .setMaterial(mats.get(key));
    if (mb.alpha) prim.setAttribute("COLOR_0", acc("VEC4", new Float32Array(mb.alpha.flatMap((a) => [1, 1, 1, a]))));
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode(file).setMesh(mesh));
  await io.write(`${process.env.OUT ?? "public/models"}/${file}.glb`, doc);
}

const lin = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((x) => (x / 255) ** 2.2);

// --- Commuter ferry (~40 m catamaran).
{
  const hulls = new MeshBuilder();
  for (const s of [-1, 1]) {
    const h = new MeshBuilder();
    hull(h, 40, 3.2, 1.6, 1.4);
    h.translate([0, s * 4.2, 0]);
    for (let i = 0; i < h.pos.length; i++) hulls.v(h.pos[i], [0, 0], h.group[i] + 1000 * (s + 2));
    const base = hulls.pos.length - h.pos.length;
    for (let t = 0; t < h.idx.length; t += 3) hulls.idx.push(h.idx[t] + base, h.idx[t + 1] + base, h.idx[t + 2] + base);
  }
  const deck = box(new MeshBuilder(), [-19, -6, 1.4], [17, 6, 2.2]);
  const cabin = box(new MeshBuilder(), [-14, -5.6, 2.2], [11, 5.6, 5.0]);
  const upper = box(new MeshBuilder(), [-8, -4.8, 5.0], [7, 4.8, 7.4]);
  const glass = new MeshBuilder();
  box(glass, [-13.5, -5.7, 3.0], [10.5, 5.7, 4.4]);
  box(glass, [-7.5, -4.9, 5.7], [6.5, 4.9, 6.9]);
  const stripe = box(new MeshBuilder(), [-19.1, -6.05, 1.5], [17.1, 6.05, 1.9]);
  await writeModel("ferry", [
    [hulls, lin(0xf2f2ee)], [deck, lin(0xe8e8e3)], [cabin, lin(0xf5f5f2)], [upper, lin(0xf5f5f2)],
    [glass, lin(0x1c2b3a), { glass: true }], [stripe, lin(0x1d5fa8)],
    [wake(-20, 12, 90), [1, 1, 1], { wake: true }],
  ]);
}

// --- Container ship (~200 m).
{
  const L = 200, B = 30;
  const h = hull(new MeshBuilder(), L, B, 11, 9);
  const boot = hull(new MeshBuilder(), L * 0.995, B * 1.01, 1.2, 0.2); // red boot-topping band at the waterline
  const containers = new MeshBuilder();
  const colors = [0xb03a2e, 0x1f5f9e, 0x2e8b57, 0xd4a017, 0x6c3483, 0xe67e22, 0x7f8c8d];
  const byColor = colors.map(() => new MeshBuilder());
  let k = 0;
  for (let f = -70; f < 80; f += 13.5) {
    for (let l = -12; l <= 12; l += 2.6) {
      const stack = 3 + ((k * 7) % 4);
      for (let s = 0; s < stack; s++) {
        box(byColor[(k + s * 3) % colors.length], [f, l - 1.2, 9 + s * 2.6], [f + 12.2, l + 1.2, 9 + (s + 1) * 2.6 - 0.1]);
      }
      k++;
    }
  }
  const bridge = box(new MeshBuilder(), [-96, -14, 9], [-82, 14, 34]);
  const bridgeGlass = box(new MeshBuilder(), [-82.2, -13, 29], [-81.8, 13, 32]);
  const funnel = box(new MeshBuilder(), [-99, -3, 30], [-92, 3, 40]);
  await writeModel("container-ship", [
    [h, lin(0x26313b)], [boot, lin(0x8e2b22)], ...byColor.map((mb, i) => [mb, lin(colors[i])]),
    [bridge, lin(0xf1f1ec)], [bridgeGlass, lin(0x1a2430), { glass: true }], [funnel, lin(0x2b2f36)],
    [containers, [1, 1, 1]],
    [wake(-L / 2, B * 0.9, 260), [1, 1, 1], { wake: true }],
  ]);
}

// --- Sailboat (~12 m).
{
  const h = hull(new MeshBuilder(), 12, 3.8, 1.2, 0.9);
  const keel = box(new MeshBuilder(), [-1.2, -0.12, -2.4], [1.2, 0.12, -0.8]);
  const mast = revolve(new MeshBuilder(), [1.0, 0, 0.9], [0, 0, 1], [1, 0, 0], [[0, 0.09], [15, 0.06]], 8, { capEnd: true });
  const sails = new MeshBuilder();
  const g = sails.newGroup();
  const tri = (a, b, c) => {
    const ia = sails.v(a, [0, 0], g), ib = sails.v(b, [0, 0], g), ic = sails.v(c, [0, 0], g);
    sails.idx.push(ia, ib, ic, ia, ic, ib); // both sides
  };
  tri([0.9, 0.05, 1.6], [0.9, 0.05, 15.6], [-4.0, 0.5, 1.7]); // mainsail
  tri([1.2, 0.05, 1.4], [1.2, 0.05, 13.5], [5.6, 0.3, 1.2]); // jib
  await writeModel("sailboat", [
    [h, lin(0xf4f4f0)], [keel, lin(0x2b2f36)], [mast, lin(0xc8ccd0), { metal: 1, rough: 0.3 }],
    [sails, lin(0xf8f8f4)], [wake(-6, 3, 30), [1, 1, 1], { wake: true }],
  ]);
}

// --- Airliner (~38 m twin-jet), for live traffic.
{
  const fus = new MeshBuilder();
  const profile = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const r = t < 0.1 ? 1.95 * Math.sqrt(t / 0.1) : t > 0.82 ? 1.95 * Math.sqrt(Math.max(0.02, 1 - (t - 0.82) / 0.18)) : 1.95;
    profile.push([-19 + t * 38, r]);
  }
  revolve(fus, [0, 0, 0], [1, 0, 0], [0, 0, 1], profile, 24);
  const wing = new MeshBuilder();
  const ring = airfoilRing(0, 1, 10, 0.02, 0.4, 0.12);
  const ws = (l) => {
    const t = Math.abs(l) / 17.5;
    const c = 7 * (1 - t) + 1.6 * t;
    const le = 2.5 - Math.abs(l) * 0.55;
    return ring.map(([x, y]) => [le - x * c, l, -0.8 + y * c + Math.abs(l) * 0.09]);
  };
  loft(wing, [-17.5, -9, -2, 2, 9, 17.5].map(ws), { capStart: true, capEnd: true });
  const tailRing = airfoilRing(0, 1, 8, 0, 0.3, 0.1);
  const hs = (l) => {
    const t = Math.abs(l) / 6.5;
    const c = 4 * (1 - t) + 1.4 * t;
    return tailRing.map(([x, y]) => [-14.5 - Math.abs(l) * 0.6 - x * c, l, 1.0 + y * c]);
  };
  loft(wing, [-6.5, 0, 6.5].map(hs), { capStart: true, capEnd: true });
  const fin = new MeshBuilder();
  const vs = (u) => {
    const t = (u - 1.6) / 6.5;
    const c = 6 * (1 - t) + 2.2 * t;
    return tailRing.map(([x, y]) => [-13 - t * 5 - x * c, y * c * 0.9, u]);
  };
  loft(fin, [1.6, 8.1].map(vs), { capStart: true, capEnd: true });
  const engines = new MeshBuilder();
  for (const s of [-1, 1]) teardrop(engines, [3.2, s * 6.2, -2.0], 5.2, 2.2, 2.2);
  const windows = box(new MeshBuilder(), [15.8, -1.4, 0.7], [17.2, 1.4, 1.25]);
  await writeModel("airliner", [
    [fus, lin(0xf3f4f5), { rough: 0.35 }], [wing, lin(0xd9dde1), { rough: 0.4 }], [fin, lin(0x1d4f91)],
    [engines, lin(0xc9ced3), { metal: 0.6, rough: 0.3 }], [windows, lin(0x111820), { glass: true }],
  ]);
}
console.log("Wrote ferry, container-ship, sailboat and airliner models.");
void ellipsoid;
