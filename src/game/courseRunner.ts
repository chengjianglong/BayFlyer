import * as Cesium from "cesium";
import { type Course, bestTime, formatRaceTime, saveBest } from "./courses";
import { mslToEllipsoid } from "../geo";
import { type Vec3, add, cross, dot, length, normalize, scale, sub } from "../vec";

const MISS_PENALTY = 5;
const CRASH_PENALTY = 5;

interface GateState {
  center: Vec3;
  normal: Vec3; // direction of travel through the gate
  model: Cesium.Model;
}

export interface CourseHooks {
  /** Puts the aircraft at the course start. */
  teleport(start: Course["start"]): void;
  /** Ring passed, missed, or course finished (for sound). */
  sound(kind: "ring" | "miss" | "finish"): void;
}

const skyAt = (p: Vec3): Vec3 => {
  const n = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(new Cesium.Cartesian3(...p));
  return [n.x, n.y, n.z];
};
const toVec = (c: Cesium.Cartesian3): Vec3 => [c.x, c.y, c.z];
const $ = (id: string) => document.getElementById(id)!;

/**
 * Runs a ring course: gate models, pass/miss detection, timer and penalties, an on-screen pointer
 * to the next gate, and the result card with best times.
 */
export class CourseRunner {
  course: Course | undefined;
  gates: GateState[] = [];
  private next = 0;
  private startTime = 0;
  private penalties = 0;
  private missed = 0;
  private finishedAt: number | undefined;
  private prevPos: Vec3 | undefined;
  private loading = 0;
  /** Where each gate was crossed: offset from its centre (m), split into vertical and horizontal. */
  crossings: { gate: number; off: number; up: number }[] = [];

  constructor(
    private readonly scene: Cesium.Scene,
    private readonly hooks: CourseHooks,
  ) {
    $("course-again").addEventListener("click", () => this.course && this.start(this.course));
    $("course-free").addEventListener("click", () => this.stop());
  }

  /** For tests and tooling. */
  get status() {
    return { next: this.next, total: this.gates.length, finished: this.finishedAt !== undefined, missed: this.missed, penalties: this.penalties };
  }

  get active() {
    return !!this.course && this.finishedAt === undefined;
  }

  /** Gate models, so collision rays can ignore them. */
  get primitives(): Cesium.Model[] {
    return this.gates.map((g) => g.model);
  }

  async start(course: Course) {
    this.stop();
    this.course = course;
    const token = ++this.loading;
    const centers = course.gates.map((g) => toVec(Cesium.Cartesian3.fromDegrees(g.lon, g.lat, mslToEllipsoid(g.alt))));
    const startPos = toVec(Cesium.Cartesian3.fromDegrees(course.start.lon, course.start.lat, mslToEllipsoid(course.start.alt)));
    const gates: GateState[] = [];
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i];
      const prev = i === 0 ? startPos : centers[i - 1];
      const next = i === centers.length - 1 ? add(c, sub(c, prev)) : centers[i + 1];
      const sky = skyAt(c);
      // Face the average direction of travel, kept upright.
      let dir = normalize(add(normalize(sub(c, prev)), normalize(sub(next, c))));
      dir = normalize(sub(dir, scale(sky, dot(dir, sky))));
      const left = cross(sky, dir);
      const m = new Cesium.Matrix4(
        dir[0], left[0], sky[0], c[0],
        dir[1], left[1], sky[1], c[1],
        dir[2], left[2], sky[2], c[2],
        0, 0, 0, 1,
      );
      const model = await Cesium.Model.fromGltfAsync({ url: "models/ring.glb", modelMatrix: m, scale: course.radius });
      if (token !== this.loading) return; // superseded
      model.colorBlendMode = Cesium.ColorBlendMode.MIX;
      model.colorBlendAmount = 0.85;
      this.scene.primitives.add(model);
      gates.push({ center: c, normal: dir, model });
    }
    this.gates = gates;
    this.next = 0;
    this.penalties = 0;
    this.missed = 0;
    this.finishedAt = undefined;
    this.prevPos = undefined;
    this.crossings = [];
    this.hooks.teleport(course.start);
    this.startTime = performance.now() / 1000;
    $("course-result").hidden = true;
    $("course-hud").hidden = false;
    this.paint();
  }

  stop() {
    this.loading++;
    for (const g of this.gates) this.scene.primitives.remove(g.model);
    this.gates = [];
    this.course = undefined;
    $("course-hud").hidden = true;
    $("course-arrow").hidden = true;
    $("course-result").hidden = true;
  }

  /** A crash during a course costs time. */
  crashed() {
    if (this.active) this.penalties += CRASH_PENALTY;
  }

  private elapsed(now: number) {
    return (this.finishedAt ?? now) - this.startTime + this.penalties;
  }

  /** Colours: next gate glowing orange, later gates translucent white, passed gates gone green. */
  private paint() {
    this.gates.forEach((g, i) => {
      if (i < this.next) g.model.color = new Cesium.Color(0.35, 1.0, 0.55, 0.25);
      else if (i === this.next) g.model.color = new Cesium.Color(1.0, 0.55, 0.15, 1.0);
      else g.model.color = new Cesium.Color(1.0, 1.0, 1.0, 0.45);
    });
  }

  update(pos: Vec3) {
    if (!this.course || !this.gates.length) return;
    const now = performance.now() / 1000;
    if (this.finishedAt === undefined && this.prevPos && this.next < this.gates.length) {
      const g = this.gates[this.next];
      const s0 = dot(sub(this.prevPos, g.center), g.normal);
      const s1 = dot(sub(pos, g.center), g.normal);
      if (s0 < 0 && s1 >= 0) {
        // Crossed the gate's plane: where?
        const q = add(this.prevPos, scale(sub(pos, this.prevPos), s0 / (s0 - s1)));
        const through = length(sub(q, g.center)) <= this.course.radius * 1.1;
        const up = dot(sub(q, g.center), skyAt(g.center));
        this.crossings.push({ gate: this.next, off: Math.round(length(sub(q, g.center))), up: Math.round(up) });
        if (!through) {
          this.missed++;
          this.penalties += MISS_PENALTY;
        }
        this.hooks.sound(through ? "ring" : "miss");
        this.flash(through ? "" : `Missed gate +${MISS_PENALTY} s`);
        this.next++;
        this.paint();
        if (this.next >= this.gates.length) this.finish(now);
      }
    }
    this.prevPos = pos;

    // HUD line.
    const total = this.gates.length;
    $("course-name").textContent = this.course.name;
    $("course-progress").textContent = this.finishedAt !== undefined ? "Finished" : `Gate ${Math.min(this.next + 1, total)} / ${total}`;
    $("course-time").textContent = formatRaceTime(this.elapsed(now));

    // Pointer to the next gate: a marker on it when on screen, an edge arrow otherwise.
    const arrow = $("course-arrow");
    if (this.finishedAt !== undefined || this.next >= total) {
      arrow.hidden = true;
      return;
    }
    const target = this.gates[this.next].center;
    const win = Cesium.SceneTransforms.worldToWindowCoordinates(this.scene, new Cesium.Cartesian3(...target));
    const cam = this.scene.camera;
    const toTarget = sub(target, toVec(cam.positionWC));
    const ahead = dot(toTarget, toVec(cam.directionWC)) > 0;
    const w = this.scene.canvas.clientWidth, h = this.scene.canvas.clientHeight;
    const dist = length(sub(target, pos));
    let x: number, y: number, onScreen: boolean;
    if (win && ahead) {
      x = win.x;
      y = win.y;
      onScreen = x > 30 && x < w - 30 && y > 30 && y < h - 30;
    } else {
      // Behind the camera: point toward it from the screen centre.
      const right = toVec(cam.rightWC), up = toVec(cam.upWC);
      x = w / 2 + dot(toTarget, right) * 1e6;
      y = h / 2 - dot(toTarget, up) * 1e6;
      onScreen = false;
    }
    const cx = w / 2, cy = h / 2;
    let ang = Math.atan2(y - cy, x - cx);
    if (!onScreen) {
      // Clamp to an ellipse inside the screen edge.
      const rx = w / 2 - 60, ry = h / 2 - 60;
      x = cx + Math.cos(ang) * rx;
      y = cy + Math.sin(ang) * ry;
    } else ang = Math.PI / 2;
    arrow.hidden = false;
    arrow.classList.toggle("edge", !onScreen);
    arrow.style.transform = `translate(${x}px, ${y}px)`;
    (arrow.querySelector(".course-arrow-glyph") as HTMLElement).style.transform = `rotate(${ang + Math.PI / 2}rad)`;
    arrow.querySelector(".course-arrow-dist")!.textContent = dist > 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  }

  private flash(text: string) {
    const el = $("course-flash");
    el.textContent = text;
    el.classList.toggle("show", !!text);
    if (text) window.setTimeout(() => el.classList.remove("show"), 1600);
  }

  private finish(now: number) {
    this.finishedAt = now;
    const course = this.course!;
    const time = this.elapsed(now);
    const record = saveBest(course.id, time);
    const best = bestTime(course.id) ?? time;
    this.hooks.sound("finish");
    $("course-result-title").textContent = record ? "New best time!" : "Course complete";
    $("course-result-time").textContent = formatRaceTime(time);
    $("course-result-detail").textContent =
      `${course.name} · ${this.gates.length - this.missed}/${this.gates.length} gates` +
      (this.penalties ? ` · ${this.penalties} s penalties` : "") +
      ` · best ${formatRaceTime(best)}`;
    $("course-result").hidden = false;
    $("course-arrow").hidden = true;
  }
}
