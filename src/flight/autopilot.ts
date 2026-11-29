import { type FlightInput, type FlightState, bankDeg, pitchDeg } from "./model";
import { type Vec3, clamp, deg, dot } from "../vec";

/** Target for the autopilot. Heading in compass degrees, altitude in metres MSL. */
export interface AutopilotTarget {
  heading: number;
  altitudeMsl: number;
  throttle: number; // [0, 1]
  maxBankDeg?: number;
}

const wrap180 = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

/** Compass heading of the aircraft's nose, given the local east and north unit vectors. */
export function headingDeg(s: FlightState, east: Vec3, north: Vec3): number {
  return (deg(Math.atan2(dot(s.forward, east), dot(s.forward, north))) + 360) % 360;
}

/**
 * Simple heading/altitude/throttle hold that produces stick inputs, so the aircraft (and its
 * control surfaces) move exactly as if a pilot were flying. Used for scripted flights and videos.
 */
export function autopilot(
  t: AutopilotTarget,
  s: FlightState,
  sky: Vec3,
  east: Vec3,
  north: Vec3,
  altitudeMsl: number,
): FlightInput {
  const maxBank = t.maxBankDeg ?? 30;
  const headingError = wrap180(t.heading - headingDeg(s, east, north));
  const desiredBank = clamp(headingError * 1.5, -maxBank, maxBank);
  const roll = clamp((desiredBank - bankDeg(s, sky)) * 0.04, -1, 1);

  const desiredClimb = clamp((t.altitudeMsl - altitudeMsl) * 0.06, -8, 8); // flight path angle, deg
  const pitch = clamp((desiredClimb - pitchDeg(s, sky)) * 0.08, -1, 1);

  const throttle = clamp((t.throttle - s.throttle) * 4, -1, 1);
  return { throttle, pitch, roll, yaw: 0 };
}
