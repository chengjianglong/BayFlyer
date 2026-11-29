import { describe, expect, it } from "vitest";
import {
  ORBIT_RADIUS,
  circleHeading,
  clearanceSamples,
  destination,
  formatDistance,
  mergeResults,
  nominatimLabel,
  offsetMetres,
  orbitAltitude,
  parseCoordinates,
  rankPlaces,
  shortLabel,
} from "../src/game/address";

describe("address search helpers", () => {
  it("parses typed coordinates (lat, lon)", () => {
    expect(parseCoordinates("37.8024, -122.4058")).toMatchObject({ lat: 37.8024, lon: -122.4058 });
    expect(parseCoordinates("37.8024 -122.4058")).toMatchObject({ lat: 37.8024, lon: -122.4058 });
    expect(parseCoordinates("742 Valencia St")).toBeUndefined();
    expect(parseCoordinates("95, 200")).toBeUndefined();
  });

  it("ranks Bay Area results first, otherwise keeps the geocoder's order", () => {
    const portland = { label: "Main St, Portland", lon: -122.67, lat: 45.52 };
    const sf = { label: "Main St, San Francisco", lon: -122.39, lat: 37.79 };
    const sj = { label: "Main St, San Jose", lon: -121.89, lat: 37.33 };
    expect(rankPlaces([portland, sf, sj])).toEqual([sf, sj, portland]);
    expect(rankPlaces([sf, { ...sf, lon: -122.38 }, sj])).toEqual([sf, sj]);
  });

  it("merges geocoders: ion first for street addresses, OpenStreetMap first for named places, no whole cities", () => {
    const city = { label: "San Francisco, CA", lon: -122.42, lat: 37.77, sizeM: 14800 };
    const ionAddr = { label: "742 Valencia St, San Francisco, CA", lon: -122.4218, lat: 37.761, sizeM: 1100 };
    const osmPalace = { label: "Palace of Fine Arts, 3301 Lyon Street, San Francisco, California", lon: -122.4484, lat: 37.8029 };
    const osmAddr = { label: "742 Valencia Street, San Francisco, California", lon: -122.4218, lat: 37.761 };
    expect(mergeResults("Palace of Fine Arts, San Francisco", [city], [osmPalace])).toEqual([osmPalace]);
    expect(mergeResults("742 Valencia St, SF", [ionAddr], [osmAddr])[0]).toBe(ionAddr);
    expect(mergeResults("Golden Gate Park", [ionAddr], [osmPalace])[0]).toBe(osmPalace);
    expect(mergeResults("San Francisco", [city], [])).toEqual([city]);
  });

  it("builds short labels from OpenStreetMap rows", () => {
    expect(
      nominatimLabel({
        display_name: "long",
        name: "Palace of Fine Arts",
        address: { house_number: "3301", road: "Lyon Street", city: "San Francisco", state: "California" },
      }),
    ).toBe("Palace of Fine Arts, 3301 Lyon Street, San Francisco, California");
    expect(nominatimLabel({ display_name: "x", name: "", address: { house_number: "742", road: "Valencia Street", city: "San Francisco" } })).toBe(
      "742 Valencia Street, San Francisco",
    );
  });

  it("shortens labels and formats distances", () => {
    expect(shortLabel("742 Valencia St, San Francisco, CA 94110")).toBe("742 Valencia St, San Francisco");
    expect(formatDistance(432)).toBe("430 m");
    expect(formatDistance(1530)).toBe("1.5 km");
    expect(formatDistance(23_400)).toBe("23 km");
  });

  it("converts between offsets and positions consistently", () => {
    const o = { lon: -122.42, lat: 37.76 };
    const p = destination(o, 60, 1000);
    const off = offsetMetres(o, p);
    expect(Math.hypot(off.east, off.north)).toBeCloseTo(1000, 0);
    expect((Math.atan2(off.east, off.north) * 180) / Math.PI).toBeCloseTo(60, 1);
  });
});

describe("circling guidance", () => {
  const bearingTo = (e: number, n: number) => ((Math.atan2(-e, -n) * 180) / Math.PI + 360) % 360;
  const diff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

  it("heads straight for the address from far away", () => {
    for (const [e, n] of [[5000, 0], [0, -8000], [-3000, 4000]]) {
      expect(diff(circleHeading(e, n), bearingTo(e, n))).toBeLessThan(15);
    }
  });

  it("follows the circle counter-clockwise (address on the left) when on it", () => {
    expect(circleHeading(ORBIT_RADIUS, 0)).toBeCloseTo(0, 5); // east of it: fly north
    expect(circleHeading(0, ORBIT_RADIUS)).toBeCloseTo(270, 5); // north of it: fly west
  });

  it("converges onto the circle when flown as a kinematic path", () => {
    let [e, n] = [-4000, -2500];
    const v = 50, dt = 0.5, maxTurn = 8 * dt; // deg per step
    let hdg = 90;
    const radii: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const want = circleHeading(e, n);
      const d = ((want - hdg + 540) % 360) - 180;
      hdg = (hdg + Math.max(-maxTurn, Math.min(maxTurn, d)) + 360) % 360;
      e += v * dt * Math.sin((hdg * Math.PI) / 180);
      n += v * dt * Math.cos((hdg * Math.PI) / 180);
      if (i > 600) radii.push(Math.hypot(e, n));
    }
    expect(Math.min(...radii)).toBeGreaterThan(ORBIT_RADIUS * 0.75);
    expect(Math.max(...radii)).toBeLessThan(ORBIT_RADIUS * 1.25);
  });

  it("samples the orbit and approach, and circles above everything sampled", () => {
    const pts = clearanceSamples({ label: "x", lon: -122.4, lat: 37.79 }, 45, 1500);
    expect(pts.length).toBeGreaterThan(60);
    expect(orbitAltitude(10, 326)).toBe(456); // downtown SF: clears Salesforce Tower
    expect(orbitAltitude(20, 40)).toBe(320);
    expect(orbitAltitude(-5, 0)).toBe(295);
  });
});
