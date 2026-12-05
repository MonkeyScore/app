// @ts-check
// Test engine: matches played notes against the current item and records what happened.
// Pure logic (no DOM), so it can be tested in Node. Times are milliseconds (performance.now()).
//
// Every item must be played correctly before the caret moves on. A wrong note never advances:
// it counts against accuracy and the item is marked "corrected" once it is finally played.
// Memory and ear mode can rewind to the start of a group after a wrong note (see rewind).
import { midiOf } from "./music.js";

/** @typedef {{ notes: import("./music.js").Pitch[] }} EngineItem */
/** @typedef {"pending" | "correct" | "corrected" | "missed"} ItemState */
/** @typedef {{ t: number, midi: number, correct: boolean, replay: boolean }} NotePress */
/** @typedef {{ index: number, t: number, clean: boolean, missed: boolean }} ItemResult */
/** @typedef {{ pitch: import("./music.js").Pitch, attempts: number, misses: number }} PitchStats */
/** @typedef {{ time: number, midi: number, sticky: boolean, exact: number, choices: number[] }} ChordHit */
/** @typedef {{ hits: Map<number, ChordHit>, misses: Set<number>, missed?: boolean }} Attempt */
/**
 * @template {EngineItem} Item
 * @typedef {Pick<import("./settings.js").Settings, "mode" | "chordWindow" | "ignoreOctave"> & {
 *   items: Item[], generateMore?: ((count: number) => Item[]) | null,
 *   finishOnLastItem?: boolean,
 *   isOutsideMidiRange?: ((midi: number) => boolean) | null,
 * }} EngineOptions
 */

/** @param {number} m */
const pitchClass = (m) => ((m % 12) + 12) % 12;

/** @template {EngineItem} Item */
export class TestEngine {
  /** @param {EngineOptions<Item>} opts */
  constructor(opts) {
    this.opts = opts;
    this.items = opts.items;
    /** @type {ItemState[]} */
    this.states = this.items.map(() => "pending");
    /** @type {"idle" | "running" | "done"} */
    this.state = "idle";
    this.index = 0;
    /** @type {number | null} */
    this.startTime = null;
    /** @type {number | null} */
    this.endTime = null;
    /** @type {number | null} */
    this.pausedAt = null; // see pause()
    /** @type {NotePress[]} */
    this.presses = [];
    /** @type {ItemResult[]} */
    this.results = [];
    /** @type {Map<number, PitchStats>} */
    this.pitchStats = new Map();
    /** @type {Attempt | null} */
    this.attempt = null;
    // Rewinds: items before replayUntil were already played once and are being played again.
    this.replayUntil = 0;
    /** @type {ItemState[]} */
    this.firstStates = []; // state each item got the first time it was played
    /** @type {Map<number, Set<number>>} */
    this.carried = new Map(); // index -> wrong-note targets from attempts cut short by a rewind
  }

  /** @returns {Item | undefined} */
  get current() {
    return this.items[this.index];
  }

  /**
   * Handle a note-on. isHeld(midi) reports whether a note is still held down.
   * @param {number} midi
   * @param {import("./input.js").InputSource} source
   * @param {number} now
   * @param {(midi: number) => boolean} isHeld
   */
  noteOn(midi, source, now, isHeld) {
    const item = this.current;
    if (this.state === "done" || !item) return null;
    const out = { correct: false, resolved: false, started: false };
    if (this.state === "idle") {
      this.state = "running";
      this.startTime = now;
      out.started = true;
    }

    const targets = item.notes.map(midiOf);
    const lenient = this.opts.ignoreOctave === "all" || (this.opts.ignoreOctave === "keyboard" && source === "keyboard");
    // A note the MIDI keyboard physically lacks is accepted in any octave.
    /** @param {number} t */
    const anyOctave = (t) => lenient || (source === "midi" && !!this.opts.isOutsideMidiRange?.(t));
    const a = (this.attempt ??= { hits: new Map(), misses: new Set() });
    const exact = targets.indexOf(midi);
    const choices = targets.flatMap((t, i) => t !== midi && anyOctave(t) && pitchClass(t) === pitchClass(midi) ? [i] : []);
    if (exact >= 0) choices.unshift(exact);

    out.correct = choices.length > 0;
    // replay: played again after a rewind (a right note there doesn't count toward accuracy)
    this.presses.push({ t: now, midi, correct: out.correct, replay: this.index < this.replayUntil });
    if (!out.correct) {
      const played = this.#matchChord([...a.hits.values()]);
      a.misses.add(this.#nearestTarget(targets, midi, played, lenient));
      return out;
    }
    a.hits.set(midi, { time: now, midi, sticky: source === "screen", exact, choices });
    const active = [...a.hits.values()].filter((h) => h.sticky || isHeld(h.midi) || now - h.time <= this.opts.chordWindow);
    if (this.#matchChord(active).size === targets.length) out.resolved = this.#resolve(now, a, item);
    return out;
  }

  /**
   * Go back to item `to` (e.g. the start of a memory or ear group) after a wrong note: the items from
   * there have to be played again. Their first results stand (a replay adds no results or stats),
   * and the item where the mistake happened still counts as corrected.
   * @param {number} to
   */
  rewind(to) {
    if (this.state !== "running") return;
    to = Math.max(0, Math.min(to, this.index));
    if (this.attempt?.misses.size && this.index >= this.replayUntil) {
      const carried = this.carried.get(this.index) ?? new Set();
      this.attempt.misses.forEach((i) => carried.add(i));
      this.carried.set(this.index, carried);
    }
    this.attempt = null;
    this.replayUntil = Math.max(this.replayUntil, this.index);
    for (let k = to; k < this.index; k++) this.states[k] = "pending";
    this.index = to;
  }

  /** Time played so far, with the clock frozen while paused.
   * @param {number} now
   */
  elapsed(now) {
    return (this.pausedAt ?? now) - (this.startTime ?? 0);
  }

  /**
   * Stop the clock while notes can't be played (flash: between batches). On resume the recorded times
   * move forward by the pause, so the pause counts toward neither the test's time nor its speed.
   * @param {number} now
   */
  pause(now) {
    if (this.state === "running") this.pausedAt ??= now;
  }

  /** @param {number} now */
  resume(now) {
    if (this.pausedAt == null) return;
    const d = now - this.pausedAt;
    this.pausedAt = null;
    this.startTime = (this.startTime ?? 0) + d;
    for (const p of this.presses) p.t += d;
    for (const r of this.results) r.t += d;
    this.attempt?.hits.forEach((h) => (h.time += d));
  }

  /** @param {number} now */
  finish(now) {
    if (this.state === "done") return;
    this.state = "done";
    this.endTime = this.pausedAt == null ? now : Math.min(now, this.pausedAt);
    this.attempt = null;
  }

  /** Give each MIDI pitch one target. Start with exact matches, then fill from octave fallbacks.
   * @param {ChordHit[]} hits
   */
  #matchChord(hits) {
    /** @type {Map<number, ChordHit>} */
    const matched = new Map();
    for (const h of hits) if (h.exact >= 0) matched.set(h.exact, h);

    /** @param {ChordHit} hit @param {Set<number>} visited @returns {boolean} */
    const assign = (hit, visited) => {
      const free = hit.choices.find((i) => !matched.has(i));
      if (free !== undefined) {
        matched.set(free, hit);
        return true;
      }
      // Make room only when no eligible target is free. A displaced hit must still have a target.
      for (const i of hit.choices) {
        if (visited.has(i)) continue;
        visited.add(i);
        const owner = matched.get(i);
        if (owner && assign(owner, visited)) {
          matched.set(i, hit);
          return true;
        }
      }
      return false;
    };
    for (const h of hits) if (h.exact < 0) assign(h, new Set());
    return matched;
  }

  /** A wrong note is charged to the closest target the player hasn't played.
   * @param {number[]} targets
   * @param {number} midi
   * @param {Map<number, ChordHit>} matched
   * @param {boolean} lenient
   */
  #nearestTarget(targets, midi, matched, lenient) {
    /** @param {number} t */
    const distance = (t) => (lenient ? Math.min(pitchClass(t - midi), pitchClass(midi - t)) : Math.abs(t - midi));
    const candidates = targets.map((t, i) => i).filter((i) => !matched.has(i));
    const pool = candidates.length ? candidates : targets.map((t, i) => i);
    return pool.reduce((best, i) => (distance(targets[i]) < distance(targets[best]) ? i : best));
  }

  /**
   * Attack mode: the current item reached the hit line before it was played. It is marked missed
   * (every note in it goes into the miss stats) but stays current: it still has to be played.
   * @param {number} now
   */
  miss(now) {
    if (this.state === "done" || !this.current) return;
    if (this.state === "idle") {
      this.state = "running";
      this.startTime = now;
    }
    this.attempt ??= { hits: new Map(), misses: new Set() };
    this.attempt.missed = true;
  }

  /** Whether the current item has been marked missed (attack mode). */
  get currentMissed() {
    return !!this.attempt?.missed;
  }

  /** @param {number} now @param {Attempt} a @param {Item} item */
  #resolve(now, a, item) {
    if (this.index < this.replayUntil) {
      // Replaying after a rewind: restore the first result and move on.
      this.states[this.index] = this.firstStates[this.index] ?? "correct";
      this.index++;
      this.attempt = null;
      return true;
    }
    this.carried.get(this.index)?.forEach((i) => a.misses.add(i));
    this.carried.delete(this.index);
    const missed = !!a.missed;
    const clean = !missed && a.misses.size === 0;
    item.notes.forEach((p, i) => {
      const m = midiOf(p);
      const stat = this.pitchStats.get(m) ?? { pitch: p, attempts: 0, misses: 0 };
      stat.attempts++;
      if (missed || a.misses.has(i)) stat.misses++;
      this.pitchStats.set(m, stat);
    });
    this.states[this.index] = missed ? "missed" : clean ? "correct" : "corrected";
    this.firstStates[this.index] = this.states[this.index];
    this.results.push({ index: this.index, t: now, clean, missed });
    this.index++;
    this.attempt = null;

    if ((this.opts.finishOnLastItem ?? this.opts.mode === "notes") && this.index >= this.items.length) this.finish(now);
    else if (this.opts.generateMore && this.index > this.items.length - 30) {
      const more = this.opts.generateMore(100);
      this.items.push(...more);
      this.states.push(...more.map(() => /** @type {const} */ ("pending")));
    }
    return true;
  }
}
