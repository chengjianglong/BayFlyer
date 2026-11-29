// Clips Natural Earth 10m land polygons (public domain) to the Bay Area for the minimap.
// Usage: node scripts/build-shoreline.mjs path/to/ne_10m_land.geojson
// Source: https://github.com/nvkelso/natural-earth-vector (geojson/ne_10m_land.geojson)
import { readFileSync, writeFileSync } from "node:fs";

const BOX = { west: -123.3, south: 36.9, east: -121.4, north: 38.75 };
const input = process.argv[2];
if (!input) throw new Error("usage: node scripts/build-shoreline.mjs ne_10m_land.geojson");
const geo = JSON.parse(readFileSync(input, "utf8"));

/** Sutherland-Hodgman clip of a ring against one box edge. */
function clipEdge(ring, inside, intersect) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const ia = inside(a), ib = inside(b);
    if (ia && ib) out.push(b);
    else if (ia && !ib) out.push(intersect(a, b));
    else if (!ia && ib) out.push(intersect(a, b), b);
  }
  return out;
}
const lerpAt = (a, b, axis, v) => {
  const t = (v - a[axis]) / (b[axis] - a[axis]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};
function clip(ring) {
  let r = ring;
  r = clipEdge(r, (p) => p[0] >= BOX.west, (a, b) => lerpAt(a, b, 0, BOX.west));
  r = clipEdge(r, (p) => p[0] <= BOX.east, (a, b) => lerpAt(a, b, 0, BOX.east));
  r = clipEdge(r, (p) => p[1] >= BOX.south, (a, b) => lerpAt(a, b, 1, BOX.south));
  r = clipEdge(r, (p) => p[1] <= BOX.north, (a, b) => lerpAt(a, b, 1, BOX.north));
  return r;
}

/** Douglas-Peucker simplification (degrees). */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    let best = -1, bestD = tol;
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const len = Math.hypot(bx - ax, by - ay) || 1e-12;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / len;
      if (d > bestD) [best, bestD] = [k, d];
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([i, best], [best, j]);
    }
  }
  return pts.filter((_, k) => keep[k]);
}

const rings = [];
for (const f of geo.features) {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const poly of polys) {
    const outer = poly[0];
    // Quick reject by bounding box.
    if (!outer.some(([x, y]) => x > BOX.west - 1 && x < BOX.east + 1 && y > BOX.south - 1 && y < BOX.north + 1)) continue;
    const c = clip(outer.slice(0, -1));
    if (c.length < 3) continue;
    rings.push(simplify(c, 0.0015).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]));
  }
}
const out = { source: "Natural Earth 10m land (public domain)", bounds: BOX, rings };
writeFileSync("src/data/bayLand.json", JSON.stringify(out));
console.log(`rings: ${rings.length}, points: ${rings.reduce((n, r) => n + r.length, 0)}`);
