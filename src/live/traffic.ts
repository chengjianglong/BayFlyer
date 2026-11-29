import * as Cesium from "cesium";
import { mslToEllipsoid } from "../geo";

/** One aircraft from adsb.lol (readsb JSON). Altitudes in feet, speed in knots, track in degrees. */
interface AdsbAircraft {
  hex: string;
  flight?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  alt_geom?: number;
  gs?: number;
  track?: number;
  baro_rate?: number;
  geom_rate?: number;
  seen_pos?: number;
}

interface Contact {
  hex: string;
  callsign: string;
  type: string;
  lon: number;
  lat: number;
  /** Ellipsoid height (m). */
  h: number;
  /** m/s */
  speed: number;
  trackDeg: number;
  /** m/s, positive up */
  climb: number;
  /** performance.now() seconds of the fix. */
  fixAt: number;
  lastSeen: number;
  model?: Cesium.Model;
  label?: Cesium.Label;
}

const FT = 0.3048, KT = 0.514444;
const CENTER = { lat: 37.7, lon: -122.25 };
const RADIUS_NM = 60;
const POLL_S = 6;
const MAX_MODELS = 40;
const MODEL_RANGE = 45_000; // m: only aircraft this close get a 3D model
const STALE_S = 45;
const SMALL_TYPES = /^(C1|C2|P28|PA|SR2|DA4|BE|M20|C82|G\d|R44|R22|EC|AS3|B06|H)/;

export const TRAFFIC_KEY = "bayflyer.traffic";
export function trafficEnabled(): boolean {
  try {
    return localStorage.getItem(TRAFFIC_KEY) !== "off" && !new URLSearchParams(location.search).has("notraffic");
  } catch {
    return true;
  }
}

/**
 * Where to fetch from. adsb.lol sends no CORS headers, so the browser goes through a proxy:
 * Vite's dev/preview servers proxy /adsb (vite.config.ts), scripts/traffic-proxy.mjs does it for
 * static hosting (?traffic=<url>), and the iOS app fetches directly through native HTTP.
 */
function endpoint(): string {
  const q = new URLSearchParams(location.search).get("traffic");
  if (q) return q.replace(/\/$/, "");
  const native = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
  return native ? "https://api.adsb.lol" : "adsb";
}

/** Real aircraft around the Bay from ADS-B, dead-reckoned between polls, with labels and map dots. */
export class LiveTraffic {
  private contacts = new Map<string, Contact>();
  private labels: Cesium.LabelCollection;
  private pool: Cesium.Model[] = [];
  private timer: number | undefined;
  private failures = 0;
  status: "off" | "loading" | "live" | "unavailable" = "off";

  constructor(private readonly scene: Cesium.Scene) {
    this.labels = scene.primitives.add(new Cesium.LabelCollection({ scene }));
  }

  start() {
    if (this.timer !== undefined) return;
    this.status = "loading";
    void this.poll();
    this.timer = window.setInterval(() => void this.poll(), POLL_S * 1000);
  }

  stop() {
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    for (const c of this.contacts.values()) this.release(c);
    this.contacts.clear();
    this.status = "off";
  }

  /** Model primitives, so collision rays can ignore them. */
  get primitives(): Cesium.Model[] {
    return this.pool.filter(Boolean);
  }

  /** Current positions for the minimap. */
  get dots(): { lon: number; lat: number; track: number }[] {
    return [...this.contacts.values()].map((c) => ({ lon: c.lon, lat: c.lat, track: c.trackDeg }));
  }

  get count() {
    return this.contacts.size;
  }

  private async poll() {
    try {
      const url = `${endpoint()}/v2/lat/${CENTER.lat}/lon/${CENTER.lon}/dist/${RADIUS_NM}`;
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(url, { signal: ctrl.signal });
      window.clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { ac?: AdsbAircraft[]; now?: number };
      this.ingest(data.ac ?? []);
      this.failures = 0;
      this.status = "live";
    } catch (e) {
      this.failures++;
      if (this.failures >= 3) this.status = "unavailable";
      if (this.failures === 1) console.warn("Live traffic unavailable:", e);
    }
  }

  private ingest(list: AdsbAircraft[]) {
    const now = performance.now() / 1000;
    for (const a of list) {
      if (a.lat === undefined || a.lon === undefined || a.alt_baro === "ground" || a.alt_baro === undefined) continue;
      const h = a.alt_geom !== undefined ? a.alt_geom * FT : mslToEllipsoid(a.alt_baro * FT);
      const fixAt = now - (a.seen_pos ?? 0);
      let c = this.contacts.get(a.hex);
      if (!c) {
        c = { hex: a.hex, callsign: "", type: "", lon: a.lon, lat: a.lat, h, speed: 0, trackDeg: 0, climb: 0, fixAt, lastSeen: now };
        this.contacts.set(a.hex, c);
      }
      Object.assign(c, {
        callsign: (a.flight ?? "").trim() || a.hex.toUpperCase(),
        type: a.t ?? "",
        lon: a.lon,
        lat: a.lat,
        h,
        speed: (a.gs ?? 0) * KT,
        trackDeg: a.track ?? c.trackDeg,
        climb: ((a.geom_rate ?? a.baro_rate ?? 0) * FT) / 60,
        fixAt,
        lastSeen: now,
      });
    }
    for (const [hex, c] of this.contacts) {
      if (now - c.lastSeen > STALE_S) {
        this.release(c);
        this.contacts.delete(hex);
      }
    }
  }

  private release(c: Contact) {
    if (c.model) {
      c.model.show = false;
      this.inUse.delete(c.model);
      c.model = undefined;
    }
    if (c.label) {
      this.labels.remove(c.label);
      c.label = undefined;
    }
  }

  private inUse = new Set<Cesium.Model>();

  private acquire(): Cesium.Model | undefined {
    const free = this.pool.find((m) => m && !this.inUse.has(m));
    if (free) {
      this.inUse.add(free);
      return free;
    }
    if (this.pool.length >= MAX_MODELS) return undefined;
    // Create asynchronously; the contact picks it up on a later frame.
    const placeholder = this.pool.length;
    this.pool.length++;
    void Cesium.Model.fromGltfAsync({ url: "models/airliner.glb", shadows: Cesium.ShadowMode.DISABLED, minimumPixelSize: 20 }).then((m) => {
      m.show = false;
      this.scene.primitives.add(m);
      this.pool[placeholder] = m;
    });
    return undefined;
  }

  /** Dead-reckons every contact to now and places models and labels near the player. */
  update(player: Cesium.Cartesian3) {
    if (this.status === "off") return;
    const now = performance.now() / 1000;
    const R = 6_371_000;
    const used = new Set<Cesium.Model>();
    // Nearest first, so the closest aircraft get the models.
    const placed: { c: Contact; pos: Cesium.Cartesian3; d: number; lon: number; lat: number; h: number }[] = [];
    for (const c of this.contacts.values()) {
      const dt = Math.min(now - c.fixAt, 30);
      const tr = Cesium.Math.toRadians(c.trackDeg);
      const dn = Math.cos(tr) * c.speed * dt, de = Math.sin(tr) * c.speed * dt;
      const lat = c.lat + Cesium.Math.toDegrees(dn / R);
      const lon = c.lon + Cesium.Math.toDegrees(de / (R * Math.cos(Cesium.Math.toRadians(c.lat))));
      const h = c.h + c.climb * dt;
      const pos = Cesium.Cartesian3.fromDegrees(lon, lat, h);
      placed.push({ c, pos, d: Cesium.Cartesian3.distance(pos, player), lon, lat, h });
    }
    placed.sort((a, b) => a.d - b.d);
    for (const p of placed) {
      const { c } = p;
      if (p.d < MODEL_RANGE) {
        if (!c.model || !this.inUse.has(c.model)) c.model = this.acquire();
        if (c.model) {
          used.add(c.model);
          this.orient(c, p.pos);
        }
        if (!c.label) {
          c.label = this.labels.add({
            position: p.pos,
            text: c.callsign,
            font: "600 13px system-ui, sans-serif",
            fillColor: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.BLACK.withAlpha(0.7),
            outlineWidth: 3,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new Cesium.Cartesian2(0, -22),
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 25_000),
            scaleByDistance: new Cesium.NearFarScalar(2_000, 1, 25_000, 0.75),
          });
        }
        c.label.position = p.pos;
        c.label.text = `${c.callsign}  ${Math.round((p.h - mslToEllipsoid(0)) / FT / 100) * 100} ft`;
      } else {
        this.release(c);
      }
    }
    for (const m of this.pool) {
      if (m && !used.has(m)) {
        m.show = false;
        this.inUse.delete(m);
      }
    }
  }

  private orient(c: Contact, pos: Cesium.Cartesian3) {
    const m = c.model!;
    const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(pos);
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(pos);
    const east = Cesium.Matrix4.getColumn(enu, 0, new Cesium.Cartesian4());
    const north = Cesium.Matrix4.getColumn(enu, 1, new Cesium.Cartesian4());
    const tr = Cesium.Math.toRadians(c.trackDeg);
    const pitch = Math.atan2(c.climb, Math.max(c.speed, 30));
    const horiz = new Cesium.Cartesian3(
      Math.sin(tr) * east.x + Math.cos(tr) * north.x,
      Math.sin(tr) * east.y + Math.cos(tr) * north.y,
      Math.sin(tr) * east.z + Math.cos(tr) * north.z,
    );
    const fwd = Cesium.Cartesian3.normalize(
      Cesium.Cartesian3.add(
        Cesium.Cartesian3.multiplyByScalar(horiz, Math.cos(pitch), new Cesium.Cartesian3()),
        Cesium.Cartesian3.multiplyByScalar(up, Math.sin(pitch), new Cesium.Cartesian3()),
        new Cesium.Cartesian3(),
      ),
      new Cesium.Cartesian3(),
    );
    const left = Cesium.Cartesian3.normalize(Cesium.Cartesian3.cross(up, fwd, new Cesium.Cartesian3()), new Cesium.Cartesian3());
    const upB = Cesium.Cartesian3.cross(fwd, left, new Cesium.Cartesian3());
    const r = new Cesium.Matrix3(fwd.x, left.x, upB.x, fwd.y, left.y, upB.y, fwd.z, left.z, upB.z);
    m.modelMatrix = Cesium.Matrix4.fromRotationTranslation(r, pos, new Cesium.Matrix4());
    m.scale = SMALL_TYPES.test(c.type) ? 0.3 : 1;
    m.show = true;
  }
}
