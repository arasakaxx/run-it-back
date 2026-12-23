// What this browser remembers. Works, without remembering, when storage is blocked.
const PREFIX = "run-it-back:";
const memory = new Map();

export const store = {
  /** False when the browser refuses to keep anything after the tab closes. */
  lasting: probe(),
  get(key, fallback) {
    try {
      const text = this.lasting ? localStorage.getItem(PREFIX + key) : memory.get(key);
      return text == null ? fallback : JSON.parse(text);
    } catch {
      return fallback;
    }
  },
  /** Returns false if the value could not be kept. */
  set(key, value) {
    const text = JSON.stringify(value);
    memory.set(key, text);
    if (!this.lasting) return false;
    try {
      localStorage.setItem(PREFIX + key, text);
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    memory.delete(key);
    if (this.lasting) localStorage.removeItem(PREFIX + key);
  },
};

function probe() {
  try {
    localStorage.setItem(`${PREFIX}probe`, "1");
    localStorage.removeItem(`${PREFIX}probe`);
    return true;
  } catch {
    return false;
  }
}

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
