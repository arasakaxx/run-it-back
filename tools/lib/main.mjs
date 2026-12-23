import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Was this module started from the command line, rather than imported?
 * Compares real paths, because the same file can be reached through a symbolic
 * link, and a name with accents or CJK characters can be encoded in two ways.
 */
export function isMain(moduleUrl) {
  const started = process.argv[1];
  if (!started) return false;
  return realpathSync.native(started) === realpathSync.native(fileURLToPath(moduleUrl));
}
