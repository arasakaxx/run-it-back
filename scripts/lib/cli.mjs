// What every script that talks to the network does at the edges: readable
// errors, no process left behind, and a table of checks at the end.

/**
 * Call first. A failure prints one sentence and exits with 1; DEBUG=1 adds the
 * stack. The script gives up after `minutes`, and stops if the program that
 * started it is gone, so an interrupted run leaves nothing behind.
 */
export function guard({ minutes }) {
  const fail = (error) => {
    console.error(`\nStopped: ${error?.message ?? error}`);
    if (process.env.DEBUG) console.error(error);
    process.exit(1);
  };
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) {
    process.on(signal, () => process.exit(code));
  }
  const parent = process.ppid;
  setTimeout(() => fail(`this took longer than ${minutes} minutes`), minutes * 60_000).unref();
  setInterval(() => process.ppid === parent || process.exit(1), 2_000).unref();
}

/** Collects checks and prints them as a table. */
export class Checks {
  #rows = [];

  /** `check` returns details to show, or throws. */
  async run(what, check) {
    const row = { what, ok: false, detail: "" };
    this.#rows.push(row); // now, so that rows keep their order when run together
    try {
      row.detail = (await check()) ?? "";
      row.ok = true;
    } catch (error) {
      row.detail = error.message.split("\n")[0];
    }
  }

  /** Print every row and set the exit code. */
  report() {
    const width = Math.max(...this.#rows.map(({ what }) => what.length));
    for (const { what, ok, detail } of this.#rows) {
      console.log(`  ${ok ? "PASS" : "FAIL"}  ${what.padEnd(width)}  ${detail}`.trimEnd());
    }
    const failed = this.#rows.filter(({ ok }) => !ok).length;
    const total = this.#rows.length;
    console.log(failed ? `\n${failed} of ${total} checks FAILED.` : `\nAll ${total} checks passed.`);
    process.exitCode = failed ? 1 : 0;
  }
}
