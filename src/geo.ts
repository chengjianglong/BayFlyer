export type Region = "San Francisco" | "North Bay" | "East Bay" | "Peninsula & Coast" | "South Bay";

export interface SpawnPoint {
  name: string;
  region?: Region;
  lon: number;
  lat: number;
  /** Metres above mean sea level. Chosen to clear the terrain ahead (see scripts/check-destinations.mjs). */
  heightMsl: number;
  /** Compass heading in degrees, 0 = north, 90 = east. */
  heading: number;
}

export const GOOGLE_PHOTOREALISTIC_ASSET_ID = 2275207;

/** Rough EGM96 geoid undulation around the Bay (m): MSL = ellipsoid height + 32. */
export const GEOID_UNDULATION = -32;
export const mslToEllipsoid = (msl: number) => msl + GEOID_UNDULATION;
export const ellipsoidToMsl = (h: number) => h - GEOID_UNDULATION;

/** Bounding box of the play space: the nine-county Bay Area plus the coast (degrees). */
export const BAY_BOUNDS = { west: -123.15, south: 37.05, east: -121.5, north: 38.6 };

export const REGIONS: Region[] = ["San Francisco", "North Bay", "East Bay", "Peninsula & Coast", "South Bay"];

/** Destinations across the Bay Area. Index 0 is the default start. */
export const SPAWN_POINTS: SpawnPoint[] = [
  // San Francisco
  { name: "Golden Gate", region: "San Francisco", lon: -122.505, lat: 37.813, heightMsl: 250, heading: 75 },
  { name: "Alcatraz", region: "San Francisco", lon: -122.44, lat: 37.815, heightMsl: 250, heading: 120 },
  { name: "Downtown SF", region: "San Francisco", lon: -122.395, lat: 37.765, heightMsl: 450, heading: 20 },
  { name: "Bay Bridge", region: "San Francisco", lon: -122.36, lat: 37.798, heightMsl: 300, heading: 230 },
  { name: "Ocean Beach", region: "San Francisco", lon: -122.53, lat: 37.73, heightMsl: 250, heading: 10 },
  // North Bay
  { name: "Sausalito", region: "North Bay", lon: -122.49, lat: 37.865, heightMsl: 250, heading: 90 },
  { name: "Mt. Tamalpais", region: "North Bay", lon: -122.65, lat: 37.89, heightMsl: 1000, heading: 45 },
  { name: "Point Reyes", region: "North Bay", lon: -122.95, lat: 38.04, heightMsl: 400, heading: 230 },
  { name: "Richmond–San Rafael Bridge", region: "North Bay", lon: -122.38, lat: 37.93, heightMsl: 220, heading: 275 },
  { name: "Sonoma Valley", region: "North Bay", lon: -122.46, lat: 38.25, heightMsl: 700, heading: 340 },
  { name: "Napa Valley", region: "North Bay", lon: -122.3, lat: 38.32, heightMsl: 700, heading: 325 },
  // East Bay
  { name: "Oakland", region: "East Bay", lon: -122.26, lat: 37.8, heightMsl: 400, heading: 270 },
  { name: "Berkeley", region: "East Bay", lon: -122.33, lat: 37.86, heightMsl: 350, heading: 350 },
  { name: "Carquinez Bridge", region: "East Bay", lon: -122.28, lat: 38.06, heightMsl: 250, heading: 85 },
  { name: "Mt. Diablo", region: "East Bay", lon: -122.0, lat: 37.86, heightMsl: 1450, heading: 75 },
  { name: "Livermore Valley", region: "East Bay", lon: -121.8, lat: 37.68, heightMsl: 700, heading: 90 },
  // Peninsula & Coast
  { name: "SFO Approach", region: "Peninsula & Coast", lon: -122.33, lat: 37.58, heightMsl: 450, heading: 300 },
  { name: "San Mateo Bridge", region: "Peninsula & Coast", lon: -122.27, lat: 37.575, heightMsl: 220, heading: 75 },
  { name: "Half Moon Bay", region: "Peninsula & Coast", lon: -122.5, lat: 37.45, heightMsl: 350, heading: 330 },
  { name: "Stanford", region: "Peninsula & Coast", lon: -122.17, lat: 37.45, heightMsl: 450, heading: 160 },
  // South Bay
  { name: "Dumbarton Bridge", region: "South Bay", lon: -122.17, lat: 37.495, heightMsl: 220, heading: 70 },
  { name: "Silicon Valley", region: "South Bay", lon: -122.06, lat: 37.42, heightMsl: 450, heading: 110 },
  { name: "Downtown San Jose", region: "South Bay", lon: -121.89, lat: 37.3, heightMsl: 500, heading: 0 },
];
