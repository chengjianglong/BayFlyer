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
 * Drives the sun from a local Bay Area clock time, and tints the (unlit) Google photogrammetry
 * so it responds to the sun: warm at golden hour, dark blue at night.
 */
export class TimeOfDay {
  private hoursLocal: number;
  readonly shader: Cesium.CustomShader;

  constructor(
    private readonly viewer: Cesium.Viewer,
    tileset: Cesium.Cesium3DTileset,
    initialHours: number,
  ) {
    this.hoursLocal = initialHours;
    this.shader = new Cesium.CustomShader({
      lightingModel: Cesium.LightingModel.UNLIT,
      uniforms: {
        u_exposure: { type: Cesium.UniformType.FLOAT, value: 1.0 },
      },
      fragmentShaderText: /* glsl */ `
        void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
          vec3 up = normalize(fsInput.attributes.positionWC);
          float sunUp = dot(up, czm_sunDirectionWC);          // sine of sun elevation here
          float day = smoothstep(-0.10, 0.07, sunUp);
          float golden = smoothstep(0.25, 0.03, sunUp) * smoothstep(-0.08, 0.02, sunUp);
          vec3 night = vec3(0.045, 0.06, 0.12);
          vec3 tint = mix(night, vec3(1.0), day);
          tint *= mix(vec3(1.0), vec3(1.18, 0.86, 0.62), golden);
          material.diffuse *= tint * u_exposure;
        }
      `,
    });
    tileset.customShader = this.shader;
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
