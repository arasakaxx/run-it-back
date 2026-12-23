import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../../", import.meta.url);

/** Absolute path of a file given relative to the repository. */
export const pathOf = (relative) => fileURLToPath(new URL(relative, root));
/** A contract file from artifacts/. */
export const readWasm = (name) => readFileSync(pathOf(`artifacts/${name}.wasm`));
