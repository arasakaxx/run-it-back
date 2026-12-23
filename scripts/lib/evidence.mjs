// EVIDENCE.md is written by the scripts, one section each, so that every link
// in it comes from a run whose checks passed.
import { readFileSync, writeFileSync } from "node:fs";
import { pathOf } from "./paths.mjs";

const FILE = pathOf("EVIDENCE.md");

/** Replace one section of EVIDENCE.md. The markers for it are already in the file. */
export function saveEvidence(section, command, lines) {
  const [begin, end] = [`<!-- begin ${section} -->`, `<!-- end ${section} -->`];
  const text = readFileSync(FILE, "utf8");
  const [from, to] = [text.indexOf(begin) + begin.length, text.indexOf(end)];
  if (to < from) throw new Error(`EVIDENCE.md has no section "${section}"`);
  const date = new Date().toISOString().slice(0, 10);
  const body = [`Written by \`${command}\` on ${date}.`, "", ...lines].join("\n");
  writeFileSync(FILE, `${text.slice(0, from)}\n${body}\n${text.slice(to)}`);
  console.log(`updated EVIDENCE.md: ${section}`);
}

export const link = (text, url) => `[\`${text}\`](${url})`;
