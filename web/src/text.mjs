// Numbers, dates and refusals in words a newcomer can read.
import { TICKS_PER_SECOND } from "./clock.mjs";

const STROOPS = 10_000_000n;
export const SECONDS_PER_LEDGER = 5; // about; testnet closes a ledger roughly every five seconds

export const seconds = (ticks) => (ticks / TICKS_PER_SECOND).toFixed(3);
export const count = (n) => n.toLocaleString("en-US");
export const plural = (n, word) => `${count(n)} ${word}${n === 1 ? "" : "s"}`;
export const shortAddress = (address) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/** Stroops (a bigint) as XLM. */
export function xlm(stroops) {
  const whole = stroops / STROOPS;
  const rest = String(stroops % STROOPS).padStart(7, "0").replace(/0+$/, "");
  return `${whole.toLocaleString("en-US")}${rest ? `.${rest.slice(0, 2)}` : ""}`;
}
export const toStroops = (amount) => BigInt(Math.round(amount * 100)) * (STROOPS / 100n);

export const explorer = {
  tx: (id) => `https://stellar.expert/explorer/testnet/tx/${id}`,
  contract: (id) => `https://stellar.expert/explorer/testnet/contract/${id}`,
  account: (id) => `https://stellar.expert/explorer/testnet/account/${id}`,
};

/** When a ledger closes, estimated from `latest` = { ledger, at } (at in ms). */
export const timeOfLedger = (ledger, latest) =>
  new Date(latest.at + (ledger - latest.ledger) * SECONDS_PER_LEDGER * 1000);

export const dateTime = (date) =>
  date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function timeLeft(date, now = Date.now()) {
  const minutes = Math.floor((date - now) / 60_000);
  if (minutes < 0) return "ended";
  if (minutes < 2) return "a minute left";
  if (minutes < 120) return `${minutes} minutes left`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} hours left`;
  return `${Math.floor(minutes / 1440)} days left`;
}

/** Every refusal of the hub, by its error code (see HUB_ERRORS in the client). */
const REFUSALS = {
  1: "The prize is too small. The contract asks for more the longer a level takes, because every open level has to be replayed when the engine changes.",
  2: "The contract accepts bounties from about 1 minute to 30 days long.",
  3: "Every open bounty slot is taken. Once a finished level is paid out, a slot becomes free.",
  4: "The contract could not replay this run on this level.",
  5: "The contract replayed the run and it did not reach the goal, so it does not count.",
  6: "This hub did not publish that level.",
  7: "New claims are closed. They stop a few minutes before the deadline, so that nobody can copy a run revealed at the last second. You can still play for fun.",
  8: "This level was published by your own account. A creator cannot win their own prize: their clear is the time to beat.",
  9: "The deadline has passed, so the record can no longer change.",
  10: "The contract has no sealed run from you on this level.",
  11: "A sealed run can be opened from the next ledger on, a few seconds later.",
  12: "The run does not match what was sealed.",
  13: "The contract replayed your run, but it is not faster than the record. Someone may have got there first; on a tie the earlier claim keeps the record.",
  14: "The deadline has not passed yet, so the prize cannot be paid out.",
  15: "This prize has already been paid out.",
  16: "No new engine is proposed.",
  17: "The proposed engine is still in its waiting period.",
  18: "The proposed engine changes a level or a record, so the contract refuses it.",
  19: "The open levels together would take too long to replay in one engine upgrade. Publish a shorter clear, or wait until a finished level is paid out.",
  20: "This level no longer runs the hub's engine, so the contract does not accept results from it.",
  21: "The hub was set up with limits outside the allowed range.",
};

/** Any error from the chain code -> one or two plain sentences. */
export function explain(error) {
  if (REFUSALS[error?.code]) return REFUSALS[error.code];
  if (error?.offline) return "Stellar testnet did not answer. Check the connection and try again; nothing is lost.";
  if (/resulting balance is not within|insufficient|underfunded/i.test(error?.message ?? "")) {
    return "Your test account does not hold enough XLM for this.";
  }
  return `Something went wrong: ${error?.message ?? error}`;
}

export const CAUSES = {
  spike: "Spikes", hazard: "Hit by a burr", fall: "Fell", none: "",
};
