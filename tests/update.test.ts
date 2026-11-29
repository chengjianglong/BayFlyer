import { afterEach, describe, expect, it, vi } from "vitest";
import { SNOOZE_MS, compareVersions, iosVersion, lookupAppStore, shouldRemind, storefront } from "../src/update";

describe("App Store update reminder", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("compares versions numerically", () => {
    expect(compareVersions("1.1", "1.0.0")).toBe(1);
    expect(compareVersions("1.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.10.0", "1.9.3")).toBe(1);
    expect(compareVersions("0.9", "1.0")).toBe(-1);
  });

  it("reminds only for a newer, installable, not-snoozed version", () => {
    const rel = { version: "1.2", url: "https://apps.apple.com/app/id1", minimumOsVersion: "17.0" };
    const now = 1_000_000_000_000;
    expect(shouldRemind("1.1", rel, undefined, now)).toBe(true);
    expect(shouldRemind("1.2", rel, undefined, now)).toBe(false); // up to date
    expect(shouldRemind("1.3", rel, undefined, now)).toBe(false); // ahead of the store (development build)
    expect(shouldRemind("1.1", undefined, undefined, now)).toBe(false); // not on the store / offline
    expect(shouldRemind("1.1", rel, undefined, now, "16.4")).toBe(false); // the device can't install it
    expect(shouldRemind("1.1", rel, undefined, now, "26.5")).toBe(true);
    expect(shouldRemind("1.1", rel, { version: "1.2", at: now - 1000 }, now)).toBe(false); // "Later", just now
    expect(shouldRemind("1.1", rel, { version: "1.2", at: now - SNOOZE_MS - 1 }, now)).toBe(true); // snooze over
    expect(shouldRemind("1.1", rel, { version: "1.1.5", at: now }, now)).toBe(true); // a newer version than the snoozed one
  });

  it("reads the iOS version and storefront", () => {
    expect(iosVersion("Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15")).toBe("26.5");
    expect(iosVersion("Mozilla/5.0 (iPad; CPU OS 18_3_1 like Mac OS X)")).toBe("18.3.1");
    expect(iosVersion("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBeUndefined();
    expect(storefront("en-GB")).toBe("gb");
    expect(storefront("zh-Hans-CN")).toBe("us");
    expect(storefront(undefined)).toBe("us");
  });

  it("parses Apple's lookup response, and treats an unlisted app as no update", async () => {
    const respond = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    vi.stubGlobal("fetch", respond({ resultCount: 1, results: [{ version: "1.2", trackViewUrl: "https://apps.apple.com/app/id9", releaseNotes: "Faster", minimumOsVersion: "17.0" }] }));
    expect(await lookupAppStore()).toEqual({ version: "1.2", url: "https://apps.apple.com/app/id9", notes: "Faster", minimumOsVersion: "17.0" });
    vi.stubGlobal("fetch", respond({ resultCount: 0, results: [] }));
    expect(await lookupAppStore()).toBeUndefined();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await lookupAppStore()).toBeUndefined();
  });
});
