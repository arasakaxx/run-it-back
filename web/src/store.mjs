// What this browser remembers. Works, without remembering, when storage is
// blocked, and until the tab closes for what no longer fits when it is full.
const PREFIX = "run-it-back:";

/** `area` is localStorage or something like it; it may throw at any time. */
export function createStore(area) {
  const memory = new Map();
  const unsaved = new Set(); // keys whose newest value is only in memory
  const lasting = works(area);
  return {
    /** False when the browser refuses to keep anything after the tab closes. */
    lasting,
    /** Called when a value could not be kept, although storage works in general. */
    onFull: () => {},
    get(key, fallback) {
      try {
        const text = lasting && !unsaved.has(key) ? area().getItem(PREFIX + key) : memory.get(key);
        return text == null ? fallback : JSON.parse(text);
      } catch {
        return fallback;
      }
    },
    /** Returns false if the value will be gone when the tab closes. */
    set(key, value) {
      const text = JSON.stringify(value);
      memory.set(key, text);
      if (!lasting) return false;
      try {
        area().setItem(PREFIX + key, text);
        unsaved.delete(key);
        return true;
      } catch {
        unsaved.add(key);
        this.onFull(key);
        return false;
      }
    },
  };
}

function works(area) {
  try {
    area().setItem(`${PREFIX}probe`, "1");
    area().removeItem(`${PREFIX}probe`);
    return true;
  } catch {
    return false;
  }
}

/** Reading the property can throw by itself when a browser blocks storage. Node has none worth using. */
export const store = createStore(() => (typeof window === "undefined" ? null : window.localStorage));
/** The key of a `storage` event, if it is one of ours. */
export const ownKey = (event) => (event.key?.startsWith(PREFIX) ? event.key.slice(PREFIX.length) : null);

export const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const fromHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
