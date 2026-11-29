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
