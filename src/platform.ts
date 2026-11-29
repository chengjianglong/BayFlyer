/** Device class and rendering profile (desktop, tablet such as iPad, phone such as iPhone). */
export type DeviceClass = "desktop" | "tablet" | "phone";

export interface QualityProfile {
  device: DeviceClass;
  touch: boolean;
  /** Lower = sharper but heavier tile streaming. */
  maximumScreenSpaceError: number;
  cacheMB: number;
  cacheOverflowMB: number;
  msaaSamples: number;
  shadows: boolean;
  /** Live sky reflections on the aircraft (renders a cube map; costly on phones). */
  environmentMap: boolean;
}

const params = new URLSearchParams(location.search);

export function detectDevice(): { device: DeviceClass; touch: boolean } {
  // iPadOS Safari reports a desktop (Mac) user agent, so touch capability is the reliable signal.
  const touch =
    params.get("touch") === "1" ||
    (params.get("touch") !== "0" && (matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1));
  const shortSide = Math.min(screen.width, screen.height);
  const forced = params.get("device") as DeviceClass | null;
  const device: DeviceClass = forced ?? (!touch ? "desktop" : shortSide < 600 ? "phone" : "tablet");
  return { device, touch };
}

const PROFILES: Record<DeviceClass, Omit<QualityProfile, "device" | "touch">> = {
  desktop: { maximumScreenSpaceError: 12, cacheMB: 768, cacheOverflowMB: 384, msaaSamples: 4, shadows: true, environmentMap: true },
  // iPad: plenty of GPU, but Safari tabs are killed well before desktop memory limits.
  tablet: { maximumScreenSpaceError: 16, cacheMB: 384, cacheOverflowMB: 128, msaaSamples: 2, shadows: false, environmentMap: true },
  // iPhone: small screen hides detail; keep memory low so iOS doesn't reload the tab.
  phone: { maximumScreenSpaceError: 24, cacheMB: 224, cacheOverflowMB: 96, msaaSamples: 1, shadows: false, environmentMap: false },
};

export function qualityProfile(): QualityProfile {
  const { device, touch } = detectDevice();
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("bayflyer.quality");
  } catch {
    /* ignore */
  }
  const q = params.get("quality") ?? saved;
  const base = q === "low" ? PROFILES.phone : q === "medium" ? PROFILES.tablet : q === "high" ? PROFILES.desktop : PROFILES[device];
  return { device, touch, ...base };
}
