import { beforeEach, describe, expect, it } from "vitest";
import { COURSES, bestTime, formatRaceTime, saveBest } from "../src/game/courses";

// Minimal localStorage for the node test environment.
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
};

describe("ring courses", () => {
  beforeEach(() => store.clear());

  it("formats race times as m:ss.s", () => {
    expect(formatRaceTime(0)).toBe("0:00.0");
    expect(formatRaceTime(9.04)).toBe("0:09.0");
    expect(formatRaceTime(83.46)).toBe("1:23.5");
  });

  it("keeps only improving best times", () => {
    expect(bestTime("x")).toBeUndefined();
    expect(saveBest("x", 90)).toBe(true);
    expect(saveBest("x", 95)).toBe(false);
    expect(bestTime("x")).toBe(90);
    expect(saveBest("x", 80)).toBe(true);
    expect(bestTime("x")).toBe(80);
  });

  it("has well-formed courses inside the Bay Area", () => {
    const ids = new Set(COURSES.map((c) => c.id));
    expect(ids.size).toBe(COURSES.length);
    for (const c of COURSES) {
      expect(c.gates.length).toBeGreaterThanOrEqual(5);
      for (const g of [c.start, ...c.gates]) {
        expect(g.lon).toBeGreaterThan(-123.1);
        expect(g.lon).toBeLessThan(-121.5);
        expect(g.lat).toBeGreaterThan(37.1);
        expect(g.lat).toBeLessThan(38.6);
        expect(g.alt).toBeGreaterThan(20);
      }
      // Gates far enough apart to fly between (at least 4 radii).
      for (let i = 1; i < c.gates.length; i++) {
        const a = c.gates[i - 1], b = c.gates[i];
        const d = Math.hypot((b.lon - a.lon) * 88_000, (b.lat - a.lat) * 111_000);
        expect(d).toBeGreaterThan(c.radius * 4);
      }
    }
  });
});
