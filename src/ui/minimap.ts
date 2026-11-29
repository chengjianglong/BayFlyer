import land from "../data/bayLand.json";
import { BAY_BOUNDS, SPAWN_POINTS } from "../geo";

type LonLat = [number, number];

/** Corner map of the Bay Area (Natural Earth coastline), with destinations, track and the aircraft. */
export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;
  private trail: LonLat[] = [];
  private lastTrail = 0;
  /** "region" shows the whole Bay Area; "local" follows the aircraft at ~30 km across. */
  zoom: "region" | "local" = "region";
  /** Live aircraft to draw (lon, lat, track). */
  traffic: { lon: number; lat: number; track: number }[] = [];
  /** A searched address to mark. */
  pin: { lon: number; lat: number } | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly touch = false,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }

  show() {
    this.canvas.hidden = false;
  }

  toggleZoom() {
    this.zoom = this.zoom === "region" ? "local" : "region";
  }

  resetTrail() {
    this.trail = [];
  }

  draw(lon: number, lat: number, headingDeg: number, timeS: number) {
    const { canvas, ctx } = this;
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth, cssH = canvas.clientHeight;
    if (canvas.width !== Math.round(cssW * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (timeS - this.lastTrail > 1) {
      this.trail.push([lon, lat]);
      if (this.trail.length > 900) this.trail.shift();
      this.lastTrail = timeS;
    }

    // View window in degrees; x is scaled by cos(latitude) so shapes keep their proportions.
    const k = Math.cos((37.8 * Math.PI) / 180);
    let cx: number, cy: number, halfH: number;
    if (this.zoom === "region") {
      cx = (BAY_BOUNDS.west + BAY_BOUNDS.east) / 2;
      cy = (BAY_BOUNDS.south + BAY_BOUNDS.north) / 2;
      halfH = Math.max((BAY_BOUNDS.north - BAY_BOUNDS.south) / 2, ((BAY_BOUNDS.east - BAY_BOUNDS.west) * k * cssH) / cssW / 2);
    } else {
      [cx, cy, halfH] = [lon, lat, 0.14];
    }
    const scale = cssH / 2 / halfH;
    const P = ([x, y]: LonLat): [number, number] => [cssW / 2 + (x - cx) * k * scale, cssH / 2 - (y - cy) * scale];

    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = "#1b5277";
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.fillStyle = "#3d4a37";
    ctx.strokeStyle = "#a9c4a0";
    ctx.lineWidth = 1;
    for (const ring of land.rings as LonLat[][]) {
      ctx.beginPath();
      ring.forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p))));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Track flown.
    if (this.trail.length > 1) {
      ctx.strokeStyle = "rgba(255, 210, 90, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this.trail.forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p))));
      ctx.lineTo(...P([lon, lat]));
      ctx.stroke();
    }

    // Destinations.
    ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
    for (const sp of SPAWN_POINTS) {
      const [x, y] = P([sp.lon, sp.lat]);
      if (x < -20 || y < -20 || x > cssW + 20 || y > cssH + 20) continue;
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (this.zoom === "local") {
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.fillText(sp.name, x + 4, y + 3);
      }
    }

    // Live air traffic.
    ctx.fillStyle = "#7fd4ff";
    for (const t of this.traffic) {
      const [x, y] = P([t.lon, t.lat]);
      if (x < -5 || y < -5 || x > cssW + 5 || y > cssH + 5) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((t.track * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(3, 3);
      ctx.lineTo(-3, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Searched address.
    if (this.pin) {
      const [x, y] = P([this.pin.lon, this.pin.lat]);
      ctx.save();
      ctx.translate(Math.max(6, Math.min(cssW - 6, x)), Math.max(14, Math.min(cssH - 2, y)));
      ctx.fillStyle = "#ff4d3d";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -9, 5, Math.PI * 0.8, Math.PI * 0.2);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Aircraft.
    const [px, py] = P([lon, lat]);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = "#ff6b4a";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    const key = this.touch ? "tap" : "Z";
    ctx.fillText(this.zoom === "region" ? `Bay Area · ${key} to zoom` : `30 km · ${key} for region`, 6, cssH - 6);
  }
}
