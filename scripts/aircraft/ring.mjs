// Generates public/models/ring.glb: a unit-radius torus (course gate). Its axis is glTF +Z (forward),
// so in Cesium the ring faces the direction of flight. Colour comes from Model.color at runtime.
// Run: node scripts/aircraft/ring.mjs
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRMaterialsEmissiveStrength } from "@gltf-transform/extensions";

const R = 1, r = 0.07, SEG = 96, TUBE = 18;
const pos = [], nrm = [], idx = [];
for (let i = 0; i <= SEG; i++) {
  const a = (i / SEG) * Math.PI * 2;
  const ca = Math.cos(a), sa = Math.sin(a);
  for (let j = 0; j <= TUBE; j++) {
    const b = (j / TUBE) * Math.PI * 2;
    const cb = Math.cos(b), sb = Math.sin(b);
    // Ring in the glTF X-Y plane (left/up), axis along Z (forward).
    pos.push((R + r * cb) * ca, (R + r * cb) * sa, r * sb);
    nrm.push(cb * ca, cb * sa, sb);
  }
}
for (let i = 0; i < SEG; i++) {
  for (let j = 0; j < TUBE; j++) {
    const a = i * (TUBE + 1) + j, b = a + TUBE + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
}
const doc = new Document();
const buf = doc.createBuffer();
const ext = doc.createExtension(KHRMaterialsEmissiveStrength);
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
const mat = doc
  .createMaterial("RingGlow")
  .setBaseColorFactor([1, 1, 1, 1])
  .setEmissiveFactor([1, 1, 1])
  .setRoughnessFactor(0.4)
  .setExtension("KHR_materials_emissive_strength", ext.createEmissiveStrength().setEmissiveStrength(1.6));
const prim = doc
  .createPrimitive()
  .setAttribute("POSITION", acc("VEC3", new Float32Array(pos)))
  .setAttribute("NORMAL", acc("VEC3", new Float32Array(nrm)))
  .setIndices(acc("SCALAR", new Uint16Array(idx)))
  .setMaterial(mat);
doc.createScene().addChild(doc.createNode("Ring").setMesh(doc.createMesh("Ring").addPrimitive(prim)));
await new NodeIO().registerExtensions([KHRMaterialsEmissiveStrength]).write("public/models/ring.glb", doc);
console.log("Wrote public/models/ring.glb");
