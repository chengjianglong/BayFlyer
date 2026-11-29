export interface SpawnPoint {
  name: string;
  lon: number;
  lat: number;
  /** Metres above mean sea level. */
  heightMsl: number;
  /** Compass heading in degrees, 0 = north, 90 = east. */
  heading: number;
}

/** Cesium ion asset ID for Google Photorealistic 3D Tiles. */
export const GOOGLE_PHOTOREALISTIC_ASSET_ID = 2275207;

/** Rough EGM96 geoid undulation around the Bay (m): MSL = ellipsoid height + 32. */
export const GEOID_UNDULATION = -32;
export const mslToEllipsoid = (msl: number) => msl + GEOID_UNDULATION;
export const ellipsoidToMsl = (h: number) => h - GEOID_UNDULATION;

/** Bounding box of the Bay Area play space (degrees). */
export const BAY_BOUNDS = { west: -122.7, south: 37.2, east: -121.8, north: 38.1 };

export const SPAWN_POINTS: SpawnPoint[] = [
  { name: "Golden Gate", lon: -122.505, lat: 37.813, heightMsl: 250, heading: 75 },
  { name: "Alcatraz", lon: -122.44, lat: 37.815, heightMsl: 200, heading: 120 },
  { name: "Bay Bridge", lon: -122.36, lat: 37.798, heightMsl: 300, heading: 230 },
  { name: "SFO Approach", lon: -122.33, lat: 37.58, heightMsl: 450, heading: 300 },
  { name: "Oakland", lon: -122.26, lat: 37.8, heightMsl: 400, heading: 270 },
  { name: "Downtown SF", lon: -122.395, lat: 37.77, heightMsl: 350, heading: 20 },
];
