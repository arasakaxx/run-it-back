// The game's levels with the runs the scripts play on them. Nothing is searched
// for here: the runs were found when the levels were made (levels/README.md).
import { SHIPPED } from "../../levels/shipped.mjs";

/**
 * name, bytes; `opening` is the creator's clear and first record, `fast` a
 * challenger's better run.
 */
export const LEVELS = SHIPPED.map(({ name, level, opening, best }) => ({
  name, bytes: level, opening, fast: best,
}));
