// Is this module the script that Node was asked to run?
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Compares real paths, not URLs: a launcher may pass a relative path, a link, or
 * the same accented or Chinese folder name in another Unicode form.
 */
export function isMain(moduleUrl) {
  if (!process.argv[1]) return false;
  const real = (path) => realpathSync(path).normalize("NFC");
  try {
    return real(process.argv[1]) === real(fileURLToPath(moduleUrl));
  } catch {
    return false; // started from something that is not a file
  }
}
