// @ts-check
import { TestEngine } from "./engine.js";
import { bestKey, configKey, loadPbs, loadResults, recordPlayTime, recordTestStart, saveResult } from "./history.js";
import { createLessonRun, LESSON_LENGTH, loadLessonProgress, saveLessonProgress } from "./lessons.js";
import { generationFor, rankStatus } from "./levels.js";
import { midiRange } from "./midi-range.js";
import { generateItems, keyAlter, resolveKey } from "./music.js";
import { createHarmonyPractice } from "./harmony-practice.js";
import { createMelodicStream } from "./melody.js";
import { pieceItems, randomPiece } from "./pieces.js";
import { computeResults } from "./results.js";
import { isFlash } from "./settings.js";
import { groupSize, wholeGroups } from "./test-groups.js";

/** @typedef {import("./settings.js").Settings} Settings */
/** @typedef {Settings & { flash: boolean, pieceId?: string }} RunConfig */
/** @typedef {"advance" | "fade-out" | "return" | "enter" | "retry"} FlashPhase */
/** @typedef {{ phase: "spring", start: number, from: number, to: number } | { phase: "ramp", start: number }} AttackRecovery */
/**
 * @typedef {{ lives: number, startNpm: number, npm: number, peak: number, distance: number | null,
 *   last: number, recover?: AttackRecovery | null }} AttackState
 */
/** @typedef {{ index: number, done: number, auto: number, beat: number, batch: number, answer: number | null, group: number }} EarTempoSample */
/** @typedef {{ clean: number, saved: import("./lessons.js").LessonProgress | null }} LessonSummary */
/** @typedef {{ results: ReturnType<typeof computeResults>, rank: ReturnType<typeof rankStatus>, isPb: boolean }} PracticeSummary */
/** @typedef {LessonSummary | PracticeSummary} RunSummary */
/** @typedef {string | number} TimerKey */
/**
 * @typedef {{ cfg: RunConfig, fifths: number, minor: boolean, harmonic: boolean,
 *   genOpts: import("./music.js").GenerationOptions, engine: TestEngine<import("./music.js").PracticeItem>,
 *   attack: AttackState | null, lesson: ReturnType<typeof createLessonRun> | null, piece: import("./pieces.js").Piece | null,
 *   timers: ReturnType<typeof runTimers>, earSequence: ReturnType<typeof runTimers>,
 *   pace: number | null, revealed: Set<number>, wrongs: Map<number, number>, lastFound: number,
 *   cheated?: boolean, hinted?: boolean, lightIndex?: number, flashPause?: FlashPhase | null,
 *   flashPreview?: boolean, earPlayStart?: number, earPlayEnd?: number,
 *   groupStart?: number, answerAfter?: number | null, earTempoPending?: EarTempoSample | null,
 *   stopTimers: () => void, complete: () => RunSummary | null, dispose: (now?: number) => void,
 * }} TestRun
 */

export const ATTACK_LIVES = 3;
/** @param {Pick<TestRun, "cfg" | "hinted">} run */
export const hintsUsed = ({ cfg, hinted }) => cfg.keyLights === "current" || !!hinted;

/** @param {RunConfig} cfg */
function paceFor(cfg) {
  if (cfg.mode === "attack" || cfg.paceCaret === "off") return null;
  if (cfg.paceCaret === "custom") return cfg.paceCaretNpm;
  if (cfg.paceCaret === "pb") {
    /** @type {Record<string, { npm?: number }>} */
    const bests = loadPbs();
    return bests[bestKey(cfg, rankStatus(cfg))]?.npm ?? null;
  }
  const key = configKey(cfg);
  /** @type {{ config?: string, npm: number }[]} */
  const results = loadResults();
  const recent = results.filter((r) => r.config === key && r.npm > 0).slice(-10);
  return recent.length ? recent.reduce((sum, r) => sum + r.npm, 0) / recent.length : null;
}

function runTimers() {
  /** @type {Map<TimerKey, () => void>} */
  const active = new Map();
  /** @param {TimerKey} key */
  const cancel = (key) => {
    active.get(key)?.();
    active.delete(key);
  };
  /**
   * @template {unknown[]} Args
   * @param {TimerKey} key
   * @param {(...args: Args) => void} callback
   * @param {(fire: (...args: Args) => void) => number} start
   * @param {(id: number) => void} stop
   */
  const once = (key, callback, start, stop) => {
    cancel(key);
    const id = start((...args) => {
      active.delete(key);
      callback(...args);
    });
    active.set(key, () => stop(id));
  };
  return {
    cancel,
    /** @param {TimerKey} key @param {() => void} callback @param {number} delay */
    timeout(key, callback, delay) {
      once(key, callback, (fire) => setTimeout(fire, delay), clearTimeout);
    },
    /** @param {TimerKey} key @param {FrameRequestCallback} callback */
    frame(key, callback) {
      once(key, callback, (fire) => requestAnimationFrame(fire), (id) => cancelAnimationFrame(id));
    },
    /** @param {TimerKey} key @param {() => void} callback @param {number} delay */
    interval(key, callback, delay) {
      cancel(key);
      const id = setInterval(callback, delay);
      active.set(key, () => clearInterval(id));
    },
    clear() {
      for (const key of active.keys()) cancel(key);
    },
  };
}

/**
 * @param {Settings} config
 * @param {import("./lessons.js").LessonDefinition | null} [lessonDefinition]
 * @param {import("./pieces.js").Piece | null} [selectedPiece]
 * @returns {TestRun}
 */
export function createTestRun(config, lessonDefinition, selectedPiece) {
  const cfg = { ...config, flash: false };
  const lesson = lessonDefinition
    ? createLessonRun(lessonDefinition, loadLessonProgress()[lessonDefinition.id]?.attempts, Math.random, cfg.generation)
    : null;
  const piecesMode = !lesson && cfg.material === "pieces";
  const piece = piecesMode ? (selectedPiece === undefined ? randomPiece(cfg, null) : selectedPiece) : null;
  if (lesson) Object.assign(cfg, lesson.cfg, {
    material: "generated", mode: "notes", notesCount: LESSON_LENGTH, memory: false, ear: false, ignoreOctave: "off", fitRange: false,
    keyLights: "off", paceCaret: "off",
  });
  else if (piecesMode) Object.assign(cfg, {
    mode: "notes", pieceId: piece?.id, clef: piece?.staff ?? "treble", keySignature: piece?.key ?? 0,
    generation: "random", chords: false, ledgerLines: 2,
  });
  else cfg.generation = generationFor(cfg);
  cfg.flash = isFlash(cfg);
  const { fifths, minor, harmonic } = resolveKey(cfg.keySignature);
  const scoreItems = piecesMode ? (piece ? pieceItems(piece) : []) : null;
  if (scoreItems) {
    cfg.accidentals = scoreItems.some(({ notes: [p] }) => p.alter !== keyAlter(fifths, p.step)) ? "chromatic" : "diatonic";
  }
  const range = cfg.fitRange && midiRange.isKnown() ? midiRange.get() : null;
  /** @type {import("./music.js").GenerationOptions} */
  const genOpts = {
    clef: cfg.clef,
    fifths,
    minor,
    harmonic,
    accidentals: cfg.accidentals,
    ledgerLines: cfg.ledgerLines,
    maxLeap: cfg.maxLeap === "any" ? Infinity : cfg.maxLeap,
    chords: cfg.chords,
    chordStyle: cfg.chordStyle,
    maxChordNotes: cfg.maxChordNotes,
    chordPower: cfg.chordPower,
    midiRange: range ? [range.low, range.high] : null,
  };
  const length = cfg.mode === "notes" ? wholeGroups(cfg.notesCount, groupSize(cfg)) : Infinity;
  const melodic = !lesson && cfg.generation === "melodic";
  const harmony = !lesson && cfg.generation === "harmony";
  const batch = cfg.ear || cfg.memory ? groupSize(cfg) : cfg.harmonyBatch;
  const stream = harmony ? createHarmonyPractice(genOpts, cfg, batch) : melodic ? createMelodicStream(genOpts, { length }) : null;
  /** @param {number} count */
  const generate = (count) => melodic || harmony ? stream?.take(count) ?? [] : generateItems(count, genOpts);
  const engine = new TestEngine({
    items: scoreItems ?? lesson?.items ?? generate(cfg.mode === "notes" ? length : 100),
    mode: cfg.mode,
    chordWindow: cfg.chordWindow,
    ignoreOctave: cfg.ignoreOctave,
    finishOnLastItem: piecesMode || cfg.mode === "notes",
    isOutsideMidiRange: lesson ? null : (midi) => midiRange.isOutside(midi),
    generateMore: piecesMode || cfg.mode === "notes" || ((melodic || harmony) && !stream) ? null : generate,
  });
  const attack = cfg.mode === "attack"
    ? { lives: ATTACK_LIVES, startNpm: cfg.attackSpeed, npm: cfg.attackSpeed, peak: cfg.attackSpeed, distance: null, last: 0 }
    : null;
  const timers = runTimers();
  const earSequence = runTimers();
  /** @type {RunSummary | undefined} */
  let summary;
  let disposed = false;
  /** @type {TestRun} */
  const run = {
    cfg, fifths, minor, harmonic, genOpts, engine, attack, lesson, piece, timers, earSequence,
    pace: paceFor(cfg), revealed: new Set(), wrongs: new Map(), lastFound: 0,
    stopTimers() {
      timers.clear();
      earSequence.clear();
    },
    complete() {
      if (engine.state !== "done") return null;
      if (!summary) {
        run.stopTimers();
        summary = completeRun(run);
      }
      return summary;
    },
    dispose(now = performance.now()) {
      if (disposed) return;
      disposed = true;
      run.stopTimers();
      if (engine.state === "done") run.complete();
      else if (engine.state === "running" && !run.cheated && !lesson) {
        recordTestStart();
        recordPlayTime(engine.elapsed(now));
      }
    },
  };
  return run;
}

/** @param {TestRun} run @returns {RunSummary} */
function completeRun(run) {
  const { engine, cfg, fifths, minor, harmonic, lesson, attack, cheated } = run;
  if (lesson) {
    const clean = engine.results.filter((result) => result.clean).length;
    return { clean, saved: cheated ? null : saveLessonProgress(lesson.lesson, clean) };
  }
  const results = computeResults(engine, { peakNpm: attack?.peak });
  const rank = rankStatus(cfg, { hints: hintsUsed(run) });
  let isPb = false;
  if (!cheated) {
    recordTestStart();
    recordPlayTime((engine.endTime ?? 0) - (engine.startTime ?? 0));
    ({ isPb } = saveResult({
      npm: results.npm,
      acc: results.acc,
      consistency: results.consistency,
      seconds: results.seconds,
      notes: results.score,
      fifths, minor, harmonic,
      ...(run.piece && { pieceId: run.piece.id }),
      ...(attack && { score: results.score, peakNpm: results.peakNpm }),
      pitches: results.pitches.map((p) => [p.midi, p.attempts, p.misses]),
    }, cfg, rank));
  }
  return { results, rank, isPb };
}
