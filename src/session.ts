import type { FlightState } from "./flight/model";
import type { CameraMode } from "./flight/camera";
import { Capacitor } from "@capacitor/core";

/**
 * In the browser a flight resumes within the tab session. In the installed iOS/iPadOS app, iOS may
 * close the app in the background, so the flight is kept in persistent storage instead.
 */
const store = (): Storage => (Capacitor.isNativePlatform() ? localStorage : sessionStorage);

/** A flight in progress, saved so a page reload (or a lost graphics context) resumes it. */
export interface SavedFlight {
  state: FlightState;
  spawn: number;
  hours: number;
  camera: CameraMode;
  weather?: import("./env/weather").WeatherId;
  /** The address being flown to, if any, and whether the autopilot is circling it. */
  place?: import("./game/address").PlaceTarget;
  circling?: boolean;
  savedAt: number;
}

const KEY = "bayflyer.flight";
/** Older saves are ignored: the player has clearly moved on. */
const MAX_AGE_MS = 30 * 60 * 1000;

export function saveFlight(flight: Omit<SavedFlight, "savedAt">) {
  try {
    store().setItem(KEY, JSON.stringify({ ...flight, savedAt: Date.now() }));
  } catch {
    /* storage unavailable (private mode, quota): resuming just won't happen */
  }
}

export function loadFlight(): SavedFlight | undefined {
  try {
    const raw = store().getItem(KEY);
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
    store().removeItem(KEY);
  } catch {
    /* ignore */
  }
}
