import * as Cesium from "cesium";
import type { PhotoLook } from "./look";

export type WeatherId = "clear" | "hazy" | "marine" | "overcast";

export interface WeatherPreset {
  id: WeatherId;
  label: string;
  /** Extra extinction in the marine layer (1/m) and the height of its top (m MSL). */
  fogDensity: number;
  fogTop: number;
  /** 0 = uniform layer, 1 = patchy banks. */
  patchiness: number;
  /** 0 = everywhere, 1 = concentrated over the Pacific and the Golden Gate. */
  westBias: number;
  /** Aerial-perspective distance for the photogrammetry haze (smaller = hazier). */
  hazeDistance: number;
  /** 0 = sunny, 1 = fully overcast (flat, grey light; no sun glint). */
  overcast: number;
  /** Number of cumulus clouds over the Bay Area, and their base height (m). */
  clouds: number;
  cloudBase: number;
}

export const WEATHER: WeatherPreset[] = [
  { id: "clear", label: "Clear", fogDensity: 0, fogTop: 0, patchiness: 0, westBias: 0, hazeDistance: 38000, overcast: 0, clouds: 18, cloudBase: 1900 },
  { id: "hazy", label: "Hazy", fogDensity: 0.00004, fogTop: 900, patchiness: 0.2, westBias: 0, hazeDistance: 15000, overcast: 0.25, clouds: 50, cloudBase: 1500 },
  { id: "marine", label: "Marine layer", fogDensity: 0.0016, fogTop: 330, patchiness: 0.8, westBias: 1, hazeDistance: 26000, overcast: 0.1, clouds: 0, cloudBase: 0 },
  { id: "overcast", label: "Overcast", fogDensity: 0.00008, fogTop: 1300, patchiness: 0.3, westBias: 0, hazeDistance: 17000, overcast: 1, clouds: 240, cloudBase: 1150 },
];

const ORIGIN = Cesium.Cartesian3.fromDegrees(-122.42, 37.8, 0);
const ORIGIN_ENU = Cesium.Transforms.eastNorthUpToFixedFrame(ORIGIN);
const ORIGIN_EAST = new Cesium.Cartesian3(ORIGIN_ENU[0], ORIGIN_ENU[1], ORIGIN_ENU[2]);
const ORIGIN_NORTH = new Cesium.Cartesian3(ORIGIN_ENU[4], ORIGIN_ENU[5], ORIGIN_ENU[6]);

/**
 * Weather: a depth-aware full-screen fog pass (marine layer and haze, over the city, the aircraft
 * and the sky alike), overcast grading, and cumulus clouds. The marine layer is a low, patchy bank
 * that drifts in from the Pacific through the Golden Gate and thins toward the East Bay.
 */
export class Weather {
  private preset: WeatherPreset = WEATHER[0];
  private readonly stage: Cesium.PostProcessStage;
  private clouds: Cesium.CloudCollection | undefined;
  private readonly u = {
    upEC: new Cesium.Cartesian3(),
    refEC: new Cesium.Cartesian3(),
    eastEC: new Cesium.Cartesian3(),
    northEC: new Cesium.Cartesian3(),
    offset: new Cesium.Cartesian2(),
    camHeight: 0,
    fogColor: new Cesium.Color(0.8, 0.82, 0.84, 1),
    time: 0,
  };
  private readonly start = performance.now();

  constructor(
    private readonly scene: Cesium.Scene,
    private readonly look: PhotoLook,
  ) {
    const u = this.u;
    this.stage = new Cesium.PostProcessStage({
      name: "bayflyer_weather",
      fragmentShader: /* glsl */ `
        uniform sampler2D colorTexture;
        uniform sampler2D depthTexture;
        in vec2 v_textureCoordinates;
        uniform vec3 u_upEC;
        uniform vec3 u_refEC;
        uniform vec3 u_eastEC;
        uniform vec3 u_northEC;
        uniform vec2 u_offset;
        uniform float u_camHeight;
        uniform float u_density;
        uniform float u_top;
        uniform float u_patch;
        uniform float u_west;
        uniform float u_overcast;
        uniform float u_time;
        uniform vec4 u_fogColor;
        uniform float u_debug;

        float hash(vec2 p) { p = mod(p, 289.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 x) {
          vec2 i = floor(x), f = fract(x);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        float fbm(vec2 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.15 * vnoise(p * 4.1 + 3.7); }

        // Bay-fixed horizontal position (east, north metres from the Bay origin) of an eye-space point.
        vec2 bayPos(vec3 pEC) {
          vec3 d = pEC - u_refEC;
          return vec2(dot(d, u_eastEC), dot(d, u_northEC)) + u_offset;
        }
        // Marine-layer density multiplier at a Bay position: patchy banks, heavier to the west.
        float bank(vec2 pos) {
          vec2 wind = vec2(4.0, 0.6) * u_time; // drifting east, in from the Pacific
          float n = fbm((pos - wind) / 2600.0);
          float patches = mix(1.0, smoothstep(0.32, 0.68, n) * 1.7, u_patch);
          float west = mix(1.0, clamp(0.55 - pos.x / 16000.0, 0.0, 1.0) * 1.5, u_west);
          return patches * west;
        }

        void main() {
          vec4 color = texture(colorTexture, v_textureCoordinates);
          if (u_density <= 0.0 && u_overcast <= 0.0 && u_debug < 0.5) { out_FragColor = color; return; }
          // Post-process stages get the scene depth packed into RGBA; nothing drawn (sky) reads 0 or 1.
          float depth = czm_unpackDepth(texture(depthTexture, v_textureCoordinates));
          bool sky = depth <= 0.0 || depth >= 0.9999;
          vec4 eye = czm_windowToEyeCoordinates(gl_FragCoord.xy, sky ? 0.5 : depth);
          vec3 p = eye.xyz / eye.w;
          vec3 dir = normalize(p);
          float dist = sky ? 60000.0 : length(p);
          if (sky) p = dir * dist;
          if (u_debug > 0.5) { out_FragColor = vec4(fract(dist / 1000.0), fract(dist / 10000.0), sky ? 1.0 : 0.0, 1.0); return; }

          if (u_density > 0.0) {
            vec3 up = normalize(u_upEC);
            // Height of the far end of the ray, with the Earth's curvature drop.
            vec2 h2 = bayPos(p) - u_offset;
            float hf = u_camHeight + dot(dir, up) * dist - dot(h2, h2) / (2.0 * 6371000.0);
            float hc = u_camHeight;
            // Length of the ray inside the layer (below its top).
            float inside;
            if (hc <= u_top && hf <= u_top) inside = dist;
            else if (hc > u_top && hf > u_top) inside = 0.0;
            else {
              float t = clamp((u_top - hc) / (hf - hc), 0.0, 1.0);
              inside = hc > u_top ? dist * (1.0 - t) : dist * t;
            }
            // Density sampled where the ray is inside the layer (its far end and its middle).
            vec3 pIn = hc > u_top ? p : p * clamp(inside / max(dist, 1.0), 0.0, 1.0);
            float dens = u_density * 0.5 * (bank(bayPos(pIn)) + bank(bayPos(pIn * 0.5)));
            // Thicker near the surface, feathered toward the top of the layer.
            float hMid = mix(hc, hf, 0.5);
            dens *= mix(1.25, 0.35, clamp(hMid / max(u_top, 1.0), 0.0, 1.0));
            float fog = 1.0 - exp(-dens * inside);
            color.rgb = mix(color.rgb, u_fogColor.rgb, clamp(fog, 0.0, 0.97));
          }

          // Overcast: flatter, greyer, slightly darker light.
          float l = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
          color.rgb = mix(color.rgb, vec3(l) * 0.94 + 0.03, u_overcast * 0.45) * (1.0 - 0.1 * u_overcast);
          out_FragColor = color;
        }
      `,
      uniforms: {
        u_upEC: () => u.upEC,
        u_refEC: () => u.refEC,
        u_eastEC: () => u.eastEC,
        u_northEC: () => u.northEC,
        u_offset: () => u.offset,
        u_camHeight: () => u.camHeight,
        u_density: () => this.preset.fogDensity,
        u_top: () => this.preset.fogTop,
        u_patch: () => this.preset.patchiness,
        u_west: () => this.preset.westBias,
        u_overcast: () => this.preset.overcast,
        u_time: () => u.time,
        u_fogColor: () => u.fogColor,
        u_debug: () => (window as unknown as { __fogDebug?: number }).__fogDebug ?? 0,
      },
    });
    scene.postProcessStages.add(this.stage);
  }

  get current(): WeatherPreset {
    return this.preset;
  }

  set(id: WeatherId) {
    this.preset = WEATHER.find((w) => w.id === id) ?? WEATHER[0];
    this.look.setWeather(this.preset.hazeDistance, 1 - this.preset.overcast);
    this.buildClouds();
  }

  next(): WeatherPreset {
    const i = WEATHER.indexOf(this.preset);
    this.set(WEATHER[(i + 1) % WEATHER.length].id);
    return this.preset;
  }

  /** Cumulus clouds scattered over the Bay Area (deterministic layout). */
  private buildClouds() {
    if (this.clouds) {
      this.scene.primitives.remove(this.clouds);
      this.clouds = undefined;
    }
    const n = this.preset.clouds;
    if (!n) return;
    const clouds = new Cesium.CloudCollection({ noiseDetail: 16.0 });
    const points: Cesium.Cartesian3[] = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const lon = -122.95 + rnd() * 1.35;
      const lat = 37.2 + rnd() * 1.25;
      const h = this.preset.cloudBase + rnd() * 600;
      const w = 900 + rnd() * 1600;
      const position = Cesium.Cartesian3.fromDegrees(lon, lat, h);
      points.push(position);
      clouds.add({
        position,
        scale: new Cesium.Cartesian2(w, w * (0.35 + rnd() * 0.25)),
        maximumSize: new Cesium.Cartesian3(30, 20 + rnd() * 10, 18),
        slice: 0.3 + rnd() * 0.3,
        brightness: this.preset.overcast > 0.5 ? 0.75 + rnd() * 0.1 : 1.0,
      });
    }
    withBoundingVolume(clouds, Cesium.BoundingSphere.fromPoints(points), 2600);
    this.clouds = this.scene.primitives.add(clouds);
  }

  /** Per frame: local frame under the camera, and the fog colour for the time of day. */
  update(sinSunElevation: number) {
    const camera = this.scene.camera;
    const carto = Cesium.Cartographic.fromCartesian(camera.positionWC);
    const ground = Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, 0);
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(ground);
    const view = camera.viewMatrix;
    const col = (i: number) => new Cesium.Cartesian3(enu[i * 4], enu[i * 4 + 1], enu[i * 4 + 2]);
    const u = this.u;
    Cesium.Matrix4.multiplyByPoint(view, ground, u.refEC);
    Cesium.Matrix4.multiplyByPointAsVector(view, col(0), u.eastEC);
    Cesium.Matrix4.multiplyByPointAsVector(view, col(1), u.northEC);
    Cesium.Matrix4.multiplyByPointAsVector(view, col(2), u.upEC);
    const d = Cesium.Cartesian3.subtract(ground, ORIGIN, new Cesium.Cartesian3());
    u.offset.x = Cesium.Cartesian3.dot(d, ORIGIN_EAST);
    u.offset.y = Cesium.Cartesian3.dot(d, ORIGIN_NORTH);
    u.camHeight = carto.height + 32; // ellipsoid -> MSL around the Bay
    u.time = (performance.now() - this.start) / 1000;
    // Fog takes the colour of the light: white-grey by day, warm at golden hour, dark at night.
    const day = Cesium.Math.clamp((sinSunElevation + 0.08) / 0.2, 0, 1);
    const warm = Cesium.Math.clamp((0.25 - sinSunElevation) / 0.25, 0, 1) * day;
    const dayCol = [0.8, 0.82, 0.84], warmCol = [0.84, 0.78, 0.72], nightCol = [0.05, 0.06, 0.08];
    const lit = dayCol.map((c, i) => c + (warmCol[i] - c) * warm);
    const c = lit.map((x, i) => nightCol[i] + (x - nightCol[i]) * day);
    u.fogColor = new Cesium.Color(c[0], c[1], c[2], 1);
  }
}

/**
 * Cesium's CloudCollection issues its translucent draw commands without a bounding volume. That is
 * harmless where order-independent translucency is supported (desktop, recent iPhones), but on GPUs
 * without it (e.g. iPad 10th generation) Cesium sorts translucent commands by distance and throws
 * on every frame, so nothing renders. Give the commands a sphere that encloses every cloud.
 */
function withBoundingVolume(clouds: Cesium.CloudCollection, sphere: Cesium.BoundingSphere, cloudRadius: number) {
  const bounds = new Cesium.BoundingSphere(sphere.center, sphere.radius + cloudRadius);
  const c = clouds as unknown as { update(frameState: unknown): void; _colorCommands?: { boundingVolume?: Cesium.BoundingSphere }[] };
  const update = c.update.bind(c);
  c.update = (frameState: unknown) => {
    update(frameState);
    for (const cmd of c._colorCommands ?? []) cmd.boundingVolume ??= bounds;
  };
}
