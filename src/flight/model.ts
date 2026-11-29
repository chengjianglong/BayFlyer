import { type Vec3, add, clamp, cross, deg, dot, normalize, rad, rotate, scale, sub } from "../vec";

/** Tunables for the arcade flight model. SI units (metres, seconds, degrees). */
export interface FlightParams {
  minThrottleSpeed: number; // speed at zero throttle (~70 kt)
  maxThrottleSpeed: number; // speed at full throttle, level (~250 kt)
  stallSpeed: number; // below this the nose drops and we sink (~60 kt)
  fullAuthoritySpeed: number; // controls reach full effect at this speed
  speedResponse: number; // 1/s, how fast speed chases the throttle target
  gravityAlongPath: number; // fraction of g along the flight path
  throttleRate: number; // throttle change per second while held
  pitchRateDeg: number;
  rollRateDeg: number;
  yawRateDeg: number;
  /** Secondary roll from rudder (deg/s per unit yaw): yawing right drops the right wing a little. */
  yawRollCouplingDeg: number;
  autoLevelRate: number; // 1/s, wings return to level with no roll input
}

export const DEFAULT_PARAMS: FlightParams = {
  minThrottleSpeed: 36,
  maxThrottleSpeed: 128,
  stallSpeed: 31,
  fullAuthoritySpeed: 55,
  speedResponse: 0.35,
  gravityAlongPath: 0.6,
  throttleRate: 0.5,
  pitchRateDeg: 55,
  rollRateDeg: 110,
  yawRateDeg: 35,
  yawRollCouplingDeg: 12,
  autoLevelRate: 0.8,
};

/** Stick and throttle input for one step, each axis in [-1, 1]. */
export interface FlightInput {
  throttle: number;
  pitch: number; // + = nose up
  roll: number; // + = right wing down
  yaw: number; // + = nose right
}

export const NO_INPUT: FlightInput = { throttle: 0, pitch: 0, roll: 0, yaw: 0 };

/** Aircraft state. Vectors are in any right-handed Cartesian frame (we use ECEF). */
export interface FlightState {
  position: Vec3;
  forward: Vec3; // unit, nose direction
  up: Vec3; // unit, top of the aircraft, orthogonal to forward
  speed: number; // m/s along the nose
  throttle: number; // [0, 1]
}

export const GRAVITY = 9.81;

export const rightOf = (s: Pick<FlightState, "forward" | "up">): Vec3 => cross(s.forward, s.up);

/** Bank angle in degrees, + = right wing down, range (-180, 180]. */
export function bankDeg(s: Pick<FlightState, "forward" | "up">, sky: Vec3): number {
  return deg(Math.atan2(-dot(rightOf(s), sky), dot(s.up, sky)));
}

/** Flight path angle in degrees, + = climbing. */
export function pitchDeg(s: Pick<FlightState, "forward">, sky: Vec3): number {
  return deg(Math.asin(clamp(dot(s.forward, sky), -1, 1)));
}

/**
 * Advances the state by dt seconds, mutating it. `sky` is the local vertical (unit).
 * Returns the velocity in m/s.
 */
export function step(p: FlightParams, s: FlightState, input: FlightInput, sky: Vec3, dt: number): Vec3 {
  dt = clamp(dt, 0, 0.1);
  const inp = {
    throttle: clamp(input.throttle, -1, 1),
    pitch: clamp(input.pitch, -1, 1),
    roll: clamp(input.roll, -1, 1),
    yaw: clamp(input.yaw, -1, 1),
  };

  // Throttle and speed: dives speed us up, climbs slow us down.
  s.throttle = clamp(s.throttle + inp.throttle * p.throttleRate * dt, 0, 1);
  const target = p.minThrottleSpeed + (p.maxThrottleSpeed - p.minThrottleSpeed) * s.throttle;
  const climbSine = dot(s.forward, sky);
  s.speed += ((target - s.speed) * p.speedResponse - GRAVITY * p.gravityAlongPath * climbSine) * dt;
  s.speed = clamp(s.speed, 0, p.maxThrottleSpeed * 1.4);

  // Control authority grows with airspeed.
  const authority = clamp(s.speed / p.fullAuthoritySpeed, 0.15, 1);
  let pitchRate = inp.pitch * p.pitchRateDeg * authority;
  let rollRate = inp.roll * p.rollRateDeg * authority + inp.yaw * p.yawRollCouplingDeg * authority;
  const yawRate = inp.yaw * p.yawRateDeg * authority;

  const bank = bankDeg(s, sky);
  // Wings level themselves with no roll input (but not while the rudder is held, or the
  // rudder's secondary roll would just be cancelled out).
  if (Math.abs(inp.roll) < 0.05 && Math.abs(inp.yaw) < 0.05) rollRate -= bank * p.autoLevelRate;
  else if (Math.abs(inp.roll) < 0.05) rollRate -= bank * p.autoLevelRate * 0.25;

  // Stall: drop the nose toward ~60 degrees down, scaled by how slow we are.
  const stallDeficit = clamp((p.stallSpeed - s.speed) / p.stallSpeed, 0, 1);
  if (stallDeficit > 0) {
    pitchRate -= clamp(pitchDeg(s, sky) + 60, 0, 90) * 1.5 * stallDeficit;
  }

  // Coordinated turn: omega = g * tan(bank) / v, about the local vertical. Turns right when banked right.
  const turnRate = Math.abs(bank) < 85 ? (GRAVITY * Math.tan(rad(bank))) / Math.max(s.speed, 15) : 0;

  // Body-frame rotations. right = forward x up.
  let fwd = s.forward;
  let up = s.up;
  const right = rightOf(s);
  const pitchA = rad(pitchRate * dt); // about right axis: + raises the nose
  fwd = rotate(fwd, right, pitchA);
  up = rotate(up, right, pitchA);
  up = rotate(up, fwd, rad(rollRate * dt)); // about forward: + drops the right wing
  fwd = rotate(fwd, up, -rad(yawRate * dt)); // about up: - turns the nose right
  fwd = rotate(fwd, sky, -turnRate * dt);
  up = rotate(up, sky, -turnRate * dt);

  // Re-orthonormalise.
  s.forward = normalize(fwd);
  s.up = normalize(sub(up, scale(s.forward, dot(up, s.forward))));

  // Velocity along the nose, plus sink when the wings can't hold us up.
  const velocity = sub(scale(s.forward, s.speed), scale(sky, stallDeficit * 25));
  s.position = add(s.position, scale(velocity, dt));
  return velocity;
}
