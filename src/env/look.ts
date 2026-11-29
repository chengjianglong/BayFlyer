import * as Cesium from "cesium";

/**
 * Photographic look for the Google photogrammetry, as one custom shader on the tileset:
 *  - Water: the Bay and ocean are found by height (near sea level), flatness and colour, then shaded
 *    with wind waves, a Fresnel reflection of the sky and the sun's glint.
 *  - Aerial perspective: distance haze toward the horizon colour, warmer toward a low sun.
 *  - Time of day: the (unlit) imagery is tinted for golden hour and night.
 * Per-frame uniforms describe the local frame under the camera in eye coordinates, which keeps the
 * maths precise far from the Earth's centre.
 */
export class PhotoLook {
  readonly shader: Cesium.CustomShader;
  private readonly start = performance.now();

  constructor(tileset: Cesium.Cesium3DTileset) {
    const v3 = () => ({ type: Cesium.UniformType.VEC3, value: new Cesium.Cartesian3() });
    this.shader = new Cesium.CustomShader({
      lightingModel: Cesium.LightingModel.UNLIT,
      uniforms: {
        u_time: { type: Cesium.UniformType.FLOAT, value: 0 },
        u_refEC: v3(), // point on the ellipsoid under the camera
        u_upEC: v3(),
        u_eastEC: v3(),
        u_northEC: v3(),
        u_zenith: v3(), // sky colours (linear) for reflections and haze
        u_horizon: v3(),
        u_sunColor: v3(),
        u_geoid: { type: Cesium.UniformType.FLOAT, value: -32 },
        u_hazeDistance: { type: Cesium.UniformType.FLOAT, value: 38000 },
        u_water: { type: Cesium.UniformType.FLOAT, value: 1 },
        u_sunStrength: { type: Cesium.UniformType.FLOAT, value: 1 },
      },
      fragmentShaderText: /* glsl */ `
        // Value noise with analytic derivatives (after Inigo Quilez). Returns (value, d/dx, d/dy).
        float hash2(vec2 p) {
          p = mod(p, 289.0);
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        vec3 noised(vec2 x) {
          vec2 i = floor(x);
          vec2 f = fract(x);
          vec2 u = f * f * (3.0 - 2.0 * f);
          vec2 du = 6.0 * f * (1.0 - f);
          float a = hash2(i), b = hash2(i + vec2(1.0, 0.0)), c = hash2(i + vec2(0.0, 1.0)), d = hash2(i + vec2(1.0, 1.0));
          return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
                      du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
        }

        // Wind-driven chop: five octaves of drifting noise, each rotated, each faded out once its
        // wavelength is under a few pixels (footprint = metres per pixel). Returns the surface slope.
        vec2 waveSlope(vec2 p, float t, float footprint) {
          vec2 slope = vec2(0.0);
          float lens[5] = float[5](70.0, 26.0, 10.0, 4.0, 1.6);
          float steep[5] = float[5](0.07, 0.06, 0.05, 0.04, 0.03);
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          vec2 wind = vec2(0.9, 0.44);
          for (int i = 0; i < 5; i++) {
            float l = lens[i];
            float w = smoothstep(l * 0.35, l * 0.08, footprint);
            vec2 q = p / l + wind * t * (1.2 / sqrt(l));
            slope += noised(q).yz * steep[i] * w;
            p = rot * p;
            slope = rot * slope;
          }
          return slope;
        }

        vec3 skyColor(vec3 dirEC, vec3 upEC, vec3 sunEC) {
          float h = clamp(dot(dirEC, upEC), 0.0, 1.0);
          vec3 sky = mix(u_horizon, u_zenith, pow(h, 0.45));
          float sunGlow = pow(max(dot(dirEC, sunEC), 0.0), 8.0);
          return sky + u_sunColor * sunGlow * 0.35 * u_sunStrength;
        }

        void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
          vec3 pEC = fsInput.attributes.positionEC;
          vec3 color = material.diffuse;
          vec3 upEC = normalize(u_upEC);
          vec3 sunEC = normalize(czm_sunDirectionEC);
          vec3 viewDir = normalize(pEC); // camera -> fragment
          float dist = length(pEC);

          // Local height above the ellipsoid, with the Earth's curvature drop added back.
          vec3 d = pEC - u_refEC;
          float along = dot(d, upEC);
          vec2 horiz = vec2(dot(d, normalize(u_eastEC)), dot(d, normalize(u_northEC)));
          float height = along + dot(horiz, horiz) / (2.0 * 6371000.0);
          float msl = height - u_geoid;

          // Sun elevation at this point (the photogrammetry has no normals of its own).
          float sunUp = dot(upEC, sunEC);
          float day = smoothstep(-0.10, 0.07, sunUp);
          float golden = smoothstep(0.25, 0.03, sunUp) * smoothstep(-0.08, 0.02, sunUp);
          vec3 tint = mix(vec3(0.045, 0.06, 0.12), vec3(1.0), day);
          tint *= mix(vec3(1.0), vec3(1.18, 0.86, 0.62), golden);

          // ---- Water detection: near sea level, geometrically flat, and water-coloured. ----
          // Guard the degenerate case: normalize(0) is NaN on Apple GPUs (black dots on iPhone/iPad).
          vec3 nRaw = cross(dFdx(pEC), dFdy(pEC));
          float nLen = length(nRaw);
          vec3 n = nLen > 1e-10 ? nRaw / nLen : upEC;
          // Loose: at tile seams the screen-space normal tilts, and a strict test leaves dark dashes.
          float flatness = smoothstep(0.75, 0.92, abs(dot(n, upEC)));
          float level = smoothstep(9.0, 4.0, msl) * smoothstep(-14.0, -8.0, msl);
          float blueish = smoothstep(-0.01, 0.04, color.b - color.r) * smoothstep(-0.06, 0.0, color.b - color.g * 0.8);
          // Offshore, Google's tiles show the seafloor (tens of metres down, tinted lavender), not a
          // sea surface: anything clearly below sea level is under water, whatever its shape or colour.
          float submerged = smoothstep(-2.0, -6.0, msl);
          float waterMask = max(level * flatness * blueish, submerged) * u_water;

          vec3 land = color * tint;
          vec3 result = land;
          if (waterMask > 0.001) {
            // Wave normal; detail below the pixel footprint fades out (no shimmer or moire).
            float footprint = max(max(length(dFdx(horiz)), length(dFdy(horiz))), 1e-3);
            vec2 slope = waveSlope(horiz, u_time, footprint);
            vec3 eastEC = normalize(u_eastEC), northEC = normalize(u_northEC);
            vec3 nW = normalize(upEC - slope.x * eastEC - slope.y * northEC);

            vec3 toEye = -viewDir;
            float ndv = max(dot(nW, toEye), 0.0);
            float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
            vec3 refl = reflect(viewDir, nW);
            vec3 skyRefl = skyColor(refl, upEC, sunEC);
            // Real water reflects a slightly desaturated sky (spray, ripples); this also keeps saturated
            // blue from drifting toward purple under the filmic tone curve.
            float skyLuma = dot(skyRefl, vec3(0.2126, 0.7152, 0.0722));
            skyRefl = mix(vec3(skyLuma), skyRefl, 0.7) * vec3(0.94, 1.0, 1.0);

            // Sun glint: sharp nearby, spreading into a broad sheen with distance (unresolved waves
            // act like roughness). Only when the sun is up.
            float rs = clamp(dot(refl, sunEC), 0.0, 1.0);
            float spread = clamp(footprint / 6.0, 0.0, 1.0);
            float core = mix(1200.0, 90.0, spread);
            float glint = (pow(rs, core) * mix(5.0, 0.9, spread) + pow(rs, 24.0) * 0.12) * smoothstep(-0.02, 0.05, sunUp);

            // Body colour: the imagery's own water (keeps silt and shallows), darkened and deepened.
            // A consistent deep-water colour, keeping a little of the imagery's variation (silt, shallows)
            // but not its patchwork of capture dates and exposures.
            float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
            vec3 chroma = color / max(luma, 1e-3);
            vec3 deep = vec3(0.014, 0.046, 0.05); // blue-green, like the Bay and the open Pacific
            vec3 body = mix(deep, deep * chroma * 0.9 * (0.7 + 0.6 * clamp(luma / 0.1, 0.0, 1.5)), 0.25 * (1.0 - submerged)) * tint;
            vec3 water = mix(body, skyRefl, fresnel) + u_sunColor * glint * u_sunStrength;
            result = mix(land, water, waterMask);
          }

          // ---- Aerial perspective. ----
          float haze = (1.0 - exp(-dist / u_hazeDistance)) * 0.7;
          float towardSun = pow(max(dot(viewDir, sunEC), 0.0), 6.0);
          vec3 hazeColor = mix(u_horizon, u_zenith, 0.25) + u_sunColor * towardSun * 0.2;
          result = mix(result, hazeColor, haze);

          material.diffuse = result;
        }
      `,
    });
    tileset.customShader = this.shader;
  }

  /** Weather: haze distance (m) and how much direct sun gets through (0 overcast .. 1 clear). */
  setWeather(hazeDistance: number, sunStrength: number) {
    this.shader.setUniform("u_hazeDistance", hazeDistance);
    this.shader.setUniform("u_sunStrength", sunStrength);
  }

  set water(on: boolean) {
    this.shader.setUniform("u_water", on ? 1 : 0);
  }

  /**
   * Per frame: the local frame under the camera, sky colours from the sun's elevation, and time.
   * @param sinSunElevation sine of the sun's elevation at the camera
   */
  update(scene: Cesium.Scene, sinSunElevation: number, darkness = 0) {
    // Hairline cracks between photogrammetry tiles show whatever is behind the map. Make that a
    // deep-water colour (and hide the star field) in daylight, so cracks vanish into the Bay.
    const daylight = 1 - darkness;
    scene.backgroundColor = new Cesium.Color(0.035 * daylight + 0.005, 0.075 * daylight + 0.006, 0.09 * daylight + 0.012, 1);
    if (scene.skyBox) scene.skyBox.show = darkness > 0.35;
    const camera = scene.camera;
    const carto = Cesium.Cartographic.fromCartesian(camera.positionWC);
    const groundWC = Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, 0);
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(groundWC);
    const view = camera.viewMatrix;
    const toEC = (v: Cesium.Cartesian3) => Cesium.Matrix4.multiplyByPointAsVector(view, v, new Cesium.Cartesian3());
    const col = (i: number) => new Cesium.Cartesian3(enu[i * 4], enu[i * 4 + 1], enu[i * 4 + 2]);

    this.shader.setUniform("u_time", (performance.now() - this.start) / 1000);
    this.shader.setUniform("u_refEC", Cesium.Matrix4.multiplyByPoint(view, groundWC, new Cesium.Cartesian3()));
    this.shader.setUniform("u_eastEC", toEC(col(0)));
    this.shader.setUniform("u_northEC", toEC(col(1)));
    this.shader.setUniform("u_upEC", toEC(col(2)));

    // Sky colours (linear RGB) through the day: midday -> golden hour -> night.
    const s = sinSunElevation;
    const day = Cesium.Math.clamp((s + 0.1) / 0.17, 0, 1);
    const warm = Cesium.Math.clamp((0.3 - s) / 0.27, 0, 1) * Cesium.Math.clamp((s + 0.12) / 0.12, 0, 1);
    const mix3 = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
    const night = { zenith: [0.004, 0.006, 0.014], horizon: [0.012, 0.016, 0.03], sun: [0, 0, 0] };
    const noon = { zenith: [0.16, 0.32, 0.68], horizon: [0.52, 0.64, 0.8], sun: [1.0, 0.96, 0.9] };
    const dusk = { zenith: [0.13, 0.19, 0.36], horizon: [0.6, 0.42, 0.3], sun: [1.0, 0.62, 0.32] };
    const lit = {
      zenith: mix3(noon.zenith, dusk.zenith, warm),
      horizon: mix3(noon.horizon, dusk.horizon, warm),
      sun: mix3(noon.sun, dusk.sun, warm),
    };
    const z = mix3(night.zenith, lit.zenith, day);
    const h = mix3(night.horizon, lit.horizon, day);
    const sun = mix3(night.sun, lit.sun, day);
    this.shader.setUniform("u_zenith", new Cesium.Cartesian3(z[0], z[1], z[2]));
    this.shader.setUniform("u_horizon", new Cesium.Cartesian3(h[0], h[1], h[2]));
    this.shader.setUniform("u_sunColor", new Cesium.Cartesian3(sun[0], sun[1], sun[2]));
  }
}
