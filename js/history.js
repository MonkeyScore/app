// Local result history, activity counters and personal bests (localStorage only; no backend).
import { generationFor } from "./levels.js";
import { isFlash, modeValue } from "./settings.js";

const RESULTS_KEY = "monkeyscore.results";
// Personal bests per ranked level (or "practice") + mode + length.
const PBS_KEY = "monkeyscore.bests";
const STATS_KEY = "monkeyscore.stats";
const MAX_RESULTS = 5000;

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or unavailable: history is best-effort
  }
}

/** What's being practised, apart from the test length: used for the stats page's "current settings" filter. */
export function notationKey(cfg) {
  const chords = cfg.chords ? `${cfg.chordStyle}:${cfg.maxChordNotes}^${cfg.chordPower ?? 1}` : "single";
  const ear = cfg.ear && `ear${cfg.earBatch ?? 1}`;
  const memory = isFlash(cfg) ? `flash${cfg.memoryBatch}@${cfg.flashDuration}ms` : cfg.memory && `memory${cfg.memoryBatch ?? ""}`;
  if (cfg.material === "pieces") return ["pieces", memory, ear].filter(Boolean).join("|");
  // Older entries lack the configured key and leap. Keep them in all-history views and use
  // versioned keys for comparisons that require the exact settings.
  const generation = generationFor(cfg);
  const arrangement = generation === "harmony" && ["harmony", cfg.harmonyBatch,
    cfg.clef !== "treble" && cfg.leftNotes, cfg.clef !== "bass" && cfg.rightNotes,
    cfg.clef === "grand" ? cfg.handBalance : false].filter((v) => v !== false).join(":");
  return ["v2", cfg.clef, `key:${cfg.keySignature}`, cfg.accidentals, `ledger${cfg.ledgerLines}`, `leap:${cfg.maxLeap}`, arrangement || chords, memory, ear, generation === "melodic" && "melodic"]
    .filter(Boolean).join("|");
}

// Keep the existing keys for Complete excerpts so their history and bests still apply.
const historyMode = (cfg) => cfg.material === "pieces" && cfg.mode === "notes" ? "pieces" : cfg.mode;
const historyValue = (cfg) => [cfg.pieceId, modeValue(cfg)].filter((value) => value != null).join(":");
export const configKey = (cfg) => [historyMode(cfg), historyValue(cfg), notationKey(cfg)].join("|");

/** Where a result's personal best is kept, per ranked level or practice generator. */
export const personalBestKey = (group, mode, value) => [group, mode, value ?? ""].join("|");
export const bestKey = (cfg, rank) => personalBestKey(
  rank?.ranked ? rank.level.id : generationFor(cfg) === "random" ? "practice" : generationFor(cfg), historyMode(cfg), historyValue(cfg),
);

// ---- activity counters ----

function readStats() {
  return { started: 0, completed: 0, timeMs: 0, firstDate: null, ...read(STATS_KEY, {}) };
}

/** A test started (first note played). */
export function recordTestStart() {
  const s = readStats();
  s.started++;
  s.firstDate ??= Date.now();
  write(STATS_KEY, s);
}

/** Time spent in a test, finished or not. */
export function recordPlayTime(ms) {
  if (!(ms > 0)) return;
  const s = readStats();
  s.timeMs += ms;
  write(STATS_KEY, s);
}

export const loadStats = readStats;
export const loadResults = () => read(RESULTS_KEY, []);
export const loadPbs = () => read(PBS_KEY, {});

// ---- results ----

/**
 * Save a finished test; returns { isPb, previousPb }. Attack mode ranks by score, the rest by npm.
 * @param {{ npm: number, acc: number, consistency?: number, seconds?: number, notes?: number,
 *   fifths?: number, minor?: boolean, harmonic?: boolean, pitches?: [number, number, number][],
 *   score?: number, peakNpm?: number }} result
 * @param {import("./settings.js").Settings} cfg
 * @param {ReturnType<typeof import("./levels.js").rankStatus> | null} [rank]
 */
export function saveResult(result, cfg, rank = null) {
  const entry = {
    date: Date.now(),
    config: configKey(cfg),
    level: rank?.ranked ? rank.level.id : null,
    notation: notationKey(cfg),
    mode: cfg.mode,
    ...(cfg.material === "pieces" && { material: "pieces" }),
    value: modeValue(cfg),
    clef: cfg.clef,
    accidentals: cfg.accidentals,
    chords: cfg.chords,
    ...(generationFor(cfg) !== "random" && { generation: cfg.generation }),
    memory: cfg.memory,
    ear: cfg.ear,
    ...(cfg.memory && { memoryBatch: cfg.memoryBatch }),
    ...(isFlash(cfg) && { flash: true, flashDuration: cfg.flashDuration }),
    ...result,
  };
  const results = read(RESULTS_KEY, []);
  results.push(entry);
  write(RESULTS_KEY, results.slice(-MAX_RESULTS));

  const stats = readStats();
  stats.completed++;
  stats.firstDate ??= entry.date;
  write(STATS_KEY, stats);

  const metric = cfg.mode === "attack" ? "score" : "npm";
  const pbs = read(PBS_KEY, {});
  const key = bestKey(cfg, rank);
  const previous = pbs[key];
  const isPb = result[metric] > 0 && (!previous || result[metric] > (previous[metric] ?? 0));
  if (isPb) {
    pbs[key] = { [metric]: result[metric], acc: result.acc, date: entry.date };
    write(PBS_KEY, pbs);
  }
  return { isPb, previousPb: previous?.[metric] ?? null };
}

export function clearHistory() {
  try {
    for (const key of [RESULTS_KEY, PBS_KEY, STATS_KEY]) localStorage.removeItem(key);
  } catch {
    // nothing to clear
  }
}
