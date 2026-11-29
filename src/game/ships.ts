import * as Cesium from "cesium";
import { mslToEllipsoid } from "../geo";

type ShipKind = "ferry" | "container-ship" | "sailboat";

interface Route {
  kind: ShipKind;
  /** Waypoints [lon, lat]. */
  path: [number, number][];
  /** m/s */
  speed: number;
  /** "pingpong" runs back and forth (ferries); "loop" goes round (sailboats, ships). */
  mode: "pingpong" | "loop";
  /** How many vessels share the route, spread out along it. */
  count: number;
}

const FERRY_BUILDING: [number, number] = [-122.3878, 37.7958]; // in the water off the Ferry Building piers

/** Scripted Bay traffic on real routes (live AIS needs a paid key and a server). */
const ROUTES: Route[] = [
  // San Francisco Ferry Building <-> Sausalito, passing south of Alcatraz.
  { kind: "ferry", path: [FERRY_BUILDING, [-122.405, 37.812], [-122.445, 37.835], [-122.478, 37.8555]], speed: 13, mode: "pingpong", count: 2 },
  // Ferry Building <-> Oakland / Alameda, under the Bay Bridge.
  { kind: "ferry", path: [FERRY_BUILDING, [-122.36, 37.794], [-122.318, 37.789], [-122.285, 37.7935]], speed: 13, mode: "pingpong", count: 2 },
  // Ferry Building <-> Larkspur.
  { kind: "ferry", path: [FERRY_BUILDING, [-122.415, 37.84], [-122.44, 37.9], [-122.495, 37.935], [-122.508, 37.945]], speed: 14, mode: "pingpong", count: 1 },
  // Container ships: in through the Golden Gate to the Port of Oakland, and back out.
  {
    kind: "container-ship",
    path: [[-122.5, 37.8145], [-122.478, 37.8185], [-122.44, 37.8135], [-122.395, 37.812], [-122.36, 37.809], [-122.33, 37.806], [-122.36, 37.803], [-122.4, 37.807], [-122.445, 37.811], [-122.48, 37.8165]],
    speed: 7,
    mode: "loop",
    count: 2,
  },
  // Sailboats off Sausalito and around Alcatraz.
  { kind: "sailboat", path: [[-122.47, 37.845], [-122.45, 37.85], [-122.43, 37.842], [-122.445, 37.83], [-122.468, 37.833]], speed: 3.2, mode: "loop", count: 4 },
  { kind: "sailboat", path: [[-122.435, 37.82], [-122.415, 37.818], [-122.408, 37.83], [-122.43, 37.836]], speed: 3, mode: "loop", count: 3 },
];

interface Vessel {
  route: Route;
  model: Cesium.Model;
  /** Distance travelled along the route (m). */
  s: number;
  bobPhase: number;
}

/** Ships moving along their routes with a gentle bob; wakes are part of each model. */
export class Ships {
  vessels: Vessel[] = [];
  private lengths = new Map<Route, { seg: number[]; total: number; pts: Cesium.Cartesian3[] }>();
  private enabled = true;

  constructor(private readonly scene: Cesium.Scene) {}

  async load() {
    for (const route of ROUTES) {
      const path = route.mode === "pingpong" ? [...route.path, ...route.path.slice(0, -1).reverse()] : [...route.path, route.path[0]];
      const pts = path.map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat, mslToEllipsoid(0.3)));
      const seg: number[] = [];
      for (let i = 0; i < pts.length - 1; i++) seg.push(Cesium.Cartesian3.distance(pts[i], pts[i + 1]));
      const total = seg.reduce((a, b) => a + b, 0);
      this.lengths.set(route, { seg, total, pts });
      for (let k = 0; k < route.count; k++) {
        const model = await Cesium.Model.fromGltfAsync({ url: `models/${route.kind}.glb`, shadows: Cesium.ShadowMode.DISABLED });
        this.scene.primitives.add(model);
        this.vessels.push({ route, model, s: (total * k) / route.count + Math.random() * 200, bobPhase: Math.random() * 6 });
      }
    }
  }

  /** Models, so collision rays can ignore them. */
  get primitives(): Cesium.Model[] {
    return this.vessels.map((v) => v.model);
  }

  set visible(on: boolean) {
    this.enabled = on;
    for (const v of this.vessels) v.model.show = on;
  }

  update(dt: number, time: number) {
    if (!this.enabled) return;
    for (const v of this.vessels) {
      const L = this.lengths.get(v.route)!;
      v.s = (v.s + v.route.speed * dt) % L.total;
      let s = v.s, i = 0;
      while (i < L.seg.length - 1 && s > L.seg[i]) s -= L.seg[i++];
      const a = L.pts[i], b = L.pts[i + 1];
      const t = Math.min(1, s / L.seg[i]);
      const pos = Cesium.Cartesian3.lerp(a, b, t, new Cesium.Cartesian3());
      const fwd = Cesium.Cartesian3.normalize(Cesium.Cartesian3.subtract(b, a, new Cesium.Cartesian3()), new Cesium.Cartesian3());
      const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(pos);
      // Keep the heading horizontal, then add a small roll/pitch bob (more for small boats).
      const f0 = Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.subtract(fwd, Cesium.Cartesian3.multiplyByScalar(up, Cesium.Cartesian3.dot(fwd, up), new Cesium.Cartesian3()), new Cesium.Cartesian3()),
        new Cesium.Cartesian3(),
      );
      const amp = v.route.kind === "sailboat" ? 0.06 : v.route.kind === "ferry" ? 0.015 : 0.004;
      const roll = Math.sin(time * 0.9 + v.bobPhase) * amp + (v.route.kind === "sailboat" ? 0.12 : 0); // sailboats heel
      const left0 = Cesium.Cartesian3.cross(up, f0, new Cesium.Cartesian3());
      const rq = Cesium.Quaternion.fromAxisAngle(f0, roll);
      const rm = Cesium.Matrix3.fromQuaternion(rq);
      const left = Cesium.Matrix3.multiplyByVector(rm, left0, new Cesium.Cartesian3());
      const upR = Cesium.Matrix3.multiplyByVector(rm, up, new Cesium.Cartesian3());
      const m = new Cesium.Matrix4(
        f0.x, left.x, upR.x, pos.x,
        f0.y, left.y, upR.y, pos.y,
        f0.z, left.z, upR.z, pos.z,
        0, 0, 0, 1,
      );
      v.model.modelMatrix = m;
    }
  }
}
