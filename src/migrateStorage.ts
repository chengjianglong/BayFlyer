/**
 * One-time migration: the game was called FlyBay, and saved its settings (ion token, mute, help seen,
 * an in-progress flight) under "flybay.*". Copy them to the new "bayflyer.*" keys.
 * Imported first in main.ts so it runs before anything reads storage.
 */
const OLD = "fly" + "bay."; // spelled out so a project-wide rename can't rewrite it
for (const storage of [() => localStorage, () => sessionStorage]) {
  try {
    const s = storage();
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (!key?.startsWith(OLD)) continue;
      const next = "bayflyer." + key.slice(OLD.length);
      if (s.getItem(next) === null) s.setItem(next, s.getItem(key) ?? "");
    }
  } catch {
    /* storage unavailable */
  }
}
export {};
