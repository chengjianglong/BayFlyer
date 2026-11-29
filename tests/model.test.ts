import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, type FlightInput, type FlightState, NO_INPUT, bankDeg, pitchDeg, step } from "../src/flight/model";
import { type Vec3, rad, rotate } from "../src/vec";
import { SPAWN_POINTS, BAY_BOUNDS, ellipsoidToMsl, mslToEllipsoid } from "../src/geo";

// Local test frame: x = east, y = north, z = up (sky).
const SKY: Vec3 = [0, 0, 1];
const level = (): FlightState => ({ position: [0, 0, 1000], forward: [0, 1, 0], up: [0, 0, 1], speed: 60, throttle: 0.5 });

function simulate(s: FlightState, input: FlightInput, seconds: number) {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) step(DEFAULT_PARAMS, s, input, SKY, dt);
}

describe("arcade flight model", () => {
  it("reaches max speed at full throttle and holds level", () => {
    const s = level();
    s.throttle = 1;
    simulate(s, NO_INPUT, 30);
    expect(s.speed).toBeGreaterThan(DEFAULT_PARAMS.maxThrottleSpeed * 0.95);
    expect(Math.abs(pitchDeg(s, SKY))).toBeLessThan(1);
  });

  it("levels its wings with no roll input", () => {
    const s = level();
    s.up = rotate(s.up, s.forward, rad(45));
    expect(bankDeg(s, SKY)).toBeCloseTo(45, 3);
    simulate(s, NO_INPUT, 8);
    expect(Math.abs(bankDeg(s, SKY))).toBeLessThan(3);
  });

  it("turns right when banked right", () => {
    const s = level();
    simulate(s, { ...NO_INPUT, roll: 1 }, 0.4);
    expect(bankDeg(s, SKY)).toBeGreaterThan(20);
    simulate(s, NO_INPUT, 0.5);
    expect(s.forward[0]).toBeGreaterThan(0.02); // nose swung from north toward east
  });

  it("pitches the nose up with positive pitch input", () => {
    const s = level();
    simulate(s, { ...NO_INPUT, pitch: 1 }, 0.3);
    expect(pitchDeg(s, SKY)).toBeGreaterThan(5);
    expect(s.position[2]).toBeGreaterThan(1000);
  });

  it("drops the nose and sinks when stalled", () => {
    const s = level();
    s.speed = 15;
    s.throttle = 0;
    s.forward = rotate(s.forward, [1, 0, 0], rad(30)); // nose 30 deg up (about east axis)
    s.up = rotate(s.up, [1, 0, 0], rad(30));
    const v = step(DEFAULT_PARAMS, s, NO_INPUT, SKY, 1 / 60);
    expect(v[2]).toBeLessThan(15 * Math.sin(rad(30)));
    simulate(s, NO_INPUT, 1.5);
    expect(pitchDeg(s, SKY)).toBeLessThan(0);
  });

  it("yaws the nose right with right rudder, with a little secondary roll", () => {
    const s = level();
    simulate(s, { ...NO_INPUT, yaw: 1 }, 1.5);
    // Forward started due north (+y); right rudder swings it toward east (+x).
    const heading = (Math.atan2(s.forward[0], s.forward[1]) * 180) / Math.PI;
    expect(heading).toBeGreaterThan(30);
    expect(bankDeg(s, SKY)).toBeGreaterThan(2);
    expect(bankDeg(s, SKY)).toBeLessThan(35);
  });

  it("yaws left with left rudder", () => {
    const s = level();
    simulate(s, { ...NO_INPUT, yaw: -1 }, 1.0);
    expect(s.forward[0]).toBeLessThan(-0.3);
  });

  it("keeps forward and up orthonormal through aggressive manoeuvres", () => {
    const s = level();
    simulate(s, { throttle: 1, pitch: 1, roll: 0.7, yaw: -0.5 }, 20);
    const dotFU = s.forward[0] * s.up[0] + s.forward[1] * s.up[1] + s.forward[2] * s.up[2];
    expect(Math.abs(dotFU)).toBeLessThan(1e-9);
    expect(Math.hypot(...s.forward)).toBeCloseTo(1, 9);
  });
});

describe("geography", () => {
  it("round-trips MSL and ellipsoid heights", () => {
    expect(ellipsoidToMsl(mslToEllipsoid(250))).toBe(250);
  });
  it("keeps all spawn points inside the Bay bounds", () => {
    for (const p of SPAWN_POINTS) {
      expect(p.lon).toBeGreaterThan(BAY_BOUNDS.west);
      expect(p.lon).toBeLessThan(BAY_BOUNDS.east);
      expect(p.lat).toBeGreaterThan(BAY_BOUNDS.south);
      expect(p.lat).toBeLessThan(BAY_BOUNDS.north);
    }
  });
});
