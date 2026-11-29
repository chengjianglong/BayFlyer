// Baked ambient occlusion: casts hemisphere rays from every vertex against the whole airframe
// (BVH-accelerated) and stores the unoccluded fraction per vertex.
import { add, cross, dot, mul, norm } from "./mesh.mjs";

/** Bounding volume hierarchy over triangles (flat arrays, median split, 4 triangles per leaf). */
class BVH {
  constructor(tris) {
    this.tris = tris; // Float64Array, 9 per triangle
    const n = tris.length / 9;
    this.order = new Int32Array(n).map((_, i) => i);
    this.cent = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) this.cent[i * 3 + k] = (tris[i * 9 + k] + tris[i * 9 + 3 + k] + tris[i * 9 + 6 + k]) / 3;
    }
    this.nodes = []; // {min, max, left, right, start, count}
    this.build(0, n);
  }
  build(start, end) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = start; i < end; i++) {
      const t = this.order[i] * 9;
      for (let v = 0; v < 3; v++)
        for (let k = 0; k < 3; k++) {
          const x = this.tris[t + v * 3 + k];
          if (x < min[k]) min[k] = x;
          if (x > max[k]) max[k] = x;
        }
    }
    const node = { min, max, left: -1, right: -1, start, count: end - start };
    const id = this.nodes.push(node) - 1;
    if (end - start <= 4) return id;
    const ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    const axis = ext[0] > ext[1] ? (ext[0] > ext[2] ? 0 : 2) : ext[1] > ext[2] ? 1 : 2;
    const slice = Array.from(this.order.subarray(start, end));
    slice.sort((a, b) => this.cent[a * 3 + axis] - this.cent[b * 3 + axis]);
    this.order.set(slice, start);
    const mid = (start + end) >> 1;
    node.count = 0;
    node.left = this.build(start, mid);
    node.right = this.build(mid, end);
    return id;
  }
  /** True if the ray (origin o, unit dir d) hits any triangle closer than maxT. */
  occluded(o, d, maxT) {
    const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
    const stack = [0];
    const T = this.tris;
    while (stack.length) {
      const node = this.nodes[stack.pop()];
      // Slab test.
      let t0 = 0, t1 = maxT;
      for (let k = 0; k < 3; k++) {
        let a = (node.min[k] - o[k]) * inv[k], b = (node.max[k] - o[k]) * inv[k];
        if (a > b) [a, b] = [b, a];
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        if (t0 > t1) break;
      }
      if (t0 > t1) continue;
      if (node.count) {
        for (let i = node.start; i < node.start + node.count; i++) {
          const t = this.order[i] * 9;
          // Moller-Trumbore.
          const e1x = T[t + 3] - T[t], e1y = T[t + 4] - T[t + 1], e1z = T[t + 5] - T[t + 2];
          const e2x = T[t + 6] - T[t], e2y = T[t + 7] - T[t + 1], e2z = T[t + 8] - T[t + 2];
          const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-12) continue;
          const id = 1 / det;
          const sx = o[0] - T[t], sy = o[1] - T[t + 1], sz = o[2] - T[t + 2];
          const u = (sx * px + sy * py + sz * pz) * id;
          if (u < 0 || u > 1) continue;
          const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
          const v = (d[0] * qx + d[1] * qy + d[2] * qz) * id;
          if (v < 0 || u + v > 1) continue;
          const dist = (e2x * qx + e2y * qy + e2z * qz) * id;
          if (dist > 1e-4 && dist < maxT) return true;
        }
      } else {
        stack.push(node.left, node.right);
      }
    }
    return false;
  }
}

/** Cosine-weighted hemisphere directions around +z (Fibonacci spiral, deterministic). */
function hemisphere(n) {
  const dirs = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n);
    const phi = i * golden;
    dirs.push([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - r * r))]);
  }
  return dirs;
}

/**
 * parts: [{ mb, offset }] in the design frame (offset = node translation for hinged/prop parts).
 * Writes mb.ao (per-vertex, 0..1) on every part. All parts occlude each other.
 */
export function bakeAO(parts, { rays = 96, maxDist = 2.2, minAO = 0.2, power = 1.25 } = {}) {
  const triList = [];
  for (const { mb, offset } of parts) {
    for (let t = 0; t < mb.idx.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const p = add(mb.pos[mb.idx[t + k]], offset);
        triList.push(p[0], p[1], p[2]);
      }
    }
  }
  const bvh = new BVH(new Float64Array(triList));
  const dirs = hemisphere(rays);
  let total = 0;
  for (const { mb, offset } of parts) {
    const normals = mb.normals();
    mb.ao = new Float32Array(mb.pos.length);
    for (let i = 0; i < mb.pos.length; i++) {
      const n = normals[i];
      // Tangent frame around the normal.
      const a = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const tx = norm(cross(a, n));
      const ty = cross(n, tx);
      const o = add(add(mb.pos[i], offset), mul(n, 0.004));
      let open = 0;
      for (const [x, y, z] of dirs) {
        const d = norm(add(add(mul(tx, x), mul(ty, y)), mul(n, z)));
        if (!bvh.occluded(o, d, maxDist)) open++;
      }
      const ao = Math.pow(open / rays, power);
      mb.ao[i] = minAO + (1 - minAO) * ao;
      total++;
    }
  }
  return { vertices: total, triangles: triList.length / 9, rays: total * rays };
}
void dot;

/** Summary of baked values, for tuning. */
export function aoStats(parts) {
  const all = parts.flatMap(({ mb }) => Array.from(mb.ao ?? []));
  all.sort((a, b) => a - b);
  const q = (f) => all[Math.floor(f * (all.length - 1))].toFixed(2);
  return `AO min ${q(0)} p10 ${q(0.1)} median ${q(0.5)} p90 ${q(0.9)}`;
}
