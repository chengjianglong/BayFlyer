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

  constructor(
    private readonly root: HTMLElement,
    private readonly actions: Record<string, () => void>,
  ) {
    const stick = root.querySelector<HTMLElement>(".stick")!;
    const knob = root.querySelector<HTMLElement>(".stick-knob")!;
    const throttle = root.querySelector<HTMLElement>(".throttle")!;
    const lever = root.querySelector<HTMLElement>(".throttle-lever")!;

    const stickMove = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      const radius = r.width / 2;
      let x = (e.clientX - (r.left + radius)) / radius;
      let y = (e.clientY - (r.top + radius)) / radius;
      const len = Math.hypot(x, y);
      if (len > 1) [x, y] = [x / len, y / len];
      this.stick = { x, y };
      knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
    };
    stick.addEventListener("pointerdown", (e) => {
      this.stickPointer = e.pointerId;
      capture(stick, e.pointerId);
      stickMove(e);
    });
    stick.addEventListener("pointermove", (e) => e.pointerId === this.stickPointer && stickMove(e));
    const stickUp = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      this.stickPointer = null;
      this.stick = { x: 0, y: 0 };
      knob.style.transform = "";
    };
    stick.addEventListener("pointerup", stickUp);
    stick.addEventListener("pointercancel", stickUp);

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

    for (const btn of root.querySelectorAll<HTMLButtonElement>("[data-action]")) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        const name = btn.dataset.action!;
        if (name === "tilt") void this.toggleTilt(btn);
        else this.actions[name]?.();
      });
    }

    window.addEventListener("deviceorientation", (e) => this.onOrientation(e));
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
