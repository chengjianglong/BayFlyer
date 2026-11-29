import * as Cesium from "cesium";
import { BAY_BOUNDS, ellipsoidToMsl, mslToEllipsoid } from "../geo";

/** A searched address or place. */
export interface Place {
  label: string;
  lon: number;
  lat: number;
  /** Rough size of the result (m), when the geocoder says: a city is many km, a building tens of metres. */
  sizeM?: number;
}

/** A place ready to fly to: the ground height there and the altitude to circle it at (metres MSL). */
export interface PlaceTarget extends Place {
  groundMsl: number;
  altMsl: number;
  /** Cruising altitude (MSL) for the way there from a distant start, clear of the hills between. */
  cruiseMsl?: number;
}

/** Until the route has been measured: above every summit in the Bay Area (Mt. Hamilton is 1,283 m). */
export const SAFE_CRUISE_MSL = 1450;

export const inBay = (p: { lon: number; lat: number }) =>
  p.lon >= BAY_BOUNDS.west && p.lon <= BAY_BOUNDS.east && p.lat >= BAY_BOUNDS.south && p.lat <= BAY_BOUNDS.north;

/** "37.8024, -122.4058" (lat, lon) typed directly, or undefined. */
export function parseCoordinates(text: string): Place | undefined {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return undefined;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  return { label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lon, lat };
}

/** Bay Area results first (the game is built around the Bay), otherwise in the geocoder's order. */
export function rankPlaces(places: Place[]): Place[] {
  // Geocoders sometimes return the same name several times (e.g. a park and its entrances).
  const seen = new Set<string>();
  places = places.filter((p) => !seen.has(p.label.toLowerCase()) && !!seen.add(p.label.toLowerCase()));
  return places.map((p, i) => ({ p, i, bay: inBay(p) ? 0 : 1 })).sort((a, b) => a.bay - b.bay || a.i - b.i).map((x) => x.p);
}

async function fetchJson(url: string, ms = 7000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    window.clearTimeout(t);
  }
}

/** Cesium ion's geocoder (same token as the map tiles). */
async function searchIon(query: string): Promise<Place[]> {
  const server = String(Cesium.Ion.defaultServer ?? "https://api.cesium.com/").replace(/\/?$/, "/");
  const url = `${server}v1/geocode/search?text=${encodeURIComponent(query)}&access_token=${encodeURIComponent(String(Cesium.Ion.defaultAccessToken))}`;
  const data = (await fetchJson(url)) as {
    features?: { properties?: { label?: string }; bbox?: number[]; geometry?: { coordinates?: number[] } }[];
  };
  const out: Place[] = [];
  for (const f of data.features ?? []) {
    const c = f.geometry?.coordinates;
    const b = f.bbox;
    const [lon, lat] = c && c.length >= 2 ? c : b && b.length === 4 ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [NaN, NaN];
    const sizeM = b && b.length === 4 ? Math.abs(b[2] - b[0]) * 88_000 : undefined;
    if (Number.isFinite(lon) && Number.isFinite(lat)) out.push({ label: f.properties?.label ?? query, lon, lat, sizeM });
  }
  return out;
}

/** OpenStreetMap Nominatim, biased to the Bay Area. Fallback when ion has nothing. */
async function searchNominatim(query: string): Promise<Place[]> {
  const { west, north, east, south } = BAY_BOUNDS;
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&q=${encodeURIComponent(query)}` +
    `&viewbox=${west},${north},${east},${south}`;
  type Row = { display_name: string; name?: string; lon: string; lat: string; address?: Record<string, string> };
  const data = (await fetchJson(url)) as Row[];
  return data.map((r) => ({ label: nominatimLabel(r), lon: Number(r.lon), lat: Number(r.lat) }));
}

/** "Palace of Fine Arts, 3301 Lyon Street, San Francisco, California" from a Nominatim row. */
export function nominatimLabel(r: { display_name: string; name?: string; address?: Record<string, string> }): string {
  const a = r.address;
  if (!a) return r.display_name;
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  const city = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.suburb ?? a.county;
  const parts = [r.name && r.name !== street ? r.name : undefined, street || undefined, city, a.state].filter(Boolean);
  return parts.length ? parts.join(", ") : r.display_name;
}

/** City- or county-sized results: only useful when nothing more precise was found. */
const COARSE_M = 8000;

/**
 * Merges results from both geocoders. Cesium ion (Bing) is best at street addresses, OpenStreetMap
 * at named places (landmarks, parks, campuses), so a query starting with a house number lists ion
 * first and anything else lists OpenStreetMap first. Coarse results (a whole city) are dropped when
 * there are precise ones.
 */
export function mergeResults(query: string, ion: Place[], osm: Place[]): Place[] {
  const streetAddress = /^\s*\d+[a-z]?\s+\S/i.test(query);
  const all = streetAddress ? [...ion, ...osm] : [...osm, ...ion];
  const precise = all.filter((p) => (p.sizeM ?? 0) < COARSE_M);
  return rankPlaces(precise.length ? precise : all);
}

/** Address or place search: typed coordinates, or both geocoders (in parallel) merged. */
export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (!q) return [];
  const coords = parseCoordinates(q);
  if (coords) return [coords];
  const [ion, osm] = await Promise.allSettled([searchIon(q), searchNominatim(q)]);
  if (ion.status === "rejected") console.warn("ion geocoder failed", ion.reason);
  if (osm.status === "rejected") console.warn("OpenStreetMap geocoder failed", osm.reason);
  if (ion.status === "rejected" && osm.status === "rejected") {
    throw new Error("Address search is unavailable right now. Check the internet connection.");
  }
  return mergeResults(q, ion.status === "fulfilled" ? ion.value : [], osm.status === "fulfilled" ? osm.value : []).slice(0, 5);
}

/** Short form of a geocoder label for labels in the 3D view: "742 Valencia St, San Francisco". */
export const shortLabel = (label: string) => label.split(",").slice(0, 2).join(",").trim();

/** Local east/north offset (metres) of a point from an origin, both in degrees. */
export function offsetMetres(origin: { lon: number; lat: number }, p: { lon: number; lat: number }) {
  const k = Math.cos((origin.lat * Math.PI) / 180);
  return { east: (p.lon - origin.lon) * 111_320 * k, north: (p.lat - origin.lat) * 110_574 };
}

/** Point at a distance (m) and compass bearing (deg) from an origin. */
export function destination(origin: { lon: number; lat: number }, bearingDeg: number, distM: number) {
  const b = (bearingDeg * Math.PI) / 180;
  const k = Math.cos((origin.lat * Math.PI) / 180);
  return { lon: origin.lon + (Math.sin(b) * distM) / (111_320 * k), lat: origin.lat + (Math.cos(b) * distM) / 110_574 };
}

/** Orbit radius around an address (m): wide enough for a gentle bank, close enough to see it well. */
export const ORBIT_RADIUS = 650;

/**
 * Heading (compass degrees) that flies toward a target and then circles it counter-clockwise
 * (left turns, so the address stays on the pilot's side), given the aircraft's offset from it in
 * metres. Far away this points straight at the target; on the circle it follows the tangent.
 */
export function circleHeading(east: number, north: number, radius = ORBIT_RADIUS): number {
  const r = Math.hypot(east, north);
  if (r < 1) return 0;
  const [re, rn] = [east / r, north / r]; // outward radial
  const [te, tn] = [-rn, re]; // counter-clockwise tangent
  // Strong radial gain: the autopilot banks in proportion to heading error, so a weak pull settles wide.
  const pull = Math.max(-1.5, Math.min(4, (6 * (r - radius)) / radius));
  const de = te - re * pull;
  const dn = tn - rn * pull;
  return ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360;
}

/** Points to sample for terrain and buildings: the target, its orbit and the approach. */
export function clearanceSamples(t: Place, approachBearing: number, approachDist: number): [number, number][] {
  const pts: [number, number][] = [[t.lon, t.lat]];
  for (const [r, n] of [
    [250, 8],
    [ORBIT_RADIUS, 36],
    [ORBIT_RADIUS + 250, 18],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const p = destination(t, (360 * i) / n, r);
      pts.push([p.lon, p.lat]);
    }
  }
  for (let d = 200; d <= approachDist; d += 200) {
    const p = destination(t, approachBearing + 180, d);
    pts.push([p.lon, p.lat]);
  }
  return pts;
}

/** Circling altitude: well above the address, and clear of everything sampled around it. */
export function orbitAltitude(groundMsl: number, highestMsl: number): number {
  return Math.round(Math.max(groundMsl + 300, highestMsl + 130, 250));
}

function pinImage(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 88;
  const g = c.getContext("2d")!;
  g.translate(32, 30);
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 6;
  g.fillStyle = "#ff4d3d";
  g.strokeStyle = "#fff";
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, 24, Math.PI * 0.82, Math.PI * 0.18);
  g.lineTo(0, 54);
  g.closePath();
  g.fill();
  g.shadowBlur = 0;
  g.stroke();
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(0, 0, 9, 0, Math.PI * 2);
  g.fill();
  return c;
}

/** The marker over a searched address: a light beam from the ground, a pin, and a label. */
export class AddressPin {
  private readonly beams = new Cesium.PolylineCollection();
  private readonly pins = new Cesium.BillboardCollection();
  private readonly labels = new Cesium.LabelCollection();
  target: PlaceTarget | undefined;
  /** The address on the ground (ECEF), for cameras to look at. */
  ground: [number, number, number] | undefined;
  private label: Cesium.Label | undefined;
  private lastText = "";

  constructor(scene: Cesium.Scene) {
    scene.primitives.add(this.beams);
    scene.primitives.add(this.pins);
    scene.primitives.add(this.labels);
  }

  /** Show the floating address label (hidden behind the launch panel). */
  set labelVisible(on: boolean) {
    this.labels.show = on;
  }

  /** For collision rays to ignore. */
  get primitives(): object[] {
    return [this.beams, this.pins, this.labels];
  }

  set(t: PlaceTarget) {
    this.clear();
    this.target = t;
    const ground = Cesium.Cartesian3.fromDegrees(t.lon, t.lat, mslToEllipsoid(t.groundMsl));
    this.ground = [ground.x, ground.y, ground.z];
    const top = Cesium.Cartesian3.fromDegrees(t.lon, t.lat, mslToEllipsoid(t.groundMsl + 220));
    this.beams.add({
      positions: [ground, top],
      width: 10,
      material: Cesium.Material.fromType("PolylineGlow", { color: new Cesium.Color(1.0, 0.35, 0.25, 0.85), glowPower: 0.25, taperPower: 0.6 }),
    });
    const pinAt = Cesium.Cartesian3.fromDegrees(t.lon, t.lat, mslToEllipsoid(t.groundMsl + 220));
    this.pins.add({
      position: pinAt,
      image: pinImage(),
      width: 32,
      height: 44,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
    this.label = this.labels.add({
      position: pinAt,
      text: shortLabel(t.label),
      font: "600 15px system-ui, -apple-system, sans-serif",
      fillColor: Cesium.Color.WHITE,
      outlineColor: new Cesium.Color(0, 0, 0, 0.75),
      outlineWidth: 4,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -50),
      showBackground: true,
      backgroundColor: new Cesium.Color(0.03, 0.06, 0.09, 0.6),
      backgroundPadding: new Cesium.Cartesian2(8, 5),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
    this.lastText = "";
  }

  clear() {
    this.target = undefined;
    this.ground = undefined;
    this.label = undefined;
    this.beams.removeAll();
    this.pins.removeAll();
    this.labels.removeAll();
  }

  /** Distance (m, horizontal) from a point to the address, and the label refreshed with it. */
  update(lon: number, lat: number): number | undefined {
    const t = this.target;
    if (!t) return undefined;
    const { east, north } = offsetMetres(t, { lon, lat });
    const d = Math.hypot(east, north);
    if (this.label) {
      const text = `${shortLabel(t.label)} · ${formatDistance(d)}`;
      if (text !== this.lastText) this.label.text = this.lastText = text;
    }
    return d;
  }
}

export function formatDistance(m: number): string {
  return m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`;
}

/**
 * Prepares a flight to a place: samples the 3D tiles around it (terrain and buildings) and returns
 * the circling altitude, plus a start point `approachDist` metres out, heading for the address.
 */
async function sampleMsl(scene: Cesium.Scene, pts: [number, number][], ignore: object[], timeoutMs = 15000) {
  const carts = pts.map(([lon, lat]) => Cesium.Cartographic.fromDegrees(lon, lat));
  try {
    const sampled = await Promise.race([
      scene.sampleHeightMostDetailed(carts, ignore),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
    ]);
    return sampled.map((c) => (c?.height === undefined ? undefined : ellipsoidToMsl(c.height)));
  } catch (e) {
    console.warn("Height sampling failed; using a safe default altitude", e);
    return pts.map(() => undefined);
  }
}

/**
 * Prepares a flight to a place: samples the 3D tiles around it (terrain and buildings) and returns
 * the circling altitude, plus a start point `approachDist` metres out, heading for the address.
 */
export async function planPlaceFlight(
  scene: Cesium.Scene,
  place: Place,
  approachBearing: number,
  ignore: object[],
  approachDist = 1500,
): Promise<{ target: PlaceTarget; start: { lon: number; lat: number; heightMsl: number; heading: number } }> {
  const heights = await sampleMsl(scene, clearanceSamples(place, approachBearing, approachDist), ignore);
  const known = heights.filter((h): h is number => h !== undefined && Number.isFinite(h));
  const groundMsl = Math.max(heights[0] ?? (known.length ? Math.min(...known) : 0), 0);
  const highest = known.length ? Math.max(...known) : groundMsl + 400;
  const altMsl = orbitAltitude(groundMsl, highest);
  const from = destination(place, approachBearing + 180, approachDist);
  return {
    target: { ...place, groundMsl: Math.round(groundMsl), altMsl },
    start: { ...from, heightMsl: altMsl, heading: approachBearing },
  };
}

/** Compass bearing (deg) from one point to another. */
export function bearingTo(from: { lon: number; lat: number }, to: { lon: number; lat: number }): number {
  const { east, north } = offsetMetres(from, to);
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/** Start on the circle around a place, already turning around it (it is on the pilot's left). */
export function orbitStart(t: PlaceTarget, bearingFromTarget = 200) {
  const p = destination(t, bearingFromTarget, ORBIT_RADIUS);
  return { ...p, heightMsl: t.altMsl, heading: (bearingFromTarget - 90 + 360) % 360 };
}

/** Points along the straight route between two places, about every `stepM` (at most `max`). */
export function routeSamples(from: { lon: number; lat: number }, to: { lon: number; lat: number }, stepM = 800, max = 120): [number, number][] {
  const { east, north } = offsetMetres(from, to);
  const dist = Math.hypot(east, north);
  const n = Math.min(max, Math.max(2, Math.ceil(dist / stepM)));
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) pts.push([from.lon + ((to.lon - from.lon) * i) / n, from.lat + ((to.lat - from.lat) * i) / n]);
  return pts;
}

/**
 * Cruising altitude for a flight between two places: 220 m above the highest terrain or building
 * sampled along the way (and a strip on each side), or SAFE_CRUISE_MSL if sampling fails.
 */
export async function routeCruise(scene: Cesium.Scene, from: { lon: number; lat: number }, to: { lon: number; lat: number }, ignore: object[]): Promise<number> {
  const centre = routeSamples(from, to);
  const brg = bearingTo(from, to);
  const side = centre.flatMap(([lon, lat], i) =>
    i % 2 ? [] : [destination({ lon, lat }, brg + 90, 400), destination({ lon, lat }, brg - 90, 400)].map((p): [number, number] => [p.lon, p.lat]),
  );
  const heights = await sampleMsl(scene, [...centre, ...side], ignore, 25000);
  const known = heights.filter((h): h is number => h !== undefined && Number.isFinite(h));
  if (known.length < heights.length * 0.8) return SAFE_CRUISE_MSL;
  return Math.round(Math.max(300, Math.max(...known) + 220));
}
