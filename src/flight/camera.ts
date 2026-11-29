import * as Cesium from "cesium";
import type { FlightState } from "./model";
import spec from "./aircraftSpec.json";
import { type Vec3, add, cross, dot, lerp, normalize, rotate, scale, sub } from "../vec";

export type CameraMode = "chase" | "cockpit" | "orbit";

/** Smoothed chase camera, or a fixed cockpit view, written straight onto the Cesium camera. */
export class FlightCamera {
  mode: CameraMode = "chase";
  /** Orbit (photo) camera: angles relative to the aircraft heading, in degrees, and distance in metres. */
  orbit = { yaw: 150, pitch: 12, distance: 16, autoRotate: true };
  /** Chase camera only: keep this point (e.g. a searched address) in frame, with the aircraft in front of it. */
  lookAt: Vec3 | undefined;
  private pos: Vec3 | undefined;
  private camUp: Vec3 | undefined;
  private aim: Vec3 | undefined;

  constructor(private readonly camera: Cesium.Camera) {}

  reset() {
    this.pos = undefined;
    this.camUp = undefined;
    this.aim = undefined;
  }

  update(s: FlightState, sky: Vec3, dt: number) {
    let position: Vec3;
    let direction: Vec3;
    let up: Vec3;

    if (this.mode === "orbit") {
      if (this.orbit.autoRotate) this.orbit.yaw = (this.orbit.yaw + dt * 8) % 360;
      const level = normalize(sub(s.forward, scale(sky, dot(s.forward, sky))));
      const yaw = (this.orbit.yaw * Math.PI) / 180;
      const pitch = (this.orbit.pitch * Math.PI) / 180;
      const horiz = rotate(level, sky, -yaw);
      const out = add(scale(horiz, Math.cos(pitch)), scale(sky, Math.sin(pitch)));
      position = add(s.position, scale(out, this.orbit.distance));
      direction = scale(out, -1);
      up = sky;
      this.reset();
    } else if (this.mode === "cockpit") {
      // Pilot's eye point in the left seat.
      const [ef, el, eu] = spec.pilotEye;
      position = add(add(add(s.position, scale(s.forward, ef)), scale(s.up, eu)), scale(cross(s.up, s.forward), el));
      direction = s.forward;
      up = s.up;
      this.reset();
    } else if (this.lookAt) {
      // Watching a point: stand outside the aircraft's circle around it, above and behind, and look
      // across the aircraft at the point.
      const toT = sub(this.lookAt, s.position);
      const horiz = normalize(sub(toT, scale(sky, dot(toT, sky))));
      const desired = add(add(s.position, scale(horiz, -42)), scale(sky, 20));
      const k = 1 - Math.exp(-dt * 3);
      this.pos = this.pos ? lerp(this.pos, desired, k) : desired;
      this.aim = this.aim ? lerp(this.aim, this.lookAt, 1 - Math.exp(-dt * 2)) : this.lookAt;
      position = this.pos;
      direction = normalize(sub(this.aim, position));
      up = sky;
      this.camUp = sky;
    } else {
      this.aim = undefined;
      const desired = add(add(s.position, scale(s.forward, -17)), scale(s.up, 4));
      const desiredUp = normalize(lerp(sky, s.up, 0.55));
      const k = 1 - Math.exp(-dt * 7);
      this.pos = this.pos ? lerp(this.pos, desired, k) : desired;
      this.camUp = this.camUp ? normalize(lerp(this.camUp, desiredUp, 1 - Math.exp(-dt * 4))) : desiredUp;
      position = this.pos;
      direction = normalize(sub(add(s.position, scale(s.forward, 22)), position));
      up = this.camUp;
    }

    const right = normalize(cross(direction, up));
    up = cross(right, direction);
    const c = this.camera;
    c.position = new Cesium.Cartesian3(...position);
    c.direction = new Cesium.Cartesian3(...direction);
    c.up = new Cesium.Cartesian3(...up);
    c.right = new Cesium.Cartesian3(...right);
  }
}
