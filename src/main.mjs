// Puts the page together. The game starts from files that ship with the site;
// the network code loads afterwards and can fail without stopping play.
import { BUTTON, loadEngine } from "../vendor/engine.mjs";
import { Claims } from "./claims.mjs";
import { Input, bindTouchPad } from "./input.mjs";
import { Renderer } from "./renderer.mjs";
import { sceneOf } from "./scenery.mjs";
import { openLevel } from "./run.mjs";
import { Sound } from "./sound.mjs";
import { Stage } from "./stage.mjs";
import { ownKey, store } from "./store.mjs";
import { World, mine } from "./world.mjs";
import { dateTime, explain, explorer, shortAddress, xlm } from "./text.mjs";
import { $, button, during, h, link } from "./ui/dom.mjs";
import { showEngine } from "./ui/engine.mjs";
import { Film } from "./ui/film.mjs";
import { Hud } from "./ui/hud.mjs";
import { showLevels } from "./ui/levels.mjs";
import { ResultCard } from "./ui/result.mjs";

const REFRESH_MS = 30_000;
const CARD_DELAY_MS = 650;
const SPACE_AGAIN_MS = 900; // a jump held or mashed at the lantern must not skip the result
const PANELS = ["levels", "make", "engine", "how"];
const claimOver = (claim) => claim.step === "done" || claim.refused !== undefined;
const NOTHING_KEPT = "This browser does not let the page keep data. You can play, but best times, drafts and your test account are lost when you leave.";
const NO_ROOM = "This browser has no room left for the page's data. Nothing is lost while this tab stays open, but new best times, drafts and claims will be gone when you close it. Save a draft as a file to keep it.";
const LEVEL_ADDRESS = /^C[A-Z2-7]{55}$/;

class App {
  level = null; // the published level being played, or null while testing a draft
  draft = null; // { bytes } while testing a draft
  #editor = null;
  #first = true;
  #moving = false;
  #clearedAt = 0;
  #cardTimer = 0;

  constructor(engine) {
    this.engine = engine;
    this.touchScreen = false;
    this.sound = new Sound();
    this.hud = new Hud();
    this.world = new World(() => this.#worldChanged());
    this.claims = new Claims({ store, onChange: (claim) => this.#claimChanged(claim) });
    this.input = new Input({ shortcuts: this.#shortcuts(), onDevice: (device) => this.#setDevice(device) });
    this.renderer = new Renderer($("game"));
    this.stage = new Stage({
      engine, renderer: this.renderer, input: this.input, sound: this.sound,
      on: {
        attempt: () => this.#attempt(), death: (cause) => this.#died(cause), clear: (run) => this.#cleared(run),
        star: (split) => this.hud.star(split), frame: () => this.#frame(),
      },
    });
    this.result = new ResultCard(this);
    this.film = new Film(this.stage, () => this.stopWatching());
    store.onFull = () => {
      if (this.noticeAbout !== "full") this.notify(NO_ROOM, "OK", undefined, "full");
    };
    window.addEventListener("storage", (event) => {
      if (ownKey(event) !== "claims") return;
      const level = this.lastClaim?.level ?? this.level?.address;
      if (level) this.claims.changedElsewhere(level);
    });
    this.#wire();
  }

  // --- choosing what to play ---------------------------------------------

  /** Play a published level, by its contract address. */
  play(address) {
    const level = this.world.levels.get(address);
    this.#leave();
    this.draft = null;
    this.level = level;
    this.lastPlayed = address;
    this.stage.load(level.bytes, level.record.inputs, sceneOf(level.info.id));
    this.stage.ghostVisible = this.ghostWanted && mine.played(address);
    const url = new URL(location.href);
    url.searchParams.set("level", address);
    url.hash = "";
    history.replaceState(null, "", url);
    this.#describe();
  }
  testDraft() {
    this.#leave();
    this.level = null;
    this.draft = { bytes: this.#editor.bytes };
    this.stage.load(this.draft.bytes, this.#editor.clear?.inputs);
    this.stage.ghostVisible = this.ghostWanted;
    this.#describe();
  }
  #leave() {
    clearTimeout(this.#cardTimer);
    this.film.stop();
    this.result.close();
    for (const panel of document.querySelectorAll("dialog[open]")) panel.close();
  }
  #describe() {
    const { level, draft, stage } = this;
    this.hud.describe({ level, name: level?.name ?? (stage.level.name || "Untitled"), phase: level && this.world.phaseOf(level) });
    $("back-to-editor").hidden = !draft;
    $("watch").hidden = !stage.ghost?.cleared;
    $("ghost").hidden = !stage.ghost?.cleared;
    this.#showGhostSwitch();
  }
  nextLevel() {
    return this.level && this.world.after(this.level.address);
  }
  retry() {
    clearTimeout(this.#cardTimer);
    this.film.stop();
    this.result.close();
    this.stage.retry();
    if (this.lastClaim && !claimOver(this.lastClaim)) this.#claimChanged(this.lastClaim); // keep it in sight
  }

  // --- what happens on the stage -------------------------------------------

  #attempt() {
    const { stage, level } = this;
    this.#moving = false;
    if (level) this.#syncGhost();
    stage.guided = level !== null && !mine.best(level.address);
    this.hud.attempt(stage.attempts, {
      first: this.#first && stage.attempts === 1, stars: stage.level.stars.length,
      touch: document.body.classList.contains("touch"), learnt: store.get("learnt", false),
    });
  }
  /** The record may have changed on the chain; never swap the ghost during a run. */
  #syncGhost() {
    const { inputs } = this.level.record;
    if (this.stage.ghost?.inputs !== inputs) this.stage.setGhost(inputs);
  }
  #died(cause) {
    this.hud.died(cause);
    this.#afterRun();
  }
  /** The ghost joins once the visitor has met the level without it. */
  #afterRun() {
    if (this.level) mine.play(this.level.address);
    this.stage.ghostVisible = this.ghostWanted;
    this.#showGhostSwitch();
  }
  #cleared(run) {
    store.set("learnt", true);
    this.#clearedAt = performance.now();
    this.#afterRun();
    const { level } = this;
    if (level) {
      this.sound.clear(run.ticks < level.record.ticks);
      mine.cleared(level.address, run);
    } else {
      this.sound.clear(false);
      this.#editor.cleared(run);
    }
    this.#cardTimer = setTimeout(() => {
      if (level) this.result.cleared(run);
      else this.result.draftCleared({ ...run, level: this.draft.bytes });
    }, CARD_DELAY_MS);
  }

  #frame() {
    const { stage, hud, film, result } = this;
    hud.tick(stage.ticks);
    film.update();
    if (stage.phase === "running" && !this.#moving) {
      this.#moving = true; // a slow frame can run several ticks, so do not look for tick 1
      this.#first = false;
      hud.started();
    }
    if (stage.phase === "running" && stage.atDarkLantern) hud.needFireflies();
    if (stage.phase === "cleared" && result.showing === "result" && !stage.paused) {
      const pressed = this.input.takeTap() & BUTTON.JUMP;
      const beaten = this.level && stage.attempt.now.tick < this.level.record.ticks;
      if (pressed && !beaten && performance.now() - this.#clearedAt > SPACE_AGAIN_MS) this.retry();
    }
  }

  // --- ghost and replay ------------------------------------------------------

  get ghostWanted() {
    return store.get("ghost", true);
  }
  #toggleGhost() {
    const wanted = !this.stage.ghostVisible;
    store.set("ghost", wanted);
    this.stage.ghostVisible = wanted;
    this.#showGhostSwitch();
  }
  #showGhostSwitch() {
    const on = this.stage.ghostVisible;
    $("ghost").setAttribute("aria-pressed", String(on));
    $("ghost").lastElementChild.textContent = on ? "Ghost on" : "Ghost off";
  }
  watch() {
    if (!this.stage.ghost?.cleared) return;
    clearTimeout(this.#cardTimer);
    this.result.close();
    const whose = this.level ? `The record by ${this.who(this.level.record.holder)}` : "Your clear";
    this.film.start(this.stage.ghost.inputs, whose, this.level !== null);
    this.#gate();
  }
  stopWatching() {
    this.film.stop();
    this.#gate();
  }

  // --- the chain -----------------------------------------------------------------

  /** The network code, loaded on demand. Throws if it cannot be loaded. */
  async chain() {
    if (!this.world.chain) await this.world.refresh();
    if (!this.world.chain) throw this.world.trouble;
    return this.world.chain;
  }
  /** This browser's test account, if it has one: { address }. */
  player() {
    const address = store.get("address", null);
    return address && { address };
  }
  who(address) {
    if (address === this.player()?.address) return "you";
    const { info } = this.level ?? {};
    return address === info?.creator ? `the creator, ${shortAddress(address)}` : shortAddress(address);
  }

  async claim(run) {
    const { address, name, record } = this.level;
    const chain = await this.chain();
    const { account, newSalt } = await import("./chain.mjs");
    const player = account.getOrMake();
    await this.#untilOver(this.claims.start({
      player: player.address, level: address, name, inputs: run.inputs, ticks: run.ticks, previous: record.ticks, salt: newSalt(),
    }, await this.#claimTools(chain)));
  }
  async resume(claim) {
    try {
      await this.#untilOver(this.claims.carryOn(claim.level, await this.#claimTools(await this.chain())));
    } catch (error) {
      claim.trouble = { message: error.message, offline: Boolean(error.offline) };
      this.#claimChanged(claim);
    }
  }
  async #claimTools(chain) {
    const { account, commitmentFor } = await import("./chain.mjs");
    return { chain, account: account.getOrMake(), commitmentFor };
  }
  async #untilOver(work) {
    const claim = await work;
    if (claim.step === "done") this.sound.confirm();
    await this.world.refreshLevel(claim.level).catch(() => {}); // the list catches up later
  }
  #claimChanged(claim) {
    if (claim.step === "done") this.world.taken(claim);
    const pill = $("claim-pill");
    pill.textContent = claim.step === "done" ? "Record claimed" : claim.refused !== undefined ? "Claim refused" : claim.trouble ? "Claim paused" : "Claiming…";
    const watched = this.result.showing === "claim";
    pill.hidden = watched;
    pill.onclick = () => {
      pill.hidden = true;
      this.result.showClaim(claim);
    };
    if (watched) this.result.showClaim(claim);
    this.lastClaim = claim;
  }

  /** Pay out a finished bounty. Anyone may do this, for anyone. */
  async settle(level, element) {
    await during(element, "Paying out…", async () => {
      let content;
      let title = "Prize paid out";
      try {
        const chain = await this.chain();
        const { account } = await import("./chain.mjs");
        const payer = account.getOrMake();
        await chain.fund(payer.address);
        const sent = await chain.send("settle", { level: level.address }, payer);
        content = h("p", { class: "good" }, `The contract paid ${xlm(level.info.pot)} XLM to ${sent.value === payer.address ? "you" : shortAddress(sent.value)}. `, link("See the transaction", explorer.tx(sent.txHash)));
        this.sound.confirm();
      } catch (error) {
        title = "Not paid out";
        content = h("p", { class: "bad" }, explain(error));
      }
      await this.world.refreshLevel(level.address).catch(() => {});
      this.#leave();
      this.result.message(title, content);
    });
  }

  async publish({ bytes, clear, pot, ledgers }, say) {
    const chain = await this.chain();
    const { account } = await import("./chain.mjs");
    const creator = account.getOrMake();
    await chain.fund(creator.address);
    const args = { creator: creator.address, level: bytes, inputs: clear.inputs, pot, duration_ledgers: ledgers };
    say("The contract is replaying your clear and creating the level. About 5 seconds…");
    let signed = 0;
    const sent = await chain.send("create_level", args, creator, () => {
      if (++signed > 1) say(`The ledger changed while this was on its way, so it is signed and sent again (try ${signed})…`);
    });
    say("Published. Reading it back from the chain…");
    await this.world.refreshLevel(sent.value);
    this.sound.confirm();
    return { address: sent.value, txHash: sent.txHash, creator: creator.address };
  }
  linkTo(address) {
    return `${location.origin}${location.pathname}?level=${address}`;
  }

  #worldChanged() {
    const { world } = this;
    if (this.level) {
      this.level = world.levels.get(this.level.address);
      if (this.stage.phase === "ready") this.#syncGhost();
      this.#describe();
    }
    if (world.trouble && !world.live) {
      this.notify(`Offline play. Stellar testnet is not answering, so the records here are from ${dateTime(world.snapshotDate)}.`, "Try again", () => world.refresh());
    } else if (world.live && this.noticeAbout === "offline") this.notify("");
    if ($("levels").open) showLevels(this);
  }

  notify(text, action, onclick, about = "offline") {
    const notice = $("notice");
    this.noticeAbout = about;
    notice.hidden = !text;
    notice.firstElementChild.textContent = text;
    notice.lastElementChild.textContent = action ?? "Close";
    notice.lastElementChild.onclick = () => {
      notice.hidden = true;
      onclick?.();
    };
  }

  // --- the editor -------------------------------------------------------------------

  async #openEditor() {
    if (!this.#editor) {
      const { Editor } = await import("./ui/editor.mjs");
      this.#editor = new Editor(this);
    }
    this.#editor.refresh();
  }
  backToEditor() {
    this.#leave();
    const last = this.world.first();
    this.play(this.lastPlayed ?? last.address);
    this.openPanel("make");
  }
  async publishDraft() {
    const { bytes, clear, level } = this.#editor;
    if (!clear) return;
    const { showPublish } = await import("./ui/publish.mjs");
    showPublish(this, { bytes, clear, name: level.name, level: openLevel(bytes) });
    $("make").close();
    $("publish").showModal();
    this.#gate();
  }

  // --- the page ------------------------------------------------------------------------

  async openPanel(id) {
    for (const other of document.querySelectorAll("dialog[open]")) other.close();
    if (id === "make") await this.#openEditor();
    $(id).showModal();
    this.#gate();
    if (id === "levels") showLevels(this);
    if (id === "engine") showEngine(this);
    if (id === "how") this.#showAccount();
  }
  async #showAccount() {
    const info = $("account-info");
    const player = this.player();
    if (!player) {
      return info.replaceChildren(h("p", {}, "You do not have one yet. The first time you claim a record or publish a level, this page makes a free Stellar testnet account and keeps its key in this browser. There is nothing to install and nothing to pay."));
    }
    const balance = h("dd", {}, "asking…");
    info.replaceChildren(
      h("p", {}, "This page made a Stellar testnet account for you. Its key is kept in this browser only, unprotected, so never send real money to it. Clearing your browser data deletes it."),
      h("dl", { class: "facts" }, h("dt", {}, "Address"), h("dd", {}, link(player.address, explorer.account(player.address))), h("dt", {}, "Balance"), balance));
    try {
      const amount = await (await this.chain()).balance(player.address);
      balance.textContent = amount === null ? "not on the network yet" : `${xlm(amount)} test XLM`;
    } catch (error) {
      balance.textContent = explain(error);
    }
  }

  /** Keys go to the game only while the game is in front. */
  #gate() {
    const covered = document.querySelector("dialog[open]") !== null;
    this.stage.paused = covered;
    this.input.enabled = !covered && !this.film.open;
    this.input.clear();
  }

  #shortcuts() {
    const inGame = (action) => () => {
      if (!document.querySelector("dialog[open]")) action();
    };
    return {
      KeyR: inGame(() => this.retry()),
      KeyN: inGame(() => {
        const next = this.result.open && this.nextLevel();
        if (next) this.play(next.address);
      }),
      KeyG: inGame(() => this.#toggleGhost()),
      KeyV: inGame(() => (this.film.open ? this.stopWatching() : this.watch())),
      KeyM: inGame(() => this.#setMuted(!this.sound.muted)),
      Escape: inGame(() => (this.film.open ? this.stopWatching() : this.result.open && this.retry())),
    };
  }
  #setMuted(muted) {
    this.sound.setMuted(muted);
    $("mute").textContent = muted ? "Sound off" : "Sound on";
    $("mute").setAttribute("aria-pressed", String(muted));
  }
  #setDevice(device) {
    const touch = device === "touch" || this.touchScreen; // a phone keeps its buttons, whatever else is connected
    if (touch !== document.body.classList.contains("touch")) {
      document.body.classList.toggle("touch", touch);
      $("pad").hidden = !touch;
    }
  }

  /** The numbers, the film's controls and the touch buttons must not hide the bear. */
  #clearView() {
    const stage = $("stage").getBoundingClientRect();
    const boxOf = (id) => $(id).getBoundingClientRect();
    const atTop = [boxOf("hud"), boxOf("tools")].filter(({ height, top }) => height > 0 && top >= stage.top && top < stage.top + stage.height / 3);
    const top = Math.round(Math.max(...atTop.map(({ bottom }) => bottom - stage.top), 40) + 4);
    const upright = innerHeight > innerWidth;
    const [film, pad] = [boxOf("film").height, boxOf("pad").height];
    this.renderer.setCovered({ top, bottom: this.film.open ? film + 16 : upright && pad ? pad + 24 : pad / 2 });
  }

  #wire() {
    for (const element of document.querySelectorAll("[data-open]")) {
      element.addEventListener("click", () => this.openPanel(element.dataset.open));
    }
    for (const panel of document.querySelectorAll("dialog")) {
      panel.addEventListener("close", () => {
        this.#gate();
        // Otherwise the focus goes back to the button in the bar, and Space would press it again.
        if (!document.querySelector("dialog[open]")) $("game").focus();
      });
      panel.addEventListener("click", (event) => {
        if (event.target === panel || event.target.matches("[data-close]")) panel.close();
      });
    }
    $("home").addEventListener("click", () => this.play(this.world.first().address));
    $("restart").addEventListener("click", () => this.retry());
    $("ghost").addEventListener("click", () => this.#toggleGhost());
    $("watch").addEventListener("click", () => this.watch());
    $("back-to-editor").addEventListener("click", () => this.backToEditor());
    $("mute").addEventListener("click", () => this.#setMuted(!this.sound.muted));
    this.#setMuted(this.sound.muted);
    document.addEventListener("click", (event) => {
      if (event.target.closest("button")) this.sound.press();
    });
    bindTouchPad($("pad"), this.input);
    this.touchScreen = matchMedia("(pointer: coarse)").matches;
    if (this.touchScreen) this.#setDevice("touch");
    window.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch") this.#setDevice("touch");
    });
    const fit = new ResizeObserver(() => {
      this.#clearView();
      this.renderer.resize();
    });
    for (const id of ["game", "film", "pad", "tools"]) fit.observe($(id));
    this.#gate();
  }

  // --- start -----------------------------------------------------------------------------

  async start() {
    if (this.world.list().length === 0 && !((await this.world.refresh()) && this.world.list().length)) {
      throw new Error(this.world.trouble
        ? "this copy of the site has no levels of its own, and Stellar testnet did not answer"
        : "there is no level on this hub yet");
    }
    const wanted = new URL(location.href).searchParams.get("level");
    const panel = location.hash.slice(1);
    const known = this.world.levels.has(wanted);
    this.play(known ? wanted : this.world.first().address);
    if (PANELS.includes(panel)) this.openPanel(panel);
    if (!store.lasting) this.notify(NOTHING_KEPT, "OK", undefined, "storage");
    // The first frames come first; the network code is 160 KB and can wait for them.
    setTimeout(() => this.#connect(known ? null : wanted), 250);
  }
  async #connect(wanted) {
    if (wanted && !LEVEL_ADDRESS.test(wanted)) {
      this.notify("That link does not name a level, so here is the first one.", "OK", undefined, "link");
      wanted = null;
    }
    const answered = await this.world.refresh();
    if (wanted && this.world.levels.has(wanted)) this.play(wanted);
    else if (wanted && answered) this.notify("That level is not on this hub, so here is the first one.", "OK", undefined, "link");
    for (const claim of this.claims.unfinished()) this.resume(claim);
    setInterval(() => {
      if (document.hidden || this.stage.phase === "running" || !this.level) return;
      this.world.refreshLevel(this.level.address).catch(() => {});
    }, REFRESH_MS);
  }
}

try {
  const app = new App(await loadEngine(new URL("../vendor/engine.wasm", import.meta.url)));
  await app.start();
  window.runItBack = app; // for the console and the browser tests; the page itself never reads it
} catch (error) {
  console.error(error);
  document.body.append(h("p", { class: "noscript" }, `The game could not start: ${error.message}.${window.WebAssembly && document.body.showPopover ? "" : " It needs a browser from 2023 or later with WebAssembly."}`, " ", button("Try again", () => location.reload())));
}
