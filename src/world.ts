import * as Cesium from "cesium";
import type { QualityProfile } from "./platform";

export interface World {
  viewer: Cesium.Viewer;
  tileset: Cesium.Cesium3DTileset;
}

/** Creates the viewer and streams Google Photorealistic 3D Tiles through Cesium ion. */
export async function createWorld(container: HTMLElement, ionToken: string | undefined, quality: QualityProfile): Promise<World> {
  if (ionToken) Cesium.Ion.defaultAccessToken = ionToken;

  const viewer = new Cesium.Viewer(container, {
    globe: false, // Google tiles include the terrain
    baseLayer: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    skyAtmosphere: new Cesium.SkyAtmosphere(),
    msaaSamples: quality.msaaSamples,
    // ?oit=0 simulates GPUs without order-independent translucency (e.g. iPad 10th gen), for testing.
    orderIndependentTranslucency: new URLSearchParams(location.search).get("oit") !== "0",
    showRenderLoopErrors: false, // handled in main.ts: the flight resumes after a reload
  });

  const scene = viewer.scene;
  scene.screenSpaceCameraController.enableInputs = false; // the game drives the camera
  scene.highDynamicRange = true;
  // Without a globe, the sky only follows the sun if we ask for it.
  scene.atmosphere.dynamicLighting = Cesium.DynamicAtmosphereLightingType.SUNLIGHT;
  scene.postProcessStages.fxaa.enabled = false;
  // Filmic tone curve: deeper contrast and natural highlight roll-off, like a camera.
  scene.postProcessStages.tonemapper = Cesium.Tonemapper.ACES;
  scene.postProcessStages.exposure = 1.15;
  if (new URLSearchParams(location.search).get("ao") === "1") {
    const ao = scene.postProcessStages.ambientOcclusion;
    ao.enabled = true;
    ao.uniforms.intensity = 2.2;
    ao.uniforms.bias = 0.12;
    ao.uniforms.lengthCap = 0.12;
    ao.uniforms.stepSize = 1.6;
    ao.uniforms.blurStepSize = 1.2;
  }
  const frustum = scene.camera.frustum as Cesium.PerspectiveFrustum;
  frustum.fov = Cesium.Math.toRadians(70);
  frustum.near = 0.5;
  viewer.clock.shouldAnimate = false;

  const tileset = await Cesium.createGooglePhotorealistic3DTileset(
    // We use no geocoder at all, which satisfies Google's "Google geocoder only" requirement.
    { onlyUsingWithGoogleGeocoder: true },
    {
      maximumScreenSpaceError: quality.maximumScreenSpaceError,
      // Bounded so long flights stay within a browser tab's memory (much tighter on iPhone/iPad).
      cacheBytes: quality.cacheMB * 1024 * 1024,
      maximumCacheOverflowBytes: quality.cacheOverflowMB * 1024 * 1024,
      dynamicScreenSpaceError: true,
      foveatedScreenSpaceError: true,
      preloadFlightDestinations: true,
      skipLevelOfDetail: false,
    },
  );
  scene.primitives.add(tileset);

  // Soft sun shadows on the aircraft itself. The photogrammetry neither casts nor receives: it has
  // baked shadows from the aerial capture, and receiving produced large shadow-map artefacts.
  viewer.shadows = quality.shadows;
  tileset.shadows = Cesium.ShadowMode.DISABLED;
  const shadowMap = scene.shadowMap;
  shadowMap.softShadows = true;
  shadowMap.size = 4096;
  shadowMap.maximumDistance = 200;
  shadowMap.darkness = 0.45;

  return { viewer, tileset };
}
