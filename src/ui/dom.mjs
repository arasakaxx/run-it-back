// Small helpers for building the page. Text always goes in as text, never as HTML.
export const $ = (id) => document.getElementById(id);

/** h("p", { class: "small", onclick }, "text", node, ...) */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name in element && name !== "list") element[name] = value;
    else element.setAttribute(name === "class" ? "class" : name, value === true ? "" : value);
  }
  element.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
  return element;
}

export const button = (text, onclick, props = {}) => h("button", { type: "button", onclick, ...props }, text);
export const link = (text, href) => h("a", { href, target: "_blank", rel: "noopener" }, text);

/** Scroll the card or panel around an element just far enough to show all of it. */
export function bringIntoView(element) {
  element.scrollIntoView({ block: "nearest", behavior: "instant" });
}

/** Run an async action from a button: disabled while it runs. */
export async function during(element, text, action) {
  const before = [...element.childNodes];
  element.disabled = true;
  element.replaceChildren(text);
  try {
    return await action();
  } finally {
    element.disabled = false;
    element.replaceChildren(...before);
  }
}
