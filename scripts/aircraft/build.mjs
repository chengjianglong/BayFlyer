// Generates public/models/bayflyer-trainer.glb (an original aircraft design) and its animation spec.
// Run: node scripts/aircraft/build.mjs
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength, KHRMaterialsUnlit } from "@gltf-transform/extensions";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PROP_HUB, buildAircraft } from "./design.mjs";
import { aoStats, bakeAO } from "./ao.mjs";
import { fuselageTextures, panelTexture, propDiscTexture } from "./textures.mjs";


const OUT_DIR = "public/models";
const GLB = `${OUT_DIR}/bayflyer-trainer.glb`;
const SPEC = "src/flight/aircraftSpec.json";

// Design frame [f, l, u] -> glTF [x = left, y = up, z = forward] (a cyclic permutation: handedness kept).
const toGltf = ([f, l, u]) => [l, u, f];

const doc = new Document();
const buffer = doc.createBuffer();
const clearcoat = doc.createExtension(KHRMaterialsClearcoat);
const emissiveExt = doc.createExtension(KHRMaterialsEmissiveStrength);
const unlitExt = doc.createExtension(KHRMaterialsUnlit);

const linear = (hex) => {
  const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((x) => x / 255);
  return c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
};

function paint(name, rgb, rough = 0.3, coat = 0.6) {
  const m = doc.createMaterial(name).setBaseColorFactor([...rgb, 1]).setMetallicFactor(0).setRoughnessFactor(rough);
  if (coat > 0) m.setExtension("KHR_materials_clearcoat", clearcoat.createClearcoat().setClearcoatFactor(coat).setClearcoatRoughnessFactor(0.06));
  return m;
}
const metal = (name, rgb, rough) => doc.createMaterial(name).setBaseColorFactor([...rgb, 1]).setMetallicFactor(1).setRoughnessFactor(rough);
function light(name, rgb, strength) {
  return doc
    .createMaterial(name)
    .setBaseColorFactor([...rgb, 1])
    .setEmissiveFactor(rgb)
    .setRoughnessFactor(0.2)
    .setExtension("KHR_materials_emissive_strength", emissiveExt.createEmissiveStrength().setEmissiveStrength(strength));
}

// Materials.
const tex = fuselageTextures();
const fuselageMat = doc
  .createMaterial("FuselagePaint")
  .setBaseColorTexture(doc.createTexture("FuselageColor").setImage(tex.color).setMimeType("image/png"))
  .setMetallicRoughnessTexture(doc.createTexture("FuselageMR").setImage(tex.metallicRoughness).setMimeType("image/png"))
  .setMetallicFactor(1)
  .setRoughnessFactor(1)
  .setAlphaMode("MASK")
  .setAlphaCutoff(0.5)
  .setExtension("KHR_materials_clearcoat", clearcoat.createClearcoat().setClearcoatFactor(0.5).setClearcoatRoughnessFactor(0.05));
const glassMat = doc
  .createMaterial("CabinGlass")
  .setBaseColorTexture(doc.createTexture("GlassMask").setImage(tex.glass).setMimeType("image/png"))
  .setMetallicFactor(0)
  .setRoughnessFactor(0.03)
  .setAlphaMode("BLEND")
  .setDoubleSided(true);
const liningMat = doc
  .createMaterial("CabinLining")
  .setBaseColorTexture(doc.createTexture("LiningTex").setImage(tex.lining).setMimeType("image/png"))
  .setMetallicFactor(0)
  .setRoughnessFactor(0.9)
  .setAlphaMode("MASK")
  .setAlphaCutoff(0.5);
const panelMat = doc
  .createMaterial("InstrumentPanel")
  .setBaseColorTexture(doc.createTexture("PanelTex").setImage(panelTexture()).setMimeType("image/png"))
  .setMetallicFactor(0)
  .setRoughnessFactor(0.6)
  .setEmissiveTexture(doc.createTexture("PanelGlow").setImage(panelTexture()).setMimeType("image/png"))
  .setEmissiveFactor([0.25, 0.25, 0.25]);
const M = {
  white: paint("PaintWhite", linear(0xe6e6e1)),
  blue: paint("PaintBlue", linear(0x0f2766)),
  red: paint("PaintRed", linear(0xa3150f), 0.25),
  cowlFace: paint("CowlInlet", linear(0x111214), 0.7, 0),
  propBlack: paint("PropBlack", linear(0x141414), 0.55, 0),
  propTip: paint("PropTip", linear(0xe0a516), 0.45, 0),
  rubber: paint("Tire", linear(0x111111), 0.9, 0),
  hub: metal("WheelHub", linear(0xb8bcc0), 0.3),
  chrome: metal("Chrome", linear(0xdadde0), 0.12),
  exhaust: metal("Exhaust", linear(0x5a524a), 0.55),
  antenna: paint("Antenna", linear(0x1a1a1a), 0.6, 0),
  seat: paint("SeatLeather", linear(0x3b3430), 0.75, 0),
  trim: paint("CabinTrim", linear(0x1c1c1e), 0.7, 0),
  jacket: paint("PilotJacket", linear(0x26324a), 0.85, 0),
  skin: paint("PilotSkin", linear(0xc08a6a), 0.6, 0),
  headset: paint("Headset", linear(0x2a2b2e), 0.5, 0),
  navRed: light("NavRed", [1, 0.05, 0.03], 6),
  navGreen: light("NavGreen", [0.05, 1, 0.25], 6),
  navWhite: light("NavWhite", [1, 1, 0.95], 6),
  strobe: light("Strobe", [1, 1, 1], 30),
  beacon: light("Beacon", [1, 0.08, 0.04], 20),
};
const discMat = doc
  .createMaterial("PropDisc")
  .setBaseColorTexture(doc.createTexture("PropDiscTex").setImage(propDiscTexture()).setMimeType("image/png"))
  .setAlphaMode("BLEND")
  .setDoubleSided(true)
  .setExtension("KHR_materials_unlit", unlitExt.createUnlit());

/** Converts a MeshBuilder into a glTF primitive with the given material. */
function primitive(mb, material) {
  const normals = mb.normals();
  const pos = new Float32Array(mb.pos.flatMap(toGltf));
  const nrm = new Float32Array(normals.flatMap(toGltf));
  const uv = new Float32Array(mb.uv.flat());
  const idx = mb.pos.length > 65535 ? new Uint32Array(mb.idx) : new Uint16Array(mb.idx);
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute("POSITION", acc("VEC3", pos))
    .setAttribute("NORMAL", acc("VEC3", nrm))
    .setAttribute("TEXCOORD_0", acc("VEC2", uv))
    .setIndices(acc("SCALAR", idx))
    .setMaterial(material);
  // Baked ambient occlusion as vertex colour (multiplies the base colour).
  if (mb.ao) prim.setAttribute("COLOR_0", acc("VEC3", new Float32Array(Array.from(mb.ao).flatMap((x) => [x, x, x]))));
  return prim;
}

function meshNode(name, parts, translation) {
  const mesh = doc.createMesh(name);
  for (const [mb, mat] of parts) if (mb.idx.length) mesh.addPrimitive(primitive(mb, mat));
  const node = doc.createNode(name).setMesh(mesh);
  if (translation) node.setTranslation(toGltf(translation));
  return node;
}

const a = buildAircraft();

// Bake ambient occlusion across every opaque part, each at its assembled position.
{
  const at = (mb, offset = [0, 0, 0]) => ({ mb, offset });
  const parts = [
    at(a.fuselage.skin), at(a.fuselage.cowlFace), at(a.fuselage.lining),
    at(a.interior.seats), at(a.interior.panel), at(a.interior.dark),
    at(a.interior.pilot.jacket), at(a.interior.pilot.skin), at(a.interior.pilot.headset),
    at(a.wing.main), at(a.wing.tips), at(a.struts),
    at(a.tail.fixed), at(a.tail.fin), at(a.tail.dorsal),
    at(a.gear.tires), at(a.gear.hubs), at(a.gear.pants), at(a.gear.legs), at(a.gear.chrome),
    at(a.details.metal), at(a.details.black),
    at(a.wing.ailerons.AileronL.mesh, a.wing.ailerons.AileronL.pivot),
    at(a.wing.ailerons.AileronR.mesh, a.wing.ailerons.AileronR.pivot),
    at(a.tail.elevator.mesh, a.tail.elevator.pivot),
    at(a.tail.rudder.mesh, a.tail.rudder.pivot),
    at(a.prop.spinner, PROP_HUB), at(a.prop.blades, PROP_HUB), at(a.prop.tips, PROP_HUB),
  ];
  const t0 = Date.now();
  const stats = bakeAO(parts);
  console.log(`Baked AO: ${stats.vertices.toLocaleString()} vertices, ${stats.rays.toLocaleString()} rays in ${((Date.now() - t0) / 1000).toFixed(1)} s; ${aoStats(parts)}`);
}
const root = doc.createNode("Aircraft");
const scene = doc.createScene("Scene").addChild(root);

root.addChild(
  meshNode("Airframe", [
    [a.fuselage.skin, fuselageMat],
    [a.fuselage.lining, liningMat],
    [a.interior.seats, M.seat],
    [a.interior.panel, panelMat],
    [a.interior.dark, M.trim],
    [a.fuselage.cowlFace, M.cowlFace],
    [a.wing.main, M.white],
    [a.wing.tips, M.blue],
    [a.struts, M.white],
    [a.tail.fixed, M.white],
    [a.tail.fin, M.white],
    [a.tail.dorsal, M.white],
    [a.gear.tires, M.rubber],
    [a.gear.hubs, M.hub],
    [a.gear.pants, M.white],
    [a.gear.legs, M.white],
    [a.gear.chrome, M.chrome],
    [a.details.metal, M.exhaust],
    [a.details.black, M.antenna],
    [a.lightMesh(a.lightPos.navLeft), M.navRed],
    [a.lightMesh(a.lightPos.navRight), M.navGreen],
    [a.lightMesh(a.lightPos.navTail, 0.025), M.navWhite],
  ]),
);

const surfaces = {};
for (const [name, part, mat] of [
  ["AileronL", a.wing.ailerons.AileronL, M.white],
  ["AileronR", a.wing.ailerons.AileronR, M.white],
  ["Elevator", a.tail.elevator, M.white],
  ["Rudder", a.tail.rudder, M.blue],
]) {
  root.addChild(meshNode(name, [[part.mesh, mat]], part.pivot));
  surfaces[name] = { axis: toGltf(part.axis) };
}

root.addChild(
  meshNode("Pilot", [
    [a.interior.pilot.jacket, M.jacket],
    [a.interior.pilot.skin, M.skin],
    [a.interior.pilot.headset, M.headset],
  ]),
);
// Glass last so it sorts after the cabin contents.
root.addChild(meshNode("Glass", [[a.fuselage.glass, glassMat]]));

// Propeller assembly: spins about its local z (forward).
const prop = doc.createNode("Propeller").setTranslation(toGltf(PROP_HUB));
prop.addChild(meshNode("Spinner", [[a.prop.spinner, M.red]]));
prop.addChild(meshNode("PropBlades", [[a.prop.blades, M.propBlack], [a.prop.tips, M.propTip]]));
prop.addChild(meshNode("PropDisc", [[a.prop.disc, discMat]]));
root.addChild(prop);

// Flashing lights as separate nodes so the game can toggle them.
root.addChild(meshNode("StrobeL", [[a.lightMesh([0, 0, 0], 0.03), M.strobe]], [a.lightPos.navLeft[0] - 0.12, a.lightPos.navLeft[1], a.lightPos.navLeft[2]]));
root.addChild(meshNode("StrobeR", [[a.lightMesh([0, 0, 0], 0.03), M.strobe]], [a.lightPos.navRight[0] - 0.12, a.lightPos.navRight[1], a.lightPos.navRight[2]]));
root.addChild(meshNode("Beacon", [[a.lightMesh([0, 0, 0], 0.04), M.beacon]], a.lightPos.beacon));

mkdirSync(OUT_DIR, { recursive: true });
await new NodeIO().registerExtensions([KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength, KHRMaterialsUnlit]).write(GLB, doc);

// Spec for the game, in the model's body frame [x forward, y left, z up] as Cesium sees it,
// and the glTF-local hinge axes for node animation.
const body = ([f, l, u]) => [f, l, u];
const spec = {
  model: "models/bayflyer-trainer.glb",
  lengthM: 8.0,
  pilotEye: [0.16, 0.29, 0.68],
  wingspanM: 11.0,
  gearBottomM: -1.33,
  surfaces,
  propAxis: [0, 0, 1],
  lights: {
    navLeft: body(a.lightPos.navLeft),
    navRight: body(a.lightPos.navRight),
    navTail: body(a.lightPos.navTail),
    beacon: body(a.lightPos.beacon),
  },
};
// Only rewrite the spec when it changes, so the dev server doesn't reload the game for nothing.
const specText = JSON.stringify(spec, null, 2) + "\n";
if (!existsSync(SPEC) || readFileSync(SPEC, "utf8") !== specText) writeFileSync(SPEC, specText);

const tris = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
console.log(`Wrote ${GLB} (${Math.round(tris).toLocaleString()} triangles) and ${SPEC}`);
