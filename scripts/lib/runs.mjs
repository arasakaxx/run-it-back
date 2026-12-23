// Runs for the scripts: a fast one, and a slower one for the creator so that
// there is something to beat.
import { solve } from "../../tools/solver.mjs";
import { LEVELS } from "../../levels/levels.mjs";

const HEAD_START = 30; // ticks: half a second

/** Every hand-made level with a fast run and the creator's opening run. */
export function levelsWithRuns(engine) {
  return LEVELS.map(({ name, bytes }) => {
    const fast = solve(engine, bytes);
    const opening = solve(engine, bytes, { wait: HEAD_START, shave: false });
    if (!fast || !opening) throw new Error(`the solver found no run for ${name}`);
    if (engine.replay(bytes, opening).ticks <= engine.replay(bytes, fast).ticks) {
      throw new Error(`the opening run of ${name} is not slower`);
    }
    return { name, bytes, fast, opening };
  });
}
