import * as Cesium from "cesium";

const TIME_ZONE = "America/Los_Angeles";

/** UTC offset in hours for the Bay Area on the given date (handles daylight saving). */
export function pacificOffsetHours(date: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "shortOffset" })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = part?.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!m) return -8;
  const sign = m[1].startsWith("-") ? -1 : 1;
  return Number(m[1]) + sign * (Number(m[2] ?? 0) / 60);
}

/** Today's date in the Bay Area as y/m/d. */
function pacificToday(now = new Date()): { y: number; m: number; d: number } {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE })
    .format(now)
    .split("-")
    .map(Number);
  return { y, m, d };
}

/**
 * Drives the sun from a local Bay Area clock time. (The imagery's response to the sun lives in
 * env/look.ts.)
 */
export class TimeOfDay {
  private hoursLocal: number;

  constructor(
    private readonly viewer: Cesium.Viewer,
    initialHours: number,
  ) {
    this.hoursLocal = initialHours;
    this.apply();
  }

  get hours() {
    return this.hoursLocal;
  }

  set hours(h: number) {
    this.hoursLocal = ((h % 24) + 24) % 24;
    this.apply();
  }

  private apply() {
    const { y, m, d } = pacificToday();
    const offset = pacificOffsetHours(new Date(Date.UTC(y, m - 1, d, 12)));
    const utcMs = Date.UTC(y, m - 1, d) + (this.hoursLocal - offset) * 3600 * 1000;
    this.viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date(utcMs));
  }

  label(): string {
    const h = Math.floor(this.hoursLocal);
    const min = Math.floor((this.hoursLocal - h) * 60);
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
}

/** UTC instant for a local Bay Area clock time today. */
function pacificInstant(hoursLocal: number): Cesium.JulianDate {
  const { y, m, d } = pacificToday();
  const offset = pacificOffsetHours(new Date(Date.UTC(y, m - 1, d, 12)));
  return Cesium.JulianDate.fromDate(new Date(Date.UTC(y, m - 1, d) + (hoursLocal - offset) * 3600 * 1000));
}

/** Sine of the sun's elevation over San Francisco at a local clock time today. */
function sunSine(hoursLocal: number): number {
  const time = pacificInstant(hoursLocal);
  const inertial = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
  const toFixed = Cesium.Transforms.computeIcrfToFixedMatrix(time) ?? Cesium.Transforms.computeTemeToPseudoFixedMatrix(time);
  const sun = Cesium.Cartesian3.normalize(Cesium.Matrix3.multiplyByVector(toFixed, inertial, new Cesium.Cartesian3()), new Cesium.Cartesian3());
  const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(Cesium.Cartesian3.fromDegrees(-122.42, 37.78));
  return Cesium.Cartesian3.dot(sun, up);
}

/**
 * Today's lighting presets for the Bay Area, from the real sun: sunrise glow, midday, golden hour
 * (shortly before sunset) and early night. Hours are local clock time.
 */
export function lightingPresets(): { sunrise: number; midday: number; golden: number; night: number } {
  let rise = 7, set = 17.5;
  for (let h = 4; h < 10; h += 0.05) if (sunSine(h) > 0) { rise = h; break; }
  for (let h = 21; h > 15; h -= 0.05) if (sunSine(h) > 0) { set = h; break; }
  return {
    sunrise: Math.round((rise + 0.3) * 4) / 4,
    midday: Math.round(((rise + set) / 2 + 0.5) * 4) / 4,
    golden: Math.round((set - 0.6) * 4) / 4,
    night: Math.round((set + 1.75) * 4) / 4,
  };
}

/** "4:30 PM" for a local hour. */
export function formatClock(hoursLocal: number): string {
  const h = Math.floor(hoursLocal) % 24;
  const m = Math.round((hoursLocal - Math.floor(hoursLocal)) * 60);
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
