import * as Cesium from "cesium";
import spec from "./aircraftSpec.json";
import type { FlightInput, FlightState } from "./model";
import { type Vec3, add, cross, scale } from "../vec";

/** Maximum control surface deflections (degrees). */
const DEFLECTION = { aileron: 20, elevator: 24, rudder: 22 };
/** Above this RPM the blades are drawn as a motion-blurred disc. */
const BLUR_RPM = 500;

function glowImage(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.75)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.18)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return c;
}

interface Glow {
  billboard: Cesium.Billboard;
  body: Vec3;
  size: number;
  flash?: (t: number) => boolean;
}

/** The player's aircraft: glTF model, animated control surfaces and propeller, and lights. */
export class Aircraft {
  private readonly matrix = new Cesium.Matrix4();
  private readonly rot = new Cesium.Matrix3();
  private readonly nodes = new Map<string, { node: Cesium.ModelNode; original: Cesium.Matrix4 }>();
  private deflect = { roll: 0, pitch: 0, yaw: 0 };
  private propAngle = 0;
  private rpm = 2300;

  /** Propeller RPM (drives the engine sound). */
  get engineRpm(): number {
    return this.rpm;
  }
  private readonly glows: Glow[] = [];

  private constructor(
    readonly model: Cesium.Model,
    private readonly billboards: Cesium.BillboardCollection,
  ) {}

  static async load(scene: Cesium.Scene, environmentMap = true): Promise<Aircraft> {
    const model = await Cesium.Model.fromGltfAsync({
      url: spec.model,
      shadows: Cesium.ShadowMode.ENABLED,
      // Reflections come from a live environment map of the sky around the plane.
      environmentMapOptions: {
        enabled: environmentMap,
        maximumPositionEpsilon: 2000,
        maximumSecondsDifference: 300,
        // The environment map holds only sky; stand in for light bounced up from the Bay and the
        // land below, which keeps the undersides from going black.
        groundColor: Cesium.Color.fromCssColorString("#6f7a72"),
        groundAlbedo: 0.6,
        brightness: 1.25,
      },
    });
    scene.primitives.add(model);
    const billboards = scene.primitives.add(new Cesium.BillboardCollection({ scene }));
    const aircraft = new Aircraft(model, billboards);
    await new Promise<void>((resolve) => {
      if (model.ready) resolve();
      else model.readyEvent.addEventListener(() => resolve());
    });
    aircraft.init();
    return aircraft;
  }

  private init() {
    for (const name of ["AileronL", "AileronR", "Elevator", "Rudder", "Propeller", "PropBlades", "PropDisc", "StrobeL", "StrobeR", "Beacon", "Pilot"]) {
      const node = this.model.getNode(name);
      if (node) this.nodes.set(name, { node, original: Cesium.Matrix4.clone(node.originalMatrix) });
    }
    const image = glowImage();
    const L = spec.lights;
    const add = (body: number[], color: Cesium.Color, size: number, flash?: (t: number) => boolean) => {
      const billboard = this.billboards.add({
        image,
        color,
        sizeInMeters: true,
        width: size,
        height: size,
        position: Cesium.Cartesian3.ZERO,
      });
      this.glows.push({ billboard, body: body as Vec3, size, flash });
    };
    const strobe = (t: number) => t % 1.1 < 0.05 || (t % 1.1 > 0.13 && t % 1.1 < 0.18);
    add(L.navLeft, new Cesium.Color(1, 0.1, 0.05, 1), 1.6);
    add(L.navRight, new Cesium.Color(0.1, 1, 0.3, 1), 1.6);
    add(L.navTail, new Cesium.Color(1, 1, 0.95, 1), 1.2);
    const strobeColor = new Cesium.Color(1, 1, 1, 0.8);
    add([L.navLeft[0] - 0.12, L.navLeft[1], L.navLeft[2]], strobeColor, 2.2, strobe);
    add([L.navRight[0] - 0.12, L.navRight[1], L.navRight[2]], strobeColor, 2.2, strobe);
    add(L.beacon, new Cesium.Color(1, 0.12, 0.05, 1), 3, (t) => (t + 0.4) % 1.3 < 0.12);
  }

  /** Hides the pilot (whose head would block the view) when the camera is in the cockpit. */
  set cockpitView(v: boolean) {
    this.showNode("Pilot", !v);
  }

  set visible(v: boolean) {
    this.model.show = v;
    this.billboards.show = v;
  }

  /** Model matrix columns: forward, left, up (body frame x/y/z), translation. */
  private updateMatrix(s: FlightState) {
    const left = cross(s.up, s.forward);
    const r = this.rot;
    Cesium.Matrix3.setColumn(r, 0, new Cesium.Cartesian3(...s.forward), r);
    Cesium.Matrix3.setColumn(r, 1, new Cesium.Cartesian3(...left), r);
    Cesium.Matrix3.setColumn(r, 2, new Cesium.Cartesian3(...s.up), r);
    Cesium.Matrix4.fromRotationTranslation(r, new Cesium.Cartesian3(...s.position), this.matrix);
    this.model.modelMatrix = this.matrix;
    return left;
  }

  private rotateNode(name: string, axis: number[], angleRad: number) {
    const entry = this.nodes.get(name);
    if (!entry) return;
    const q = Cesium.Quaternion.fromAxisAngle(new Cesium.Cartesian3(axis[0], axis[1], axis[2]), angleRad);
    const local = Cesium.Matrix4.fromRotation(Cesium.Matrix3.fromQuaternion(q));
    entry.node.matrix = Cesium.Matrix4.multiply(entry.original, local, new Cesium.Matrix4());
  }

  private showNode(name: string, show: boolean) {
    const entry = this.nodes.get(name);
    if (entry) entry.node.show = show;
  }

  /**
   * @param darkness 0 in daylight .. 1 at night (scales the light glows)
   * @param engineOn false after a crash: the propeller winds down
   */
  update(s: FlightState, input: FlightInput, dt: number, timeS: number, darkness: number, engineOn: boolean) {
    const left = this.updateMatrix(s);

    // Sky reflections and ambient light fade with the daylight (the dynamic environment map alone
    // keeps the paint too bright at night).
    const ibl = 0.06 + 0.94 * (1 - darkness);
    this.model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(ibl, ibl);

    // Control surfaces follow the stick with a little lag, like real hydraulic-free linkages.
    const k = 1 - Math.exp(-dt * 12);
    this.deflect.roll += (Math.max(-1, Math.min(1, input.roll)) - this.deflect.roll) * k;
    this.deflect.pitch += (Math.max(-1, Math.min(1, input.pitch)) - this.deflect.pitch) * k;
    this.deflect.yaw += (Math.max(-1, Math.min(1, input.yaw)) - this.deflect.yaw) * k;
    const rad = Cesium.Math.toRadians;
    const S = spec.surfaces;
    // Positive angles move the trailing edge down (ailerons/elevator) or right (rudder).
    this.rotateNode("AileronL", S.AileronL.axis, rad(this.deflect.roll * DEFLECTION.aileron));
    this.rotateNode("AileronR", S.AileronR.axis, rad(-this.deflect.roll * DEFLECTION.aileron));
    this.rotateNode("Elevator", S.Elevator.axis, rad(-this.deflect.pitch * DEFLECTION.elevator));
    this.rotateNode("Rudder", S.Rudder.axis, rad(this.deflect.yaw * DEFLECTION.rudder));

    // Propeller: 1000-2700 RPM with throttle; spins down after a crash.
    const targetRpm = engineOn ? 1000 + 1700 * s.throttle : 0;
    this.rpm += (targetRpm - this.rpm) * (1 - Math.exp(-dt * (engineOn ? 2 : 0.8)));
    const blurred = this.rpm > BLUR_RPM;
    // When blurred, turn the disc slowly so the smear pattern drifts like a camera's rolling shutter.
    this.propAngle += (blurred ? 0.6 : (this.rpm / 60) * Math.PI * 2) * dt;
    this.rotateNode("Propeller", spec.propAxis, -this.propAngle);
    this.showNode("PropBlades", !blurred);
    this.showNode("PropDisc", blurred);

    // Lights.
    const strobeOn = timeS % 1.1 < 0.05 || (timeS % 1.1 > 0.13 && timeS % 1.1 < 0.18);
    this.showNode("StrobeL", strobeOn);
    this.showNode("StrobeR", strobeOn);
    this.showNode("Beacon", (timeS + 0.4) % 1.3 < 0.12);
    for (const g of this.glows) {
      const on = g.flash ? g.flash(timeS) : true;
      const world = add(add(add(s.position, scale(s.forward, g.body[0])), scale(left, g.body[1])), scale(s.up, g.body[2]));
      g.billboard.position = new Cesium.Cartesian3(...world);
      g.billboard.show = on && darkness > 0.05;
      const size = g.size * (0.35 + 0.65 * darkness);
      g.billboard.width = size;
      g.billboard.height = size;
    }
  }
}
