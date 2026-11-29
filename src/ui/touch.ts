/**
 * On-screen flight controls for iPhone and iPad:
 *  - a virtual stick (left): drag up/down for pitch (down = pull back = nose up), left/right for roll
 *  - a throttle slider (right), absolute like a real throttle lever
 *  - optional tilt steering (device orientation), calibrated to how the device is held when enabled
 * Uses Pointer Events, so it also works with a mouse for testing (?touch=1).
 */
/** Pointer capture keeps a drag going when the finger leaves the control; best effort. */
function capture(el: HTMLElement, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* synthetic or already-released pointers */
  }
}

export class TouchControls {
  private stick = { x: 0, y: 0 };
  private stickPointer: number | null = null;
  private throttlePointer: number | null = null;
  /** Throttle lever position 0..1, or undefined until the player first moves it. */
  throttleTarget: number | undefined;
  tilt = false;
  private tiltNeutral: { beta: number; gamma: number } | null = null;
  private tiltInput = { pitch: 0, roll: 0 };
  /** Rudder buttons held (pointerId -> direction). */
  private rudder = new Map<number, number>();

  constructor(
    private readonly root: HTMLElement,
    private readonly actions: Record<string, () => void>,
  ) {
    const zone = root.querySelector<HTMLElement>(".stick-zone")!;
    const stick = root.querySelector<HTMLElement>(".stick")!;
    const knob = root.querySelector<HTMLElement>(".stick-knob")!;
    const throttle = root.querySelector<HTMLElement>(".throttle")!;
    const lever = root.querySelector<HTMLElement>(".throttle-lever")!;

    // Floating stick: wherever the left thumb lands becomes the stick's centre, so there's no need
    // to look down and find it. On release it glides back to its resting place.
    let centre = { x: 0, y: 0 };
    const stickMove = (e: PointerEvent) => {
      const radius = stick.getBoundingClientRect().width / 2;
      let x = (e.clientX - centre.x) / radius;
      let y = (e.clientY - centre.y) / radius;
      const len = Math.hypot(x, y);
      if (len > 1) [x, y] = [x / len, y / len];
      this.stick = { x, y };
      knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
    };
    zone.addEventListener("pointerdown", (e) => {
      if (this.stickPointer !== null) return;
      this.stickPointer = e.pointerId;
      capture(zone, e.pointerId);
      const zr = zone.getBoundingClientRect();
      const half = stick.getBoundingClientRect().width / 2;
      // Keep the whole stick on screen.
      const cx = Math.min(Math.max(e.clientX, zr.left + half + 8), zr.right - half - 8);
      const cy = Math.min(Math.max(e.clientY, zr.top + half + 8), zr.bottom - half - 8);
      centre = { x: cx, y: cy };
      stick.classList.add("active");
      stick.style.left = `${cx - zr.left - half}px`;
      stick.style.top = `${cy - zr.top - half}px`;
      stick.style.bottom = "auto";
      stickMove(e);
    });
    zone.addEventListener("pointermove", (e) => e.pointerId === this.stickPointer && stickMove(e));
    const stickUp = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      this.stickPointer = null;
      this.stick = { x: 0, y: 0 };
      knob.style.transform = "";
      stick.classList.remove("active");
      stick.style.left = stick.style.top = stick.style.bottom = "";
    };
    zone.addEventListener("pointerup", stickUp);
    zone.addEventListener("pointercancel", stickUp);

    const throttleMove = (e: PointerEvent) => {
      const r = throttle.getBoundingClientRect();
      const t = 1 - (e.clientY - r.top) / r.height;
      this.setThrottleLever(Math.min(1, Math.max(0, t)));
    };
    throttle.addEventListener("pointerdown", (e) => {
      this.throttlePointer = e.pointerId;
      capture(throttle, e.pointerId);
      throttleMove(e);
    });
    throttle.addEventListener("pointermove", (e) => e.pointerId === this.throttlePointer && throttleMove(e));
    throttle.addEventListener("pointerup", () => (this.throttlePointer = null));
    this.lever = lever;

    // Rudder: hold a button to yaw; several fingers or a slide between buttons behave sensibly.
    for (const btn of root.querySelectorAll<HTMLButtonElement>(".rudder-btn")) {
      const dir = Number(btn.dataset.yaw);
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        capture(btn, e.pointerId);
        this.rudder.set(e.pointerId, dir);
        btn.classList.add("held");
      });
      const release = (e: PointerEvent) => {
        this.rudder.delete(e.pointerId);
        btn.classList.remove("held");
      };
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointercancel", release);
      btn.addEventListener("lostpointercapture", release);
    }

    for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-action]")) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        const name = btn.dataset.action!;
        if (name === "tilt") void this.toggleTilt(btn);
        else if (name === "help") this.showHelp();
        else this.actions[name]?.();
      });
    }

    window.addEventListener("deviceorientation", (e) => this.onOrientation(e));

    document.getElementById("touch-help-close")?.addEventListener("click", () => this.hideHelp());
    // A hardware keyboard (e.g. an iPad Magic Keyboard): show the key guide like on a Mac.
    // Typing in a text field (e.g. an address with the on-screen keyboard) doesn't count.
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      document.body.classList.add("has-keyboard");
      window.removeEventListener("keydown", onKey);
    };
    window.addEventListener("keydown", onKey);
  }

  private lever: HTMLElement;

  /** Shows the lever at the aircraft's current throttle (e.g. after a resume). */
  setThrottleLever(t: number, fromGame = false) {
    if (!fromGame) this.throttleTarget = t;
    this.lever.style.bottom = `calc(${(t * 100).toFixed(1)}% - 14px)`;
  }

  show() {
    this.root.hidden = false;
    document.body.classList.add("touch-ui");
    // First flight on this device: explain the controls once.
    let seen = false;
    try {
      seen = localStorage.getItem("bayflyer.touchHelpSeen") === "1";
    } catch {
      /* ignore */
    }
    if (!seen) this.showHelp();
  }

  /** True while the help card is open (the game pauses). */
  helpOpen = false;
  onHelpToggle: (open: boolean) => void = () => {};

  showHelp() {
    const el = document.getElementById("touch-help");
    if (!el) return;
    el.hidden = false;
    this.helpOpen = true;
    this.onHelpToggle(true);
  }

  hideHelp() {
    const el = document.getElementById("touch-help");
    if (el) el.hidden = true;
    this.helpOpen = false;
    this.onHelpToggle(false);
    try {
      localStorage.setItem("bayflyer.touchHelpSeen", "1");
    } catch {
      /* ignore */
    }
  }

  /** True while a thumb is on the stick (or tilt steering is on). */
  get steering(): boolean {
    return this.stickPointer !== null || this.tilt;
  }

  private async toggleTilt(btn: HTMLButtonElement) {
    if (!this.tilt) {
      // iOS 13+ asks the user before sharing motion data (and only over HTTPS).
      const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
      if (typeof DOE.requestPermission === "function") {
        try {
          if ((await DOE.requestPermission()) !== "granted") return;
        } catch {
          alert("Tilt steering needs motion access, which iOS only allows over HTTPS.");
          return;
        }
      }
      this.tiltNeutral = null; // calibrate on the next reading
    }
    this.tilt = !this.tilt;
    btn.classList.toggle("active", this.tilt);
  }

  private onOrientation(e: DeviceOrientationEvent) {
    if (!this.tilt || e.beta === null || e.gamma === null) return;
    // In landscape, the device's beta/gamma axes swap roles.
    const angle = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0) as number;
    const landscape = Math.abs(angle) === 90;
    const sign = angle === -90 || angle === 270 ? -1 : 1;
    const rollRaw = landscape ? e.beta * sign : e.gamma;
    const pitchRaw = landscape ? -e.gamma * sign : e.beta;
    if (!this.tiltNeutral) this.tiltNeutral = { beta: pitchRaw, gamma: rollRaw };
    const clamp = (x: number) => Math.max(-1, Math.min(1, x));
    this.tiltInput = {
      roll: clamp((rollRaw - this.tiltNeutral.gamma) / 30),
      pitch: clamp((pitchRaw - this.tiltNeutral.beta) / 25),
    };
  }

  /** Rudder: -1 (left) .. +1 (right). */
  get yaw(): number {
    let y = 0;
    for (const d of this.rudder.values()) y += d;
    return Math.max(-1, Math.min(1, y));
  }

  /** Stick (or tilt) deflection for this frame: + pitch = nose up, + roll = right wing down. */
  read(): { pitch: number; roll: number } {
    // Dead zone, then an expo curve: fine control near the centre, full authority at the edge.
    const dz = (v: number) => (Math.abs(v) < 0.06 ? 0 : 0.35 * v + 0.65 * v * v * v);
    if (this.stickPointer !== null || !this.tilt) {
      return { pitch: dz(this.stick.y), roll: dz(this.stick.x) };
    }
    return { pitch: dz(this.tiltInput.pitch), roll: dz(this.tiltInput.roll) };
  }
}
