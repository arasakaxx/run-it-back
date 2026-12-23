// EVIDENCE.md is written by the scripts, one section each, so that every link
// in it comes from a run whose checks passed.
import { readFileSync, writeFileSync } from "node:fs";
import { pathOf } from "./paths.mjs";

/** Replace what stands between `<!-- begin x -->` and `<!-- end x -->` in a file. */
export function replaceSection(file, section, body) {
  const path = pathOf(file);
  const text = readFileSync(path, "utf8");
  const { from, to } = find(file, text, section);
  writeFileSync(path, `${text.slice(0, from)}\n${body}\n${text.slice(to)}`);
  console.log(`updated ${file}: ${section}`);
}

/** Point the one link with this text in a Markdown file to another address. */
export function relink(file, label, url) {
  const path = pathOf(file);
  const text = readFileSync(path, "utf8");
  writeFileSync(path, relinked(text, label, url));
  console.log(`updated ${file}: the link "${label}"`);
}
export function relinked(text, label, url) {
  const [before, after, ...more] = text.split(`[${label}](`);
  if (after === undefined || more.length) throw new Error(`there is not exactly one link "${label}"`);
  return `${before}[${label}](${url}${after.slice(after.indexOf(")"))}`;
}

/** The text of one section of EVIDENCE.md. */
export function readEvidence(section) {
  const text = readFileSync(pathOf("EVIDENCE.md"), "utf8");
  const { from, to } = find("EVIDENCE.md", text, section);
  return text.slice(from, to);
}

function find(file, text, section) {
  const [begin, end] = [`<!-- begin ${section} -->`, `<!-- end ${section} -->`];
  const from = text.indexOf(begin) + begin.length;
  const to = text.indexOf(end);
  if (from < begin.length || to < from) throw new Error(`${file} has no section "${section}"`);
  return { from, to };
}

export function saveEvidence(section, command, lines) {
  const date = new Date().toISOString().slice(0, 10);
  replaceSection("EVIDENCE.md", section, [`Written by \`${command}\` on ${date}.`, "", ...lines].join("\n"));
}

export const link = (text, url) => `[\`${text}\`](${url})`;
