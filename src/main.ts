import "./migrateStorage";
import * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";

import { createWorld } from "./world";
import { DEFAULT_PARAMS, type FlightInput, type FlightState, NO_INPUT, pitchDeg, step } from "./flight/model";
import { Aircraft } from "./flight/aircraft";
import { type AutopilotTarget, autopilot } from "./flight/autopilot";
import { FlightCamera } from "./flight/camera";
import { TimeOfDay } from "./env/timeOfDay";
import { PhotoLook } from "./env/look";
import { WEATHER, Weather, type WeatherId } from "./env/weather";
import { CourseRunner } from "./game/courseRunner";
import { COURSES } from "./game/courses";
import { Ships } from "./game/ships";
import { LiveTraffic, trafficEnabled } from "./live/traffic";
import { Controls } from "./input";
import { Hud } from "./ui/hud";
import { Minimap } from "./ui/minimap";
import { TouchControls } from "./ui/touch";
import { qualityProfile } from "./platform";
import { FlightAudio, FlightSynth } from "./audio/flightAudio";
import { type SavedFlight, clearFlight, loadFlight, saveFlight } from "./session";
import { TravelMenu } from "./ui/travel";
import { StartScreen } from "./ui/startScreen";
import { lightingPresets } from "./env/timeOfDay";
import { BAY_BOUNDS, SPAWN_POINTS, type SpawnPoint, ellipsoidToMsl, mslToEllipsoid } from "./geo";
import { type Vec3, add, deg, dot, normalize, scale } from "./vec";

// CesiumJS loads its workers and assets from here (copied by vite-plugin-static-copy).
(window as unknown as { CESIUM_BASE_URL: string }).CESIUM_BASE_URL = new URL("./cesium/", location.href).href;

const MS_TO_KT = 1.943844;
const M_TO_FT = 3.28084;
const RESPAWN_DELAY_S = 2;
const TOKEN_KEY = "bayflyer.ionToken";

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function storedToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}


const toVec = (c: Cesium.Cartesian3): Vec3 => [c.x, c.y, c.z];
const skyAt = (p: Vec3): Vec3 => toVec(Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(new Cesium.Cartesian3(...p)));

/** Local east/north unit vectors at an ECEF position. */
function eastNorth(p: Vec3): { east: Vec3; north: Vec3 } {
  const m = Cesium.Transforms.eastNorthUpToFixedFrame(new Cesium.Cartesian3(...p));
  return {
    east: [m[0], m[1], m[2]],
    north: [m[4], m[5], m[6]],
  };
}

function spawnState(sp: SpawnPoint): FlightState {
  const position = toVec(Cesium.Cartesian3.fromDegrees(sp.lon, sp.lat, mslToEllipsoid(sp.heightMsl)));
  const { east, north } = eastNorth(position);
  const h = Cesium.Math.toRadians(sp.heading);
  return {
    position,
    forward: normalize(add(scale(east, Math.sin(h)), scale(north, Math.cos(h)))),
    up: skyAt(position),
    speed: 60,
    throttle: 0.5,
  };
}

/** First surface hit along a ray (Cesium's Scene.pickFromRay: public at runtime, missing from its types). */
function pickRay(scene: Cesium.Scene, ray: Cesium.Ray, ignore: object[]): { position?: Cesium.Cartesian3 } | undefined {
  return (scene as unknown as { pickFromRay(r: Cesium.Ray, x: object[]): { position?: Cesium.Cartesian3 } | undefined }).pickFromRay(ray, ignore);
}

function outsideBay(carto: Cesium.Cartographic): boolean {
  const lon = Cesium.Math.toDegrees(carto.longitude);
  const lat = Cesium.Math.toDegrees(carto.latitude);
  return lon < BAY_BOUNDS.west || lon > BAY_BOUNDS.east || lat < BAY_BOUNDS.south || lat > BAY_BOUNDS.north;
}

function nearestSpawnName(carto: Cesium.Cartographic): string {
  let best = SPAWN_POINTS[0];
  let bestD = Infinity;
  for (const sp of SPAWN_POINTS) {
    const d = Math.hypot(
      (Cesium.Math.toDegrees(carto.longitude) - sp.lon) * Math.cos(carto.latitude),
      Cesium.Math.toDegrees(carto.latitude) - sp.lat,
    );
    if (d < bestD) [best, bestD] = [sp, d];
  }
  return best.name;
}

const scratchSun = new Cesium.Cartesian3();
const scratchMatrix = new Cesium.Matrix3();
const WARM = new Cesium.Color(1.0, 0.68, 0.45);

/**
 * Drives the scene light from the real sun: intensity fades through dusk, colour warms near the horizon.
 * Returns how dark it is (0 = day, 1 = night) for the aircraft lights.
 */
function updateSunLight(scene: Cesium.Scene, time: Cesium.JulianDate, sky: Vec3, overcast = 0) {
  const inertial = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time, scratchSun);
  const toFixed =
    Cesium.Transforms.computeIcrfToFixedMatrix(time, scratchMatrix) ??
    Cesium.Transforms.computeTemeToPseudoFixedMatrix(time, scratchMatrix);
  const sunDir = Cesium.Cartesian3.normalize(Cesium.Matrix3.multiplyByVector(toFixed, inertial, scratchSun), scratchSun);
  const sinElevation = dot(toVec(sunDir), sky);
  const day = Cesium.Math.clamp((sinElevation + 0.06) / 0.18, 0, 1);
  const warmth = Cesium.Math.clamp((0.35 - sinElevation) / 0.33, 0, 1);
  const light = scene.light as Cesium.SunLight;
  light.intensity = (0.06 + 2.2 * day * day * (3 - 2 * day)) * (1 - 0.55 * overcast);
  light.color = Cesium.Color.lerp(Cesium.Color.WHITE, WARM, warmth, light.color ?? new Cesium.Color());
  return { darkness: 1 - Cesium.Math.clamp((sinElevation + 0.1) / 0.15, 0, 1), sinElevation };
}

const WEATHER_KEY = "bayflyer.weather";
function initialWeather(): WeatherId {
  const fromUrl = params.get("weather") as WeatherId | null;
  if (fromUrl && WEATHER.some((w) => w.id === fromUrl)) return fromUrl;
  try {
    const saved = localStorage.getItem(WEATHER_KEY) as WeatherId | null;
    if (saved && WEATHER.some((w) => w.id === saved)) return saved;
  } catch {
    /* ignore */
  }
  return "clear";
}
function saveWeather(id: WeatherId) {
  try {
    localStorage.setItem(WEATHER_KEY, id);
  } catch {
    /* ignore */
  }
}

const quality = qualityProfile();
const audio = new FlightAudio();
if (quality.touch) document.body.classList.add("touch-ui");

interface StartOptions {
  /** Launch-screen mode: the world loads behind the start panel and the camera orbits the parked aircraft. */
  preview?: boolean;
  hours?: number;
  weather?: WeatherId;
  onPreviewReady?: () => void;
}

/** What the launch screen can do with the live preview. */
interface PreviewController {
  setDestination(index: number): void;
  setTime(hours: number): void;
  setWeather(id: WeatherId): void;
  takeoff(courseId?: string): void;
}

async function start(spawnIndex: number, token: string, resume?: SavedFlight, opts: StartOptions = {}): Promise<PreviewController | undefined> {
  const status = $("start-status");
  status.textContent = "Connecting to Google Photorealistic 3D Tiles…";

  let world;
  try {
    world = await createWorld($("viewer"), token || undefined, quality);
  } catch (err) {
    console.error(err);
    status.textContent = `Could not load the 3D tiles: ${(err as Error).message}. Check the ion token.`;
    ($("start-button") as HTMLButtonElement).disabled = false;
    return undefined;
  }
  const { viewer, tileset } = world;
  const scene = viewer.scene;

  const timeOfDay = new TimeOfDay(viewer, resume?.hours ?? opts.hours ?? Number(params.get("time") ?? 14.5));
  const look = new PhotoLook(tileset);
  if (params.get("water") === "0") look.water = false;
  const weather = new Weather(scene, look);
  weather.set(resume?.weather ?? opts.weather ?? initialWeather());
  status.textContent = "Loading aircraft…";
  const plane = await Aircraft.load(scene, quality.environmentMap);
  const camera = new FlightCamera(scene.camera);
  const controls = new Controls(scene.canvas);
  const hud = new Hud();
  // Ring courses (created below, once teleport/audio helpers exist).
  let courses: CourseRunner;
  // Bay traffic: ferries, container ships and sailboats on scripted routes.
  const ships = new Ships(scene);
  let shipsOn = true;
  try {
    shipsOn = localStorage.getItem("bayflyer.ships") !== "off";
  } catch {
    /* ignore */
  }
  if (shipsOn) void ships.load().catch((e) => console.warn("Ships failed to load", e));
  // Real aircraft around the Bay (ADS-B), unless turned off in Settings. Not in record mode (repeatable renders).
  const traffic = new LiveTraffic(scene);
  if (trafficEnabled() && !new URLSearchParams(location.search).has("record")) traffic.start();
  const minimap = new Minimap($<HTMLCanvasElement>("minimap"), quality.touch);
  let menuOpen = false;
  let minimapInVideo = false;

  let spawn = spawnIndex;
  let state = resume ? structuredClone(resume.state) : spawnState(SPAWN_POINTS[spawn]);
  let crashedAt: number | undefined;
  let groundMsl: number | undefined;
  let frame = 0;
  let ready = false;
  let simTime = 0;

  // Recording mode (?record): the page stops its own render loop and a script steps it one fixed
  // frame at a time, waiting for tiles to stream in, so every captured frame is sharp.
  const recording = params.has("record");
  let fixedDt = 1 / 30;
  let simPaused = false;
  let apTarget: AutopilotTarget | null = null;
  if (recording) viewer.useDefaultRenderLoop = false;

  const respawn = () => {
    state = spawnState(SPAWN_POINTS[spawn]);
    crashedAt = undefined;
    camera.reset();
  };

  /** After a crash, carry on from just above the crash site, level, on the same heading. */
  const recoverFromCrash = () => {
    const carto = Cesium.Cartographic.fromCartesian(new Cesium.Cartesian3(...state.position));
    const { east, north } = eastNorth(state.position);
    const heading = (deg(Math.atan2(dot(state.forward, east), dot(state.forward, north))) + 360) % 360;
    const ground = Math.max(groundMsl ?? 0, 0);
    state = spawnState({
      name: "recovery",
      lon: Cesium.Math.toDegrees(carto.longitude),
      lat: Cesium.Math.toDegrees(carto.latitude),
      heightMsl: ground + 300,
      heading,
    });
    groundMsl = undefined;
    crashedAt = undefined;
    camera.reset();
  };

  /** The only way a flight ends: the player chooses to. */
  const endFlight = () => {
    clearFlight();
    location.href = location.pathname; // back to the start screen, without ?autostart
  };

  const teleport = (sp: SpawnPoint, speed = 60, throttle = 0.5) => {
    state = spawnState(sp);
    state.speed = speed;
    state.throttle = throttle;
    crashedAt = undefined;
    camera.reset();
    minimap.resetTrail();
  };

  courses = new CourseRunner(scene, {
    teleport: (s) => {
      teleport({ name: "course", lon: s.lon, lat: s.lat, heightMsl: s.alt, heading: s.heading }, 75, 0.65);
      camera.mode = "chase";
      plane.cockpitView = false;
      minimap.resetTrail();
    },
    sound: (kind) => audio.chime(kind),
  });

  // Camera views: chase, cockpit and photo orbit. The CAM button shows the current view, and a
  // short banner announces each change.
  const VIEW_LABEL = { chase: "CHASE", cockpit: "COCKPIT", orbit: "PHOTO" } as const;
  const VIEW_TOAST = {
    chase: "Chase camera",
    cockpit: "Cockpit view",
    orbit: quality.touch ? "Photo orbit · drag to look around, pinch to zoom" : "Photo orbit",
  } as const;
  let toastTimer: number | undefined;
  const setView = (mode: "chase" | "cockpit" | "orbit") => {
    camera.mode = mode;
    plane.cockpitView = mode === "cockpit";
    if (mode === "orbit") camera.orbit.autoRotate = true;
    camera.reset();
    const btn = document.querySelector<HTMLButtonElement>('[data-action="camera"]');
    if (btn) btn.textContent = VIEW_LABEL[mode];
    const toast = $("view-toast");
    toast.textContent = VIEW_TOAST[mode];
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2200);
  };
  controls.on("KeyC", () => setView(camera.mode === "cockpit" ? "chase" : "cockpit"));
  const cycleCamera = () => {
    const order = ["chase", "cockpit", "orbit"] as const;
    setView(order[(order.indexOf(camera.mode) + 1) % order.length]);
  };
  controls.on("KeyP", () => setView(camera.mode === "orbit" ? "chase" : "orbit"));

  // Photo orbit by touch: drag on the open view to look around the aircraft, pinch to zoom.
  {
    const pts = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const canvas = scene.canvas;
    canvas.addEventListener("pointerdown", (e) => {
      if (camera.mode !== "orbit" || e.pointerType === "mouse") return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      camera.orbit.autoRotate = false;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const prev = pts.get(e.pointerId);
      if (!prev || camera.mode !== "orbit") return;
      const cur = { x: e.clientX, y: e.clientY };
      pts.set(e.pointerId, cur);
      if (pts.size === 1) {
        camera.orbit.yaw = (camera.orbit.yaw - (cur.x - prev.x) * 0.35 + 360) % 360;
        camera.orbit.pitch = Math.max(-15, Math.min(80, camera.orbit.pitch + (cur.y - prev.y) * 0.25));
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) camera.orbit.distance = Math.max(7, Math.min(70, camera.orbit.distance * (pinch / d)));
        pinch = d;
      }
    });
    const up = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = 0;
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
  }
  if (params.get("camera") === "orbit") camera.mode = "orbit";
  controls.on("KeyT", () => (timeOfDay.hours += 0.5));
  controls.on("KeyG", () => (timeOfDay.hours -= 0.5));
  controls.on("KeyR", respawn);
  controls.on("KeyN", () => {
    spawn = (spawn + 1) % SPAWN_POINTS.length;
    respawn();
    minimap.resetTrail();
  });
  const travel = new TravelMenu(
    $("travel"),
    (i) => {
      spawn = i;
      respawn();
      minimap.resetTrail();
    },
    (open) => (menuOpen = open),
  );
  controls.on("KeyM", () => travel.toggle());
  {
    // Challenges column in the travel menu.
    const col = document.createElement("section");
    col.innerHTML = "<h3>Challenges</h3>";
    for (const c of COURSES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "challenge";
      b.textContent = c.name;
      b.addEventListener("click", () => {
        travel.setOpen(false);
        void courses.start(c);
      });
      col.append(b);
    }
    $("travel").querySelector(".travel-regions")!.append(col);
  }
  // Pause menu: stop flying at any moment, friendly and reversible.
  let pauseOpen = false;
  const pauseMenu = $("pause-menu");
  const showConfirm = (on: boolean) => {
    (pauseMenu.querySelector(".pause-main") as HTMLElement).hidden = on;
    (pauseMenu.querySelector(".pause-confirm") as HTMLElement).hidden = !on;
  };
  const setPaused = (open: boolean, confirmEnd = false) => {
    if (open && travel.open) travel.setOpen(false);
    pauseOpen = open;
    pauseMenu.hidden = !open;
    $("pause-restart").hidden = !courses.course;
    $("pause-quit").hidden = !courses.course;
    showConfirm(open && confirmEnd);
    if (open && document.pointerLockElement) document.exitPointerLock();
    if (open) ($(confirmEnd ? "pause-end-no" : "pause-resume") as HTMLButtonElement).focus();
  };
  $("pause-button").addEventListener("click", () => setPaused(true));
  $("pause-resume").addEventListener("click", () => setPaused(false));
  $("pause-restart").addEventListener("click", () => {
    setPaused(false);
    if (courses.course) void courses.start(courses.course);
  });
  $("pause-quit").addEventListener("click", () => {
    setPaused(false);
    courses.stop();
  });
  $("pause-travel").addEventListener("click", () => {
    setPaused(false);
    travel.setOpen(true);
  });
  $("pause-end").addEventListener("click", () => showConfirm(true));
  $("pause-end-no").addEventListener("click", () => setPaused(false));
  $("pause-end-yes").addEventListener("click", () => endFlight());
  pauseMenu.addEventListener("click", (e) => e.target === pauseMenu && setPaused(false));
  controls.on("KeyX", () => setPaused(true, true));

  // Sound on/off: U, the touch SND button, or the pause menu. Remembered between sessions.
  const soundLabel = () => {
    $("pause-sound").textContent = `Sound: ${audio.muted ? "off" : "on"}`;
    document.querySelector('[data-action="sound"]')?.classList.toggle("off", audio.muted);
  };
  const toggleSound = () => {
    audio.muted = !audio.muted;
    void audio.start();
    soundLabel();
  };
  soundLabel();
  controls.on("KeyU", toggleSound);

  // Weather: F, or the pause menu, cycles Clear -> Hazy -> Marine layer -> Overcast.
  const weatherLabel = () => ($("pause-weather").textContent = `Weather: ${weather.current.label}`);
  const cycleWeather = () => {
    const w = weather.next();
    saveWeather(w.id);
    weatherLabel();
    const toast = $("view-toast");
    toast.textContent = `Weather: ${w.label}`;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 2200);
  };
  weatherLabel();
  controls.on("KeyF", cycleWeather);
  $("pause-weather").addEventListener("click", cycleWeather);
  $("pause-sound").addEventListener("click", toggleSound);
  $("end-flight").addEventListener("click", () => setPaused(true, true));
  if (resume) {
    camera.mode = resume.camera;
    plane.cockpitView = resume.camera === "cockpit";
  }

  // If rendering ever fails (e.g. the browser drops the GPU context after a long flight), reload:
  // the saved flight resumes right where it was.
  scene.renderError.addEventListener((_scene, error) => {
    console.error("Render error, resuming flight after reload:", error);
    saveFlight({ state, spawn, hours: timeOfDay.hours, camera: camera.mode });
    $("start").hidden = false;
    $("start-status").textContent = "Graphics hiccup — resuming your flight…";
    setTimeout(() => location.reload(), 1200);
  });
  // Esc: close the travel menu, close the pause menu, or pause.
  controls.on("Escape", () => {
    if (travel.open) travel.setOpen(false);
    else setPaused(!pauseOpen);
  });
  controls.on("KeyZ", () => minimap.toggleZoom());
  $("minimap").addEventListener("click", () => minimap.toggleZoom());

  // Touch controls for iPhone and iPad.
  const touch = quality.touch
    ? new TouchControls($("touch-controls"), {
        pause: () => setPaused(true),
        sound: toggleSound,
        camera: cycleCamera,
        travel: () => travel.toggle(),
        later: () => (timeOfDay.hours += 1),
        earlier: () => (timeOfDay.hours -= 1),
      })
    : undefined;
  touch?.setThrottleLever(state.throttle, true);
  let helpOpen = false;
  if (touch) touch.onHelpToggle = (open) => (helpOpen = open);

  // Hold the plane still until the city around the spawn point has streamed in.
  plane.update(state, NO_INPUT, 0, 0, 0, true);
  camera.update(state, skyAt(state.position), 1);
  status.textContent = "Streaming the Bay Area…";
  // Launch screen: park the aircraft at the destination and orbit it slowly.
  const preview = !!opts.preview;
  if (preview) {
    camera.mode = "orbit";
    Object.assign(camera.orbit, { yaw: 150, pitch: 14, distance: 18, autoRotate: true });
    // The orbiting camera never stops turning, and by default Cesium skips tile requests while the
    // view is moving: the city would never load behind the launch panel.
    tileset.cullRequestsWhileMoving = false;
  }
  let previewAnnounced = false;
  const begin = () => {
    if (preview && !ready) {
      if (!previewAnnounced) opts.onPreviewReady?.();
      previewAnnounced = true;
      return;
    }
    enterFlight();
  };
  const enterFlight = () => {
    if (ready) return;
    ready = true;
    $("start").hidden = true;
    document.body.classList.add("flying");
    if (!recording) {
      hud.show();
      minimap.show();
      $("pause-button").hidden = false;
      touch?.show();
    }
  };
  const removeLoaded = tileset.initialTilesLoaded.addEventListener(() => {
    removeLoaded();
    begin();
  });
  setTimeout(begin, 12000);

  let last = performance.now();
  scene.preUpdate.addEventListener(() => {
    const now = performance.now();
    const wallDt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const dt = recording ? (simPaused ? 0 : fixedDt) : menuOpen || helpOpen || pauseOpen ? 0 : wallDt;
    simTime += dt;
    frame++;

    const sky = skyAt(state.position);
    const sun = updateSunLight(scene, viewer.clock.currentTime, sky, weather.current.overcast);
    look.update(scene, sun.sinElevation, sun.darkness);
    ships.update(dt, simTime);
    traffic.update(new Cesium.Cartesian3(...state.position));
    weather.update(sun.sinElevation);
    let input: FlightInput = controls.read();
    if (touch) {
      const t = touch.read();
      input.pitch += t.pitch;
      input.roll += t.roll;
      input.yaw += touch.yaw;
      // Hands off the stick: level the nose as well as the wings (the keyboard's quick taps do this
      // naturally; a thumb tends to leave the nose up or down).
      if (!touch.steering && Math.abs(input.pitch) < 0.05) {
        input.pitch += Math.max(-0.35, Math.min(0.35, -pitchDeg(state, sky) * 0.05));
      }
      // The touch throttle is a lever (absolute position): steer the throttle toward it.
      if (touch.throttleTarget !== undefined) {
        input.throttle += Math.max(-1, Math.min(1, (touch.throttleTarget - state.throttle) * 6));
      }
    }
    if (apTarget) {
      const { east, north } = eastNorth(state.position);
      const alt = ellipsoidToMsl(Cesium.Cartographic.fromCartesian(new Cesium.Cartesian3(...state.position)).height);
      input = autopilot(apTarget, state, sky, east, north, alt);
    }

    if (dt === 0) {
      // Paused (recording, waiting for tiles): keep everything where it is.
    } else if (ready && crashedAt === undefined) {
      step(DEFAULT_PARAMS, state, input, sky, dt);

      // Collision against the photogrammetry, with two rays from the aircraft:
      //  - straight down, to find the surface beneath it (under the Golden Gate that's the water,
      //    not the bridge deck above);
      //  - along the flight path, to catch towers, cliffs and buildings just ahead.
      const carto = Cesium.Cartographic.fromCartesian(new Cesium.Cartesian3(...state.position));
      const ignore: object[] = [plane.model, ...courses.primitives, ...ships.primitives, ...traffic.primitives];
      let hitAhead = false;
      if (frame % 2 === 0) {
        const origin = new Cesium.Cartesian3(...add(state.position, scale(sky, 1.5)));
        const down = pickRay(scene, new Cesium.Ray(origin, new Cesium.Cartesian3(...scale(sky, -1))), ignore);
        groundMsl = down?.position ? ellipsoidToMsl(Cesium.Cartographic.fromCartesian(down.position).height) : undefined;
        const lookAhead = Math.max(state.speed * 0.15, 6);
        const ahead = pickRay(scene, new Cesium.Ray(new Cesium.Cartesian3(...state.position), new Cesium.Cartesian3(...state.forward)), ignore);
        hitAhead = !!ahead?.position && Cesium.Cartesian3.distance(ahead.position, new Cesium.Cartesian3(...state.position)) < lookAhead;
      }
      const altMsl = ellipsoidToMsl(carto.height);
      // The model origin sits ~1.3 m above the bottom of the wheels; the sea surface is at 0 m.
      const surface = Math.max(groundMsl ?? -Infinity, 0);
      if (hitAhead || altMsl < surface + 1.4) {
        crashedAt = simTime;
        courses.crashed();
      }
    } else if (crashedAt !== undefined && simTime - crashedAt > RESPAWN_DELAY_S) {
      recoverFromCrash();
    }

    // Save the flight every second so a reload resumes it.
    if (!recording && ready && crashedAt === undefined && Math.floor(simTime) !== Math.floor(simTime - dt)) {
      saveFlight({ state, spawn, hours: timeOfDay.hours, camera: camera.mode, weather: weather.current.id });
    }

    plane.update(state, crashedAt === undefined ? input : NO_INPUT, dt, simTime, sun.darkness, crashedAt === undefined);
    if (ready && crashedAt === undefined && dt > 0) courses.update(state.position);
    if (!recording) {
      audio.update({
        rpm: plane.engineRpm,
        throttle: state.throttle,
        speed: crashedAt === undefined ? state.speed : 0,
        stalling: ready && state.speed < DEFAULT_PARAMS.stallSpeed,
        crashed: crashedAt !== undefined,
        cockpit: camera.mode === "cockpit",
        paused: !ready || menuOpen || helpOpen || pauseOpen,
        time: simTime,
      });
    }
    camera.update(state, sky, dt);

    const carto = Cesium.Cartographic.fromCartesian(new Cesium.Cartesian3(...state.position));
    const { east, north } = eastNorth(state.position);
    const heading = (deg(Math.atan2(dot(state.forward, east), dot(state.forward, north))) + 360) % 360;
    const warning =
      crashedAt !== undefined
        ? "CRASHED — recovering above the crash site…"
        : state.speed < DEFAULT_PARAMS.stallSpeed
          ? "STALL"
          : groundMsl !== undefined && ellipsoidToMsl(carto.height) - groundMsl < 60 && dot(state.forward, sky) < -0.1
            ? "PULL UP"
            : outsideBay(carto)
              ? "Leaving the Bay Area — press M to travel"
              : "";
    if ((!recording || minimapInVideo) && ready) {
      minimap.traffic = traffic.dots;
      minimap.draw(Cesium.Math.toDegrees(carto.longitude), Cesium.Math.toDegrees(carto.latitude), heading, simTime);
    }
    hud.update({
      speedKt: state.speed * MS_TO_KT,
      altFt: ellipsoidToMsl(carto.height) * M_TO_FT,
      heading,
      throttlePct: state.throttle * 100,
      time: timeOfDay.label(),
      spawn: nearestSpawnName(carto),
      warning,
    });
  });

  // Hooks for automated checks and the browser console.
  Object.assign(window, {
    bayflyer: {
      viewer,
      tileset,
      timeOfDay,
      look,
      weather,
      courses,
      ships,
      traffic,
      /** Highest surface (MSL) at each [lon, lat], from the 3D tiles. */
      async surfaceMsl(points: [number, number][]) {
        const carts = points.map(([lon, lat]) => Cesium.Cartographic.fromDegrees(lon, lat));
        const out = await scene.sampleHeightMostDetailed(carts, [plane.model, ...courses.primitives]);
        return out.map((c) => (c?.height === undefined ? null : Math.round(ellipsoidToMsl(c.height))));
      },
      coursesData: COURSES,
      startCourse: (id: string) => {
        const c = COURSES.find((x) => x.id === id);
        if (c) void courses.start(c);
      },
      quality,
      audio,
      camera,
      aircraft: plane,
      teleport,
      spawnPoints: SPAWN_POINTS,
      /** Recording: show the in-flight UI (HUD, minimap, Pause, touch controls) in captured frames. */
      showUi(on = true) {
        if (!on) return;
        hud.show();
        minimap.show();
        minimapInVideo = true;
        $("pause-button").hidden = false;
        touch?.show();
      },
      /** Per-frame aircraft state, for rendering a matching soundtrack offline. */
      telemetry() {
        return {
          rpm: plane.engineRpm,
          throttle: state.throttle,
          speed: crashedAt === undefined ? state.speed : 0,
          stalling: ready && state.speed < DEFAULT_PARAMS.stallSpeed,
          crashed: crashedAt !== undefined,
          cockpit: camera.mode === "cockpit",
          paused: pauseOpen,
          ready,
        };
      },
      /** Recording: show the minimap in the captured frames. */
      showMinimap(on: boolean) {
        minimapInVideo = on;
        $("minimap").hidden = !on;
        if (on) minimap.resetTrail();
      },
      /** Highest surface (MSL, from the 3D tiles) along a path from a point, sampled every stepM. */
      async terrainProfile(lon: number, lat: number, heading: number, distM = 4000, stepM = 200) {
        const start = Cesium.Cartesian3.fromDegrees(lon, lat, 0);
        const { east, north } = eastNorth(toVec(start));
        const h = Cesium.Math.toRadians(heading);
        const dir = add(scale(east, Math.sin(h)), scale(north, Math.cos(h)));
        const points: Cesium.Cartographic[] = [];
        for (let d = 0; d <= distM; d += stepM) {
          points.push(Cesium.Cartographic.fromCartesian(new Cesium.Cartesian3(...add(toVec(start), scale(dir, d)))));
        }
        const sampled = await scene.sampleHeightMostDetailed(points, [plane.model]);
        return sampled.map((c) => (c?.height === undefined ? null : Math.round(ellipsoidToMsl(c.height))));
      },
      set autopilot(t: AutopilotTarget | null) {
        apTarget = t;
      },
      setCameraMode(mode: "chase" | "cockpit" | "orbit") {
        camera.mode = mode;
        plane.cockpitView = mode === "cockpit";
        camera.reset();
        const btn = document.querySelector<HTMLButtonElement>('[data-action="camera"]');
        if (btn) btn.textContent = ({ chase: "CHASE", cockpit: "COCKPIT", orbit: "PHOTO" } as const)[mode];
      },
      caption(title: string, subtitle = "", opacity = 1) {
        $("caption-title").textContent = title;
        $("caption-sub").textContent = subtitle;
        $("caption").style.opacity = String(opacity);
      },
      titleCard(opacity: number) {
        $("title-card").style.opacity = String(opacity);
      },
      fade(opacity: number) {
        $("fade").style.opacity = String(opacity);
      },
      /**
       * Recording: advance the simulation by dt and render, then keep rendering (simulation paused)
       * until the visible tiles have loaded or maxWaitMs passes. Returns how long it waited.
       */
      async frame(dt = 1 / 30, maxWaitMs = 4000) {
        fixedDt = dt;
        simPaused = false;
        viewer.render();
        simPaused = true;
        const t0 = performance.now();
        while (performance.now() - t0 < maxWaitMs) {
          await new Promise((r) => setTimeout(r, 15));
          viewer.render();
          if (tileset.tilesLoaded) break;
        }
        // Two more renders so post-processing and the environment map settle.
        viewer.render();
        viewer.render();
        return performance.now() - t0;
      },
      get state() {
        return state;
      },
      get crashed() {
        return crashedAt !== undefined;
      },
      get previewing() {
        return preview && !ready;
      },
      get paused() {
        return pauseOpen;
      },
      get ready() {
        return ready;
      },
    },
  });

  return {
    setDestination(index: number) {
      if (ready) return;
      spawn = index;
      state = spawnState(SPAWN_POINTS[spawn]);
      camera.reset();
    },
    setTime(hours: number) {
      timeOfDay.hours = hours;
    },
    setWeather(id: WeatherId) {
      weather.set(id);
      saveWeather(id);
    },
    takeoff(courseId?: string) {
      if (ready) return;
      // Fresh start at the chosen destination, from behind the aircraft.
      state = spawnState(SPAWN_POINTS[spawn]);
      camera.mode = "chase";
      camera.orbit.autoRotate = false;
      tileset.cullRequestsWhileMoving = true;
      plane.cockpitView = false;
      camera.reset();
      touch?.setThrottleLever(state.throttle, true);
      minimap.resetTrail();
      enterFlight();
      const course = COURSES.find((c) => c.id === courseId);
      if (course) void courses.start(course);
    },
  };
}

function setupStartScreen() {
  const token = storedToken() || import.meta.env.VITE_CESIUM_ION_TOKEN || "";
  const initialSpawn = Math.min(Math.max(Number(params.get("spawn") ?? 0), 0), SPAWN_POINTS.length - 1);

  // A flight in progress survives reloads: pick it straight back up.
  const saved = params.has("record") || params.has("autostart") ? undefined : loadFlight();
  if (saved) {
    document.body.classList.add("resuming");
    $("start-status").textContent = "Resuming your flight…";
    void start(saved.spawn, token, saved);
    return;
  }
  // Scripted runs (tests, video recording) skip the launch screen, unless a recording asks for it.
  if (params.has("autostart") || (params.has("record") && !params.has("launch"))) {
    void start(initialSpawn, token);
    return;
  }

  // The launch screen, with the live Bay Area behind it.
  const initialHours = params.has("time") ? Number(params.get("time")) : lightingPresets().golden;
  let controller: PreviewController | undefined;
  let takeoffRequested = false;
  const screen = new StartScreen({
    initialSpawn,
    initialHours,
    touch: quality.touch,
    onDestination: (i) => controller?.setDestination(i),
    onTime: (h) => controller?.setTime(h),
    initialWeather: initialWeather(),
    onWeather: (id) => controller?.setWeather(id),
    onTakeoff: () => {
      void audio.start(); // inside the tap/click: browsers only allow sound after a user gesture
      clearFlight();
      if (controller) controller.takeoff(screen.selectedCourse);
      else {
        takeoffRequested = true;
        screen.setStatus("Taking off as soon as the Bay Area has loaded…", false);
      }
    },
  });
  screen.setStatus("Loading the Bay Area…", true);
  void start(initialSpawn, token, undefined, {
    preview: true,
    hours: initialHours,
    onPreviewReady: () => screen.setStatus("Ready for takeoff", true),
  }).then((c) => {
    controller = c;
    if (!c) return;
    // Apply anything picked while the world was loading.
    c.setDestination(screen.selectedSpawn);
    c.setTime(screen.selectedHours);
    c.setWeather(screen.selectedWeather);
    if (takeoffRequested) c.takeoff(screen.selectedCourse);
    else screen.setStatus("Streaming the Bay Area…", true);
  });
}

// Tooling (offline soundtrack rendering for videos) uses the same synth as the game.
Object.assign(window, { BayFlyerSynth: FlightSynth });

setupStartScreen();
