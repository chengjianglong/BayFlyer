import type { FlightState } from "./flight/model";
import type { CameraMode } from "./flight/camera";

/** A flight in progress, saved so a page reload (or a lost graphics context) resumes it. */
export interface SavedFlight {
  state: FlightState;
  spawn: number;
  hours: number;
  camera: CameraMode;
  savedAt: number;
}

const KEY = "flybay.flight";
/** Older saves are ignored: the player has clearly moved on. */
const MAX_AGE_MS = 30 * 60 * 1000;

export function saveFlight(flight: Omit<SavedFlight, "savedAt">) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...flight, savedAt: Date.now() }));
  } catch {
    /* storage unavailable (private mode, quota): resuming just won't happen */
  }
}

export function loadFlight(): SavedFlight | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return undefined;
    const f = JSON.parse(raw) as SavedFlight;
    const valid =
      Date.now() - f.savedAt < MAX_AGE_MS &&
      Array.isArray(f.state?.position) &&
      f.state.position.length === 3 &&
      f.state.position.every(Number.isFinite);
    return valid ? f : undefined;
  } catch {
    return undefined;
  }
}

export function clearFlight() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
