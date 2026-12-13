import * as THREE from "three";

export type Device = "keyboard" | "gamepad";

/** A digital action: `held` while down, `pressed`/`released` for exactly one frame. */
export class Action {
  held = false;
  pressed = false;
  released = false;

  set(down: boolean) {
    this.pressed = down && !this.held;
    this.released = !down && this.held;
    this.held = down;
  }
}

/**
 * "Standard" Gamepad API layout: the same indices for DualSense, Xbox, Switch Pro, etc.
 * DualSense names in comments. https://w3c.github.io/gamepad/#remapping
 */
export const PAD = {
  south: 0,     // ✕ Cross
  east: 1,      // ○ Circle
  west: 2,      // □ Square
  north: 3,     // △ Triangle
  l1: 4,
  r1: 5,
  l2: 6,        // analog 0..1
  r2: 7,        // analog 0..1
  select: 8,    // Create
  start: 9,     // Options
  l3: 10,       // left stick click
  r3: 11,       // right stick click
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  home: 16,     // PS button
  touchpad: 17, // DualSense extra, not part of the standard
} as const;

/**
 * Turns raw keyboard, mouse and gamepad state into game actions, once per frame.
 * Game code reads `input.move`, `input.jump.pressed`, ... and never cares which device it was.
 */
export class Input {
  /** Movement intent: x = right, y = forward. Length 0..1 (analog on a stick). */
  readonly move = new THREE.Vector2();
  /** Camera rotation this frame, in radians: x = yaw (right +), y = pitch (up +). */
  readonly look = new THREE.Vector2();
  readonly jump = new Action();
  readonly sprint = new Action();
  readonly fire = new Action();
  readonly toggleView = new Action();
  /** Analog trigger values, 0..1 (keyboard reports 0 or 1). */
  triggers = { left: 0, right: 0 };

  /** Which device the player touched most recently (for on-screen button prompts). */
  lastDevice: Device = "keyboard";
  gamepad: Gamepad | null = null;
  private gamepadApiReady = false;

  settings = {
    mouseSensitivity: 0.0025, // radians per pixel
    stickLookSpeed: 3, // radians per second at full tilt
    invertY: false,
    deadzone: 0.15,
  };

  private keys = new Set<string>();
  private mouseButtons = 0;
  private mouseDelta = new THREE.Vector2();
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener("keydown", (e) => {
      if (isTyping(e)) return;
      this.keys.add(e.code); // e.code = physical key, same on QWERTY/AZERTY/Dvorak
      this.lastDevice = "keyboard";
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    // Releasing a key while the window is unfocused never sends keyup: clear everything.
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouseButtons = 0;
    });
    canvas.addEventListener("pointerdown", (e) => {
      this.mouseButtons = e.buttons;
      this.lastDevice = "keyboard";
    });
    window.addEventListener("pointerup", (e) => (this.mouseButtons = e.buttons));
    document.addEventListener("mousemove", (e) => {
      // Locked: the cursor is hidden and every movement counts. Unlocked: only while dragging.
      if (this.pointerLocked || (this.mouseButtons & 1 && e.target === canvas)) {
        this.mouseDelta.x += e.movementX;
        this.mouseDelta.y += e.movementY;
      }
    });
  }

  get pointerLocked() {
    return document.pointerLockElement === this.canvas;
  }

  /** Hide the cursor and get raw mouse movement (FPS-style). Esc releases it. */
  lockPointer() {
    try {
      // Newer browsers return a promise that rejects if lock is refused.
      void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
    } catch {
      // Not supported (some WebKitGTK builds): drag-to-look still works.
    }
  }

  unlockPointer() {
    if (this.pointerLocked) document.exitPointerLock();
  }

  /** Vibrate the gamepad. strong = low-frequency motor, weak = high-frequency motor (0..1). */
  rumble(strong: number, weak: number, durationMs: number) {
    void this.gamepad?.vibrationActuator?.playEffect("dual-rumble", {
      duration: durationMs,
      strongMagnitude: Math.min(1, strong),
      weakMagnitude: Math.min(1, weak),
    }).catch(() => {});
  }

  isKeyDown(code: string) {
    return this.keys.has(code);
  }

  /** Called by the engine at the start of every frame. */
  update(dt: number) {
    // WebKitGTK (the Linux webview) only starts reading controllers if the window has focus when
    // the page *first* touches the Gamepad API (getGamepads() or a gamepad event listener), and it
    // never retries. Launched from a file manager, our window gets focus ~1 s after the page starts,
    // which would leave controllers dead for the whole session. So: hands off until we've had focus.
    if (!this.gamepadApiReady && document.hasFocus()) {
      this.gamepadApiReady = true;
      window.addEventListener("gamepadconnected", (e) => console.info("Gamepad connected:", e.gamepad.id, e.gamepad.mapping));
    }
    // The Gamepad API is polled: getGamepads() returns a fresh snapshot each call.
    this.gamepad = this.gamepadApiReady
      ? (navigator.getGamepads?.().find((p): p is Gamepad => !!p && p.connected) ?? null)
      : null;
    const pad = this.gamepad;
    const button = (i: number) => pad?.buttons[i]?.pressed ?? false;
    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));

    // ----- Movement -----
    const keyMove = new THREE.Vector2(
      +k("KeyD", "ArrowRight") - +k("KeyA", "ArrowLeft"),
      +k("KeyW", "ArrowUp") - +k("KeyS", "ArrowDown"),
    );
    if (keyMove.lengthSq() > 1) keyMove.normalize(); // diagonals shouldn't be faster
    const leftStick = pad ? this.applyDeadzone(pad.axes[0], -pad.axes[1]) : new THREE.Vector2();
    this.move.copy(leftStick.lengthSq() > keyMove.lengthSq() ? leftStick : keyMove);

    // ----- Look -----
    const rightStick = pad ? this.applyDeadzone(pad.axes[2], -pad.axes[3]) : new THREE.Vector2();
    const invert = this.settings.invertY ? -1 : 1;
    this.look.set(
      this.mouseDelta.x * this.settings.mouseSensitivity + rightStick.x * this.settings.stickLookSpeed * dt,
      (-this.mouseDelta.y * this.settings.mouseSensitivity + rightStick.y * this.settings.stickLookSpeed * dt) * invert,
    );
    this.mouseDelta.set(0, 0);

    // ----- Buttons -----
    this.triggers.left = Math.max(pad?.buttons[PAD.l2]?.value ?? 0, +(this.mouseButtons & 2 && this.pointerLocked ? 1 : 0));
    this.triggers.right = Math.max(pad?.buttons[PAD.r2]?.value ?? 0, +(this.mouseButtons & 1 && this.pointerLocked ? 1 : 0));
    this.jump.set(k("Space") || button(PAD.south));
    this.sprint.set(k("ShiftLeft", "ShiftRight") || button(PAD.east) || button(PAD.l3));
    this.fire.set(this.triggers.right > 0.5 || k("KeyF"));
    this.toggleView.set(k("KeyV") || button(PAD.north));

    // Any meaningful gamepad activity makes it the "current" device.
    if (pad && (pad.buttons.some((b) => b.pressed) || leftStick.lengthSq() > 0 || rightStick.lengthSq() > 0)) {
      this.lastDevice = "gamepad";
    }
  }

  /**
   * Sticks never rest at exactly 0. A radial deadzone ignores small values, then rescales
   * so movement still starts smoothly from 0 instead of jumping to 15%.
   */
  applyDeadzone(x: number, y: number) {
    const v = new THREE.Vector2(x ?? 0, y ?? 0);
    const len = v.length();
    const dz = this.settings.deadzone;
    if (len < dz) return v.set(0, 0);
    return v.multiplyScalar(Math.min(1, (len - dz) / (1 - dz)) / len);
  }
}

function isTyping(e: KeyboardEvent) {
  return e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
}
