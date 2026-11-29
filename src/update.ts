/**
 * "A new version is on the App Store" reminder for the installed iPhone/iPad app.
 *
 * On the launch screen, at most once a day, the app looks itself up with Apple's public iTunes
 * lookup service (by bundle id) and compares the App Store version with its own. If the store has a
 * newer one, a small card offers Update (opens the App Store page) or Later (snoozes that version).
 * The browser always runs the latest build, so it never checks. Offline or unlisted: no card.
 */
export const BUNDLE_ID = "com.chengjianglong.bayflyer";
const CHECK_KEY = "bayflyer.updateCheck";
const DISMISS_KEY = "bayflyer.updateDismissed";
const DAY = 24 * 60 * 60 * 1000;
/** How long "Later" hides the reminder for the same version. */
export const SNOOZE_MS = 3 * DAY;

export interface StoreRelease {
  version: string;
  url: string;
  notes?: string;
  minimumOsVersion?: string;
}

/** Compares dotted versions numerically ("1.10" > "1.9", "1.0" == "1.0.0"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** iOS version from the user agent ("CPU iPhone OS 26_5" -> "26.5"); undefined if it isn't there. */
export function iosVersion(ua: string): string | undefined {
  const m = ua.match(/OS (\d+)_(\d+)(?:_(\d+))? like Mac OS X/);
  return m ? [m[1], m[2], m[3]].filter(Boolean).join(".") : undefined;
}

/**
 * Whether to show the reminder: the store version is newer, the device can install it (when its
 * iOS version is known), and the player hasn't just said "Later" to this version.
 */
export function shouldRemind(
  installed: string,
  release: StoreRelease | undefined,
  dismissed: { version: string; at: number } | undefined,
  now: number,
  deviceOs?: string,
): boolean {
  if (!release || compareVersions(release.version, installed) <= 0) return false;
  if (deviceOs && release.minimumOsVersion && compareVersions(deviceOs, release.minimumOsVersion) < 0) return false;
  if (dismissed && dismissed.version === release.version && now - dismissed.at < SNOOZE_MS) return false;
  return true;
}

/** The App Store storefront for the device's region ("en-GB" -> "gb"), defaulting to the US. */
export function storefront(language: string | undefined): string {
  const region = language?.split("-")[1];
  return region && /^[A-Za-z]{2}$/.test(region) ? region.toLowerCase() : "us";
}

/** Looks the app up on the App Store; undefined if it isn't listed there (or the lookup fails). */
export async function lookupAppStore(bundleId = BUNDLE_ID, country = "us"): Promise<StoreRelease | undefined> {
  const ctrl = new AbortController();
  const t = globalThis.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(bundleId)}&country=${country}&_=${Date.now()}`, {
      signal: ctrl.signal,
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      results?: { version?: string; trackViewUrl?: string; releaseNotes?: string; minimumOsVersion?: string }[];
    };
    const r = data.results?.[0];
    if (!r?.version || !r.trackViewUrl) return undefined;
    return { version: r.version, url: r.trackViewUrl, notes: r.releaseNotes, minimumOsVersion: r.minimumOsVersion };
  } catch {
    return undefined;
  } finally {
    globalThis.clearTimeout(t);
  }
}

function read<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/** The App Store release, from today's check if there was one, otherwise looked up now. */
async function latestRelease(): Promise<StoreRelease | undefined> {
  const cached = read<{ at: number; release?: StoreRelease }>(CHECK_KEY);
  if (cached && Date.now() - cached.at < DAY) return cached.release;
  const release = await lookupAppStore(BUNDLE_ID, storefront(navigator.language));
  write(CHECK_KEY, { at: Date.now(), release });
  return release;
}

/**
 * Checks for an update and shows the card if there is one. `native`: running as the installed
 * iOS/iPadOS app. `simulate`: a store version to pretend exists (?update=9.9 for testing).
 */
export async function checkForUpdate(installed: string, native: boolean, simulate?: string | null) {
  if (!native && !simulate) return;
  const release = simulate
    ? { version: simulate, url: `https://apps.apple.com/app/bundle/${BUNDLE_ID}`, notes: "New: fly over any address." }
    : await latestRelease();
  const dismissed = simulate ? undefined : read<{ version: string; at: number }>(DISMISS_KEY);
  if (!shouldRemind(installed, release, dismissed, Date.now(), iosVersion(navigator.userAgent)) || !release) return;
  showCard(installed, release);
}

function showCard(installed: string, release: StoreRelease) {
  const card = document.getElementById("update-card");
  if (!card || !document.body.contains(document.getElementById("start")) || document.getElementById("start")!.hidden) return;
  document.getElementById("update-text")!.textContent = `BayFlyer ${release.version} is on the App Store (you have ${installed}).`;
  const notes = release.notes?.split("\n").map((l) => l.trim()).find(Boolean);
  const notesEl = document.getElementById("update-notes")!;
  notesEl.textContent = notes ?? "";
  notesEl.hidden = !notes;
  card.hidden = false;
  const close = () => (card.hidden = true);
  document.getElementById("update-now")!.onclick = () => {
    window.open(release.url, "_blank");
    close();
  };
  document.getElementById("update-later")!.onclick = () => {
    write(DISMISS_KEY, { version: release.version, at: Date.now() });
    close();
  };
}

/** Hides the card (e.g. at takeoff). */
export function hideUpdateCard() {
  const card = document.getElementById("update-card");
  if (card) card.hidden = true;
}
