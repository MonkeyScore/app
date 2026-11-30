import { TestEngine } from "./engine.js";
import { bestKey, configKey, loadPbs, loadResults, recordPlayTime, recordTestStart, saveResult } from "./history.js";
import { createLessonRun, LESSON_LENGTH, loadLessonProgress, saveLessonProgress } from "./lessons.js";
import { rankStatus } from "./levels.js";
import { midiRange } from "./midi-range.js";
import { generateItems, resolveKey } from "./music.js";
import { computeResults } from "./results.js";
import { isFlash } from "./settings.js";
import { groupSize, wholeGroups } from "./test-groups.js";

export const ATTACK_LIVES = 3;
export const hintsUsed = ({ cfg, hinted }) => cfg.keyLights === "current" || !!hinted;

function paceFor(cfg) {
  if (cfg.mode === "attack" || cfg.paceCaret === "off") return null;
  if (cfg.paceCaret === "custom") return cfg.paceCaretNpm;
  if (cfg.paceCaret === "pb") return loadPbs()[bestKey(cfg, rankStatus(cfg))]?.npm ?? null;
  const key = configKey(cfg);
  const recent = loadResults().filter((r) => r.config === key && r.npm > 0).slice(-10);
  return recent.length ? recent.reduce((sum, r) => sum + r.npm, 0) / recent.length : null;
}

function runTimers() {
  const active = new Map();
  const cancel = (key) => {
    active.get(key)?.();
    active.delete(key);
  };
  const once = (key, callback, start, stop) => {
    cancel(key);
    const id = start((time) => {
      active.delete(key);
      callback(time);
    });
    active.set(key, () => stop(id));
  };
  return {
    cancel,
    timeout(key, callback, delay) {
      once(key, callback, (fire) => setTimeout(fire, delay), clearTimeout);
    },
    frame(key, callback) {
      once(key, callback, (fire) => requestAnimationFrame(fire), (id) => cancelAnimationFrame(id));
    },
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

export function createTestRun(config, lessonDefinition) {
  const cfg = { ...config };
  const lesson = lessonDefinition && createLessonRun(lessonDefinition, loadLessonProgress()[lessonDefinition.id]?.attempts);
  if (lesson) Object.assign(cfg, lesson.cfg, {
    mode: "notes", notesCount: LESSON_LENGTH, memory: false, ear: false, ignoreOctave: "off", fitRange: false,
    keyLights: "off", paceCaret: "off", onScreenKeyboard: true,
  });
  cfg.flash = isFlash(cfg);
  const { fifths, minor, harmonic } = resolveKey(cfg.keySignature);
  const range = cfg.fitRange && midiRange.isKnown() ? midiRange.get() : null;
  const genOpts = {
    clef: cfg.clef,
    fifths,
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
  const engine = new TestEngine({
    items: lesson?.items ?? generateItems(cfg.mode === "notes" ? wholeGroups(cfg.notesCount, groupSize(cfg)) : 100, genOpts),
    mode: cfg.mode,
    chordWindow: cfg.chordWindow,
    ignoreOctave: cfg.ignoreOctave,
    isOutsideMidiRange: lesson ? null : (midi) => midiRange.isOutside(midi),
    generateMore: cfg.mode === "notes" ? null : (count) => generateItems(count, genOpts),
  });
  const attack = cfg.mode === "attack"
    ? { lives: ATTACK_LIVES, startNpm: cfg.attackSpeed, npm: cfg.attackSpeed, peak: cfg.attackSpeed, distance: null, last: 0 }
    : null;
  const timers = runTimers();
  const earSequence = runTimers();
  let summary, disposed = false;
  const run = {
    cfg, fifths, minor, harmonic, genOpts, engine, attack, lesson, timers, earSequence,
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

function completeRun(run) {
  const { engine, cfg, fifths, minor, harmonic, lesson, attack, cheated } = run;
  if (lesson) {
    const clean = engine.results.filter((result) => result.clean).length;
    return { clean, saved: cheated ? null : saveLessonProgress(lesson.lesson, clean) };
  }
  const results = computeResults(engine, cfg, { peakNpm: attack?.peak });
  const rank = rankStatus(cfg, { hints: hintsUsed(run) });
  let isPb = false;
  if (!cheated) {
    recordTestStart();
    recordPlayTime(engine.endTime - engine.startTime);
    ({ isPb } = saveResult({
      npm: results.npm,
      acc: results.acc,
      consistency: results.consistency,
      seconds: results.seconds,
      notes: results.score,
      fifths, minor, harmonic,
      ...(attack && { score: results.score, peakNpm: results.peakNpm }),
      pitches: results.pitches.map((p) => [p.midi, p.attempts, p.misses]),
    }, cfg, rank));
  }
  return { results, rank, isPb };
}
