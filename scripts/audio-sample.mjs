// Renders the flight synth offline through a scripted 16 s flight and analyses it.
// Output: renders/bayflyer-audio-sample.wav (+ .m4a). Usage: dev server running, then node scripts/audio-sample.mjs
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
mkdirSync("renders", { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
});
const page = await browser.newPage();
await page.goto("http://localhost:5173/");
const result = await page.evaluate(async () => {
  const { FlightSynth } = await import("/src/audio/flightAudio.ts");
  const SR = 44100, DUR = 16;
  const ctx = new OfflineAudioContext(1, SR * DUR, SR);
  const synth = new FlightSynth(ctx);
  // Scripted flight: [time, rpm, throttle, speed m/s, stalling, crashed, cockpit]
  const at = (t) => {
    const lerp = (a, b, x) => a + (b - a) * Math.min(1, Math.max(0, x));
    if (t < 3) return { rpm: 1100, throttle: 0.05, speed: 40, stalling: false, crashed: false, cockpit: false };
    if (t < 7) return { rpm: lerp(1100, 2700, (t - 3) / 1.5), throttle: lerp(0.05, 1, (t - 3) / 1.5), speed: lerp(40, 110, (t - 3) / 4), stalling: false, crashed: false, cockpit: false };
    if (t < 10) return { rpm: 2700, throttle: 1, speed: lerp(110, 155, (t - 7) / 3), stalling: false, crashed: false, cockpit: false };
    if (t < 12) return { rpm: 2500, throttle: 0.8, speed: 95, stalling: false, crashed: false, cockpit: true };
    if (t < 14.5) return { rpm: lerp(2500, 1000, (t - 12) / 1), throttle: 0, speed: lerp(60, 24, (t - 12) / 1.5), stalling: (t - 12) > 1.2, crashed: false, cockpit: false };
    return { rpm: lerp(1000, 0, (t - 14.5) / 1.2), throttle: 0, speed: 0, stalling: false, crashed: true, cockpit: false };
  };
  const step = 0.05;
  for (let t = 0; t < DUR - step; t += step) {
    const tt = Math.round(t * 1000) / 1000;
    ctx.suspend(tt).then(() => {
      synth.update({ ...at(tt), paused: false, time: tt });
      ctx.resume();
    });
  }
  const buf = await ctx.startRendering();
  const x = buf.getChannelData(0);

  // Analysis per segment: RMS level, brightness (zero-crossing rate), horn-band energy (Goertzel at 2.7 kHz).
  const seg = (a, b) => {
    const s = Math.floor(a * SR), e = Math.floor(b * SR);
    let sum = 0, zc = 0;
    for (let i = s; i < e; i++) { sum += x[i] * x[i]; if (i > s && (x[i] > 0) !== (x[i - 1] > 0)) zc++; }
    const goertzel = (f) => {
      const k = 2 * Math.cos((2 * Math.PI * f) / SR); let s1 = 0, s2 = 0;
      for (let i = s; i < e; i++) { const s0 = x[i] + k * s1 - s2; s2 = s1; s1 = s0; }
      return Math.sqrt(s1 * s1 + s2 * s2 - k * s1 * s2) / (e - s);
    };
    return { rmsDb: +(10 * Math.log10(sum / (e - s) + 1e-12)).toFixed(1), zcr: Math.round(zc / (b - a)), horn: +(goertzel(2550) * 1000).toFixed(2) };
  };
  const analysis = {
    idle: seg(1.5, 3), fullThrottle: seg(5.5, 7), dive: seg(8.5, 10), cockpit: seg(10.5, 12), stall: seg(13.3, 14.4), crash: seg(14.5, 15.2), afterCrash: seg(15.6, 16),
  };
  // 16-bit WAV.
  const pcm = new Int16Array(x.length);
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  const norm = peak > 0.98 ? 0.98 / peak : 1;
  for (let i = 0; i < x.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, x[i] * norm * 32767));
  const bytes = new Uint8Array(44 + pcm.byteLength);
  const dv = new DataView(bytes.buffer);
  const str = (o, s) => [...s].forEach((ch, i) => dv.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); dv.setUint32(4, 36 + pcm.byteLength, true); str(8, "WAVE"); str(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, SR, true);
  dv.setUint32(28, SR * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, pcm.byteLength, true);
  bytes.set(new Uint8Array(pcm.buffer), 44);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { wav: btoa(bin), analysis, peak: +peak.toFixed(3) };
});
await browser.close();
writeFileSync("renders/bayflyer-audio-sample.wav", Buffer.from(result.wav, "base64"));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", "renders/bayflyer-audio-sample.wav", "-c:a", "aac", "-b:a", "160k", "renders/bayflyer-audio-sample.m4a"]);
console.log("peak", result.peak);
console.table(result.analysis);
