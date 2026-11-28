// Test engine: matches played notes against the current item and records what happened.
// Pure logic (no DOM), so it can be tested in Node. Times are milliseconds (performance.now()).
//
// Every item must be played correctly before the caret moves on. A wrong note never advances:
// it counts against accuracy and the item is marked "corrected" once it is finally played.
// Memory and ear mode can rewind to the start of a group after a wrong note (see rewind).
import { midiOf } from "./music.js";

const pitchClass = (m) => ((m % 12) + 12) % 12;

export class TestEngine {
  /**
   * opts: {
   *   items, mode: "notes" | "time" | "zen" | "attack", chordWindow (ms),
   *   ignoreOctave: "off" | "keyboard" | "all", generateMore(count) -> items,
   *   isOutsideMidiRange(midi) -> bool (optional)
   * }
   */
  constructor(opts) {
    this.opts = opts;
    this.items = opts.items;
    this.states = this.items.map(() => "pending"); // pending | correct | corrected | missed (attack)
    this.state = "idle"; // idle | running | done
    this.index = 0;
    this.startTime = null;
    this.endTime = null;
    this.pausedAt = null; // see pause()
    this.presses = []; // { t, midi, correct }
    this.results = []; // { index, t, clean } (clean: no wrong note on the way)
    this.pitchStats = new Map(); // midi -> { pitch, attempts, misses }
    this.attempt = null;
    // Rewinds: items before replayUntil were already played once and are being played again.
    this.replayUntil = 0;
    this.firstStates = []; // state each item got the first time it was played
    this.carried = new Map(); // index -> wrong-note targets from attempts cut short by a rewind
  }

  get current() {
    return this.items[this.index];
  }

  /**
   * Handle a note-on. isHeld(midi) reports whether a note is still held down.
   * Returns { correct: bool, resolved: bool, started: bool } or null if the test is over.
   */
  noteOn(midi, source, now, isHeld) {
    if (this.state === "done" || !this.current) return null;
    const out = { correct: false, resolved: false, started: false };
    if (this.state === "idle") {
      this.state = "running";
      this.startTime = now;
      out.started = true;
    }

    const targets = this.current.notes.map(midiOf);
    const lenient = this.opts.ignoreOctave === "all" || (this.opts.ignoreOctave === "keyboard" && source === "keyboard");
    // A note the MIDI keyboard physically lacks is accepted in any octave.
    const anyOctave = (t) => lenient || (source === "midi" && !!this.opts.isOutsideMidiRange?.(t));
    const a = (this.attempt ??= { hits: new Map(), misses: new Set() });
    const hit = targets.findIndex((t) => t === midi || (anyOctave(t) && pitchClass(t) === pitchClass(midi)));

    out.correct = hit >= 0;
    // replay: played again after a rewind (a right note there doesn't count toward accuracy)
    this.presses.push({ t: now, midi, correct: out.correct, replay: this.index < this.replayUntil });
    if (out.correct) a.hits.set(hit, { time: now, midi, sticky: source === "screen" });
    else a.misses.add(this.#nearestTarget(targets, midi, a, lenient));

    if (out.correct && this.#satisfied(a, targets.length, now, isHeld)) out.resolved = this.#resolve(now);
    return out;
  }

  /**
   * Go back to item `to` (e.g. the start of a memory or ear group) after a wrong note: the items from
   * there have to be played again. Their first results stand (a replay adds no results or stats),
   * and the item where the mistake happened still counts as corrected.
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

  /** Time played so far: like now - startTime, but standing still while paused. */
  elapsed(now) {
    return (this.pausedAt ?? now) - this.startTime;
  }

  /**
   * Stop the clock while notes can't be played (flash: between batches). On resume the recorded times
   * move forward by the pause, so the pause counts toward neither the test's time nor its speed.
   */
  pause(now) {
    if (this.state === "running") this.pausedAt ??= now;
  }

  resume(now) {
    if (this.pausedAt == null) return;
    const d = now - this.pausedAt;
    this.pausedAt = null;
    this.startTime += d;
    for (const p of this.presses) p.t += d;
    for (const r of this.results) r.t += d;
    this.attempt?.hits.forEach((h) => (h.time += d));
  }

  finish(now) {
    if (this.state === "done") return;
    this.state = "done";
    this.endTime = now;
    this.attempt = null;
  }

  // A chord is complete when every note is held, was tapped on screen, or landed within the chord window.
  #satisfied(a, count, now, isHeld) {
    for (let i = 0; i < count; i++) {
      const h = a.hits.get(i);
      if (!h || !(h.sticky || isHeld(h.midi) || now - h.time <= this.opts.chordWindow)) return false;
    }
    return true;
  }

  // A wrong note is charged to the target the player most likely misread: the closest one not yet played.
  #nearestTarget(targets, midi, a, lenient) {
    const distance = (t) => (lenient ? Math.min(pitchClass(t - midi), pitchClass(midi - t)) : Math.abs(t - midi));
    const candidates = targets.map((t, i) => i).filter((i) => !a.hits.has(i));
    const pool = candidates.length ? candidates : targets.map((t, i) => i);
    return pool.reduce((best, i) => (distance(targets[i]) < distance(targets[best]) ? i : best));
  }

  /**
   * Attack mode: the current item reached the hit line before it was played. It is marked missed
   * (every note in it goes into the miss stats) but stays current: it still has to be played.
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

  #resolve(now) {
    if (this.index < this.replayUntil) {
      // Replaying after a rewind: restore the first result and move on.
      this.states[this.index] = this.firstStates[this.index] ?? "correct";
      this.index++;
      this.attempt = null;
      return true;
    }
    const a = this.attempt;
    this.carried.get(this.index)?.forEach((i) => a.misses.add(i));
    this.carried.delete(this.index);
    const missed = !!a.missed;
    const clean = !missed && a.misses.size === 0;
    this.current.notes.forEach((p, i) => {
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

    if (this.opts.mode === "notes" && this.index >= this.items.length) this.finish(now);
    else if (this.opts.generateMore && this.index > this.items.length - 30) {
      const more = this.opts.generateMore(100);
      this.items.push(...more);
      this.states.push(...more.map(() => "pending"));
    }
    return true;
  }
}
