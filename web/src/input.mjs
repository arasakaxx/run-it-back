// Keyboard, gamepad and touch buttons in, one button mask per tick out.
import { BUTTON } from "../vendor/engine.mjs";

const { LEFT, RIGHT, JUMP } = BUTTON;
const KEYS = {
  ArrowLeft: LEFT, KeyA: LEFT, ArrowRight: RIGHT, KeyD: RIGHT,
  ArrowUp: JUMP, KeyW: JUMP, KeyZ: JUMP, Space: JUMP,
};
const STICK_DEAD_ZONE = 0.4;

export class Input {
  #held = new Map(); // what is pressed (a key code, "touch-left", ...) -> button
  #tapped = 0;
  #padStart = false;
  /** `shortcuts` maps key codes to functions, for keys that are not buttons. */
  constructor({ shortcuts, onDevice = () => {} }) {
    this.enabled = false;
    this.shortcuts = shortcuts;
    this.onDevice = onDevice;
    window.addEventListener("keydown", (event) => this.#keyDown(event));
    window.addEventListener("keyup", (event) => {
      if (this.enabled && event.code === "Space" && this.#held.has("Space")) event.preventDefault();
      this.release(event.code);
    });
    window.addEventListener("blur", () => this.clear());
    document.addEventListener("visibilitychange", () => this.clear());
  }

  #keyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
    const button = KEYS[event.code];
    if (button && this.enabled && !isChosen(event)) {
      event.preventDefault(); // no page scrolling, no click on a button left focused by the mouse
      if (!event.repeat) this.press(event.code, button, "keyboard");
    } else if (!event.repeat && this.shortcuts[event.code]) {
      this.shortcuts[event.code](event);
    }
  }

  press(source, button, device = "touch") {
    this.#held.set(source, button);
    this.#tapped |= button; // counts even if it is let go before the next tick
    this.onDevice(device);
  }
  release(source) {
    this.#held.delete(source);
  }
  clear() {
    this.#held.clear();
    this.#tapped = 0;
  }

  /** The buttons for the next tick. */
  sample() {
    let mask = this.#tapped | this.#gamepad();
    for (const button of this.#held.values()) mask |= button;
    this.#tapped = 0;
    return mask;
  }

  /** Any fresh press since the last call, without waiting for a tick. */
  takeTap() {
    const tapped = this.#tapped;
    this.#tapped = 0;
    return tapped;
  }

  #gamepad() {
    let mask = 0;
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected) continue;
      const down = (n) => pad.buttons[n]?.pressed;
      if (down(14) || pad.axes[0] < -STICK_DEAD_ZONE) mask |= LEFT;
      if (down(15) || pad.axes[0] > STICK_DEAD_ZONE) mask |= RIGHT;
      if (down(0) || down(1)) mask |= JUMP;
      const start = Boolean(down(9) || down(3));
      if (start && !this.#padStart) this.shortcuts.KeyR?.();
      this.#padStart = start;
    }
    if (mask) this.onDevice("gamepad");
    return mask;
  }
}

function isTyping(target) {
  return target instanceof HTMLElement && target.matches("input:not([type=checkbox], [type=range]), textarea, select");
}

/** A button or link reached with the Tab key keeps its Space key. */
function isChosen({ code, target }) {
  return code === "Space" && target instanceof HTMLElement && target.matches("button:focus-visible, a:focus-visible");
}

/** Wire an on-screen pad: `data-button` elements, with sliding from one to the next. */
export function bindTouchPad(pad, input) {
  const buttons = { left: LEFT, right: RIGHT, jump: JUMP };
  const touches = new Map(); // pointer id -> element under it
  const elementAt = ({ clientX, clientY }) =>
    document.elementFromPoint(clientX, clientY)?.closest?.("[data-button]") ?? null;
  const move = (id, element) => {
    const old = touches.get(id);
    if (old === element) return;
    if (old) {
      input.release(`touch-${id}`);
      if (![...touches].some(([other, el]) => other !== id && el === old)) old.classList.remove("down");
    }
    touches.set(id, element);
    if (element) {
      input.press(`touch-${id}`, buttons[element.dataset.button]);
      element.classList.add("down");
    }
  };
  const lift = ({ pointerId }) => {
    if (!touches.has(pointerId)) return;
    move(pointerId, null);
    touches.delete(pointerId);
  };
  pad.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (event.target.hasPointerCapture?.(event.pointerId)) event.target.releasePointerCapture(event.pointerId);
    move(event.pointerId, elementAt(event));
  });
  window.addEventListener("pointermove", (event) => {
    if (touches.has(event.pointerId)) move(event.pointerId, elementAt(event));
  });
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, lift);
  window.addEventListener("blur", () => [...touches.keys()].forEach((pointerId) => lift({ pointerId })));
  pad.addEventListener("contextmenu", (event) => event.preventDefault());
}
