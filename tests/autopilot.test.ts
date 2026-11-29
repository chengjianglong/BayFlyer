import { describe, expect, it } from "vitest";
import { autopilot, headingDeg } from "../src/flight/autopilot";
import { DEFAULT_PARAMS, type FlightState, step } from "../src/flight/model";
import type { Vec3 } from "../src/vec";

// Flat local frame: x = east, y = north, z = up.
const SKY: Vec3 = [0, 0, 1];
const EAST: Vec3 = [1, 0, 0];
const NORTH: Vec3 = [0, 1, 0];

function fly(target: Parameters<typeof autopilot>[0], seconds: number): FlightState {
  const s: FlightState = { position: [0, 0, 300], forward: NORTH, up: SKY, speed: 60, throttle: 0.5 };
  const dt = 1 / 30;
  for (let t = 0; t < seconds; t += dt) {
    const input = autopilot(target, s, SKY, EAST, NORTH, s.position[2]);
    step(DEFAULT_PARAMS, s, input, SKY, dt);
  }
  return s;
}

describe("autopilot", () => {
  it("captures a new heading and altitude", () => {
    const s = fly({ heading: 120, altitudeMsl: 450, throttle: 0.8 }, 60);
    expect(Math.abs(headingDeg(s, EAST, NORTH) - 120)).toBeLessThan(3);
    expect(Math.abs(s.position[2] - 450)).toBeLessThan(15);
    expect(s.throttle).toBeCloseTo(0.8, 2);
  });

  it("turns the short way across north", () => {
    const s = fly({ heading: 330, altitudeMsl: 300, throttle: 0.5 }, 3);
    const h = headingDeg(s, EAST, NORTH);
    expect(h > 300 || h < 1).toBe(true); // turned left, not all the way round to the right
  });
});
