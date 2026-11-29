/** Ring courses. Positions are lon/lat (degrees) and metres above mean sea level. */
export interface Gate {
  lon: number;
  lat: number;
  alt: number;
  /** True for a gate deliberately under a structure (the terrain check skips it). */
  under?: boolean;
}

export interface Course {
  id: string;
  name: string;
  blurb: string;
  start: { lon: number; lat: number; alt: number; heading: number };
  gates: Gate[];
  /** Gate radius (m). */
  radius: number;
}

export const COURSES: Course[] = [
  {
    id: "golden-gate-run",
    name: "Golden Gate Run",
    blurb: "In from the Pacific, under the bridge, past Alcatraz",
    start: { lon: -122.545, lat: 37.8105, alt: 120, heading: 78 },
    radius: 28,
    gates: [
      { lon: -122.523, lat: 37.8125, alt: 95 },
      { lon: -122.503, lat: 37.8162, alt: 62 },
      { lon: -122.4783, lat: 37.8197, alt: 36, under: true },
      { lon: -122.458, lat: 37.8222, alt: 60 },
      { lon: -122.437, lat: 37.8215, alt: 85 },
      { lon: -122.418, lat: 37.8195, alt: 90 },
      { lon: -122.402, lat: 37.8235, alt: 110 },
      { lon: -122.386, lat: 37.8275, alt: 130 },
    ],
  },
  {
    id: "bay-circuit",
    name: "Bay Circuit",
    blurb: "Alcatraz, Angel Island, Sausalito and over the Golden Gate",
    start: { lon: -122.395, lat: 37.7975, alt: 250, heading: 330 },
    radius: 34,
    gates: [
      { lon: -122.418, lat: 37.818, alt: 240 },
      { lon: -122.438, lat: 37.845, alt: 270 },
      { lon: -122.471, lat: 37.858, alt: 230 },
      { lon: -122.478, lat: 37.838, alt: 260 },
      { lon: -122.4783, lat: 37.8199, alt: 300 },
      { lon: -122.458, lat: 37.811, alt: 210 },
      { lon: -122.425, lat: 37.811, alt: 200 },
    ],
  },
  {
    id: "napa-sprint",
    name: "Napa Valley Sprint",
    blurb: "Low and fast up the valley floor",
    start: { lon: -122.285, lat: 38.305, alt: 170, heading: 325 },
    radius: 30,
    gates: [
      { lon: -122.304, lat: 38.325, alt: 150 },
      { lon: -122.326, lat: 38.35, alt: 150 },
      { lon: -122.349, lat: 38.377, alt: 155 },
      { lon: -122.372, lat: 38.404, alt: 165 },
      { lon: -122.399, lat: 38.432, alt: 175 },
      { lon: -122.426, lat: 38.46, alt: 185 },
    ],
  },
];

const BEST_KEY = "bayflyer.best.";

export function bestTime(id: string): number | undefined {
  try {
    const v = localStorage.getItem(BEST_KEY + id);
    return v ? Number(v) : undefined;
  } catch {
    return undefined;
  }
}

export function saveBest(id: string, seconds: number): boolean {
  const prev = bestTime(id);
  if (prev !== undefined && prev <= seconds) return false;
  try {
    localStorage.setItem(BEST_KEY + id, String(seconds));
  } catch {
    /* ignore */
  }
  return true;
}

export function formatRaceTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`;
}
