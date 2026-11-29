const $ = (id: string) => document.getElementById(id)!;

export interface HudData {
  speedKt: number;
  altFt: number;
  heading: number;
  throttlePct: number;
  time: string;
  spawn: string;
  warning: string;
}

export class Hud {
  private els = {
    speed: $("hud-speed"),
    alt: $("hud-alt"),
    hdg: $("hud-hdg"),
    thr: $("hud-thr"),
    time: $("hud-time"),
    spawn: $("hud-spawn"),
    warning: $("hud-warning"),
  };

  show() {
    $("hud").hidden = false;
    $("help").hidden = false;
  }

  update(d: HudData) {
    this.els.speed.textContent = d.speedKt.toFixed(0);
    this.els.alt.textContent = Math.round(d.altFt).toLocaleString();
    this.els.hdg.textContent = String(Math.round(d.heading) % 360).padStart(3, "0");
    this.els.thr.textContent = d.throttlePct.toFixed(0);
    this.els.time.textContent = d.time;
    this.els.spawn.textContent = d.spawn;
    this.els.warning.textContent = d.warning;
    this.els.warning.hidden = !d.warning;
  }
}
