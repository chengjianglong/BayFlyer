import type { FlightInput } from "./flight/model";

/** Keyboard, mouse (pointer lock) and gamepad, merged into one FlightInput per frame. */
export class Controls {
  private keys = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private handlers = new Map<string, () => void>();
  mouseSensitivity = 0.012;
  /** true: mouse forward = nose down, as with a real stick. */
  invertMousePitch = true;

  constructor(canvas: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!e.repeat) this.handlers.get(e.code)?.();
      this.keys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
    canvas.addEventListener("click", () => {
      if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
    });
    document.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
  }

  /** Registers a one-shot action for a key code, e.g. "KeyC". */
  on(code: string, fn: () => void) {
    this.handlers.set(code, fn);
  }

  private axis(pos: string[], neg: string[]) {
    return (pos.some((k) => this.keys.has(k)) ? 1 : 0) - (neg.some((k) => this.keys.has(k)) ? 1 : 0);
  }

  /** Reads and clears this frame's input. */
  read(): FlightInput {
    const input: FlightInput = {
      throttle: this.axis(["KeyW"], ["KeyS"]),
      pitch: this.axis(["ArrowDown"], ["ArrowUp"]),
      roll: this.axis(["ArrowRight"], ["ArrowLeft"]),
      yaw: this.axis(["KeyD"], ["KeyA"]),
    };

    // Mouse deltas act like a short stick deflection.
    input.roll += this.mouseX * this.mouseSensitivity;
    input.pitch += (this.invertMousePitch ? 1 : -1) * this.mouseY * this.mouseSensitivity;
    this.mouseX = 0;
    this.mouseY = 0;

    const pad = navigator.getGamepads?.().find((g) => g?.connected);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
      input.roll += dz(pad.axes[0] ?? 0);
      input.pitch += dz(pad.axes[1] ?? 0); // stick back (+) = nose up
      input.throttle += -dz(pad.axes[3] ?? 0);
      input.yaw += (pad.buttons[5]?.value ?? 0) - (pad.buttons[4]?.value ?? 0);
    }
    return input;
  }
}
