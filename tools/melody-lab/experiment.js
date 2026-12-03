import { diatonicOf, midiOf } from "../../js/music.js";
import { ALGORITHMS, GENERATOR_VERSION, createMelodicStream, generateTake, legalNotes, resolveOptions, seeded } from "./generation.js";

const algorithmIds = Object.keys(ALGORITHMS);
export const HAND_CONDITIONS = { solo: "Right hand", accompanied: "Both hands" };
export const CLARITY = ["Very unclear", "Unclear", "Neutral", "Clear", "Very clear"];
export const HORIZONS = [16, 64, 256];
export const RATINGS = [
  { value: -2, label: "Very bad" }, { value: -1, label: "Bad" }, { value: 0, label: "OK" },
  { value: 1, label: "Good" }, { value: 2, label: "Very good" },
];
export const ENDING_CONDITIONS = {
  "15-tonic": "15 notes · tonic",
  "15-other": "15 notes · other ending",
  "16-tonic": "16 notes · tonic",
  "16-other": "16 notes · other ending",
};

const nextSeed = (rng) => Math.floor(rng() * 2 ** 32);
const compareNumbers = (a, b) => a - b;

function shuffle(trials, rng) {
  for (let i = trials.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [trials[i], trials[j]] = [trials[j], trials[i]];
  }
}

/** Every repetition uses the same resolved key and the same note seed for all algorithms. */
export async function compareCoverage(config, seed, repetitions, onProgress = async () => {}) {
  const options = resolveOptions(config.generation, seed);
  const pools = legalNotes(options);
  const legalMidi = new Set(Object.values(pools).flatMap((notes) => notes.map((note) => note.midi)));
  const legalPositions = Object.fromEntries(Object.entries(pools).map(([staff, notes]) =>
    [staff, new Set(notes.map((note) => note.d))]));
  if (!legalMidi.size) throw new Error("No playable notes. Widen the MIDI range or change the clef, key, or ledger lines.");
  const pitches = [...legalMidi].sort(compareNumbers);
  const possiblePositions = Object.values(legalPositions).reduce((count, notes) => count + notes.size, 0);
  const totalNotes = HORIZONS.at(-1);
  const hasScalePitch = Object.values(pools).some((notes) => notes.some((note) => note.inKey));
  const studyIds = algorithmIds.filter((id) => id !== "batches" || hasScalePitch);
  const rng = seeded(seed ^ 0x53481d29);
  const algorithms = Object.fromEntries(studyIds.map((id) => [id, {
    pitchCounts: Object.fromEntries(pitches.map((midi) => [midi, 0])),
    outOfRange: 0,
    checkpoints: HORIZONS.map((notes) => ({ notes, pitches: 0, positions: 0, fullPitchRuns: 0, fullPositionRuns: 0 })),
    trials: [],
  }]));

  for (let run = 0; run < repetitions; run++) {
    const trialSeed = nextSeed(rng);
    for (const id of studyIds) {
      const stats = algorithms[id];
      const items = id === "random" ? generateTake(id, totalNotes, options, trialSeed, config.preferences)
        : createMelodicStream(id, options, seeded(trialSeed), config.preferences).take(totalNotes);
      const heard = new Set();
      const written = new Set();
      const trial = { seed: trialSeed, outOfRange: 0, checkpoints: [] };
      let checkpoint = 0;
      for (const [index, { staff, notes: [pitch] }] of items.entries()) {
        const midi = midiOf(pitch);
        const d = diatonicOf(pitch);
        const outside = options.midiRange && (midi < options.midiRange[0] || midi > options.midiRange[1]);
        if (outside) trial.outOfRange++;
        if (!outside && legalMidi.has(midi) && legalPositions[staff].has(d)) {
          heard.add(midi);
          stats.pitchCounts[midi]++;
          written.add(`${staff}:${d}`);
        }

        const sample = stats.checkpoints[checkpoint];
        if (index + 1 === sample.notes) {
          sample.pitches += heard.size;
          sample.positions += written.size;
          sample.fullPitchRuns += Number(heard.size === legalMidi.size);
          sample.fullPositionRuns += Number(written.size === possiblePositions);
          trial.checkpoints.push({ notes: sample.notes, pitches: heard.size, positions: written.size });
          checkpoint++;
        }
      }
      stats.outOfRange += trial.outOfRange;
      stats.trials.push(trial);
    }
    if ((run + 1) % 4 === 0 || run + 1 === repetitions) await onProgress(run + 1, repetitions);
  }
  for (const { checkpoints } of Object.values(algorithms)) {
    for (const checkpoint of checkpoints) {
      checkpoint.pitches /= repetitions;
      checkpoint.positions /= repetitions;
      checkpoint.fullPitchRuns /= repetitions;
      checkpoint.fullPositionRuns /= repetitions;
    }
  }
  return { generatorVersion: GENERATOR_VERSION, seed, repetitions, config, options, pitches, possiblePositions, algorithms };
}

export function makeBlindRound(config, seed, clipsPerAlgorithm = 4, startedAt = new Date().toISOString()) {
  const options = resolveOptions(config.generation, seed);
  if (!Object.values(legalNotes(options)).some((notes) => notes.length)) {
    throw new Error("No playable notes. Widen the MIDI range or change the clef, key, or ledger lines.");
  }
  const rng = seeded(seed ^ 0xc0a89e65);
  const trials = [];
  for (let group = 0; group < clipsPerAlgorithm; group++) {
    const trialSeed = nextSeed(rng);
    for (const algorithm of ["random", "batches"]) {
      const items = generateTake(algorithm, config.length, options, trialSeed, config.preferences);
      trials.push({ group, algorithm, seed: trialSeed, items, rating: null });
    }
  }
  shuffle(trials, rng);
  return { generatorVersion: GENERATOR_VERSION, seed, startedAt, config, options, trials };
}

export function makeHandRound(settings, seed, startedAt = new Date().toISOString()) {
  const batchSize = settings.preferences.batchSize ?? 4;
  if (settings.length <= batchSize) throw new Error("Set Notes higher than Notes per batch so each clip contains a chord change.");
  const config = {
    seed, tempo: settings.tempo, length: settings.length,
    generation: { ...settings.generation, clef: "grand", accidentals: "diatonic",
      maxLeap: Math.min(settings.generation.maxLeap === "any" ? Infinity : settings.generation.maxLeap, 4) },
    preferences: { batchSize, twoHands: true },
  };
  const options = resolveOptions(config.generation, seed);
  const rng = seeded(seed ^ 0x234b91c7);
  const order = [0, 1, 2, 3];
  shuffle(order, rng);
  const soloFirst = [true, true, false, false];
  shuffle(soloFirst, rng);
  const first = [], second = [];
  for (const group of order) {
    const trialSeed = nextSeed(rng);
    const items = generateTake("batches", config.length, options, trialSeed, config.preferences);
    const base = { group, seed: trialSeed, rating: null };
    const solo = { ...base, condition: "solo", items: items.map(({ bassMidi, ...melody }) => melody) };
    const accompanied = { ...base, condition: "accompanied", items };
    first.push(soloFirst[group] ? solo : accompanied);
    second.push(soloFirst[group] ? accompanied : solo);
  }
  return { kind: "hands", generatorVersion: GENERATOR_VERSION, seed, startedAt, config, options, trials: [...first, ...second] };
}

export function summarizeHandRatings(rounds) {
  const completed = rounds.filter((round) => round.kind === "hands" && round.trials.every((trial) => trial.rating != null));
  const byBatchSize = {};
  for (const round of completed) {
    const size = round.config.preferences.batchSize;
    const result = byBatchSize[size] ??= { pairs: 0, accompaniedHigher: 0, tied: 0, soloHigher: 0, meanDifference: 0 };
    for (const trial of round.trials.filter((trial) => trial.condition === "solo")) {
      const partner = round.trials.find((other) => other.group === trial.group && other.condition === "accompanied");
      const difference = partner.rating - trial.rating;
      result.pairs++;
      result.meanDifference += difference;
      if (difference > 0) result.accompaniedHigher++;
      else if (difference < 0) result.soloHigher++;
      else result.tied++;
    }
  }
  for (const result of Object.values(byBatchSize)) result.meanDifference /= result.pairs;
  return { conditions: summarize(completed, Object.keys(HAND_CONDITIONS), (trial) => trial.condition), byBatchSize };
}

/** Each matched set shares a 13-note opening and the same approach to its last note.
 * The longer versions insert one connecting note before that approach.
 */
export function makeEndingRound(seed, startedAt = new Date().toISOString()) {
  const config = {
    generation: { clef: "treble", keySignature: 0, accidentals: "diatonic", ledgerLines: 1, maxLeap: 4, midiRange: null },
    tempo: 192,
  };
  const options = resolveOptions(config.generation, seed);
  const rng = seeded(seed ^ 0xb1ef4429);
  const { treble: pool } = legalNotes(options);
  const byPosition = new Map(pool.map((note) => [note.d, note]));
  const conditions = [
    { degree: 1, toTonic: -1 }, // D–C or D–E, both whole steps.
    { degree: 4, toTonic: 3 }, // G–C or G–D, both perfect fourths.
  ];
  const moves = (a, b) => Math.abs(a - b) <= options.maxLeap;
  const item = (note) => ({ staff: note.staff, notes: [note.pitch] });
  const trials = [];
  for (let group = 0; group < 4; group++) {
    const { degree, toTonic } = conditions[group % conditions.length];
    const approaches = pool.filter((note) => note.degree === degree
      && byPosition.has(note.d + toTonic) && byPosition.has(note.d - toTonic));
    let opening, trialSeed, approach, bridge;
    for (let attempt = 0; attempt < 64 && !bridge; attempt++) {
      trialSeed = nextSeed(rng);
      opening = generateTake("weighted", 13, options, trialSeed);
      const last = diatonicOf(opening.at(-1).notes[0]);
      const reachable = approaches.filter(({ d }) => d !== last && moves(last, d));
      if (!reachable.length) continue;
      approach = reachable[Math.floor(rng() * reachable.length)];
      const connectors = pool.filter(({ d }) => d !== last && d !== approach.d
        && moves(last, d) && moves(d, approach.d) && d !== approach.d + toTonic && d !== approach.d - toTonic);
      const distance = ({ d }) => Math.abs(d - last) + Math.abs(d - approach.d);
      const minDistance = Math.min(...connectors.map(distance));
      const smoothest = connectors.filter((note) => distance(note) === minDistance);
      bridge = smoothest[Math.floor(rng() * smoothest.length)];
    }
    if (!bridge) throw new Error("Could not generate a matched phrase set. Try starting the test again.");

    for (const length of [15, 16]) {
      for (const [ending, interval] of [["tonic", toTonic], ["other", -toTonic]]) {
        const items = [...opening];
        if (length === 16) items.push(item(bridge));
        items.push(item(approach), item(byPosition.get(approach.d + interval)));
        trials.push({ group, seed: trialSeed, algorithm: "weighted", length, ending, condition: `${length}-${ending}`, items, rating: null });
      }
    }
  }
  // Separate the four versions of each opening. Every pass presents each condition once.
  const order = Object.keys(ENDING_CONDITIONS);
  shuffle(order, rng);
  const mixed = [];
  for (let pass = 0; pass < 4; pass++) {
    const batch = trials.filter(({ group, condition }) => condition === order[(group + pass) % order.length]);
    shuffle(batch, rng);
    if (mixed.at(-1)?.group === batch[0].group) batch.push(batch.shift());
    mixed.push(...batch);
  }
  return { kind: "endings", generatorVersion: GENERATOR_VERSION, seed, startedAt, config, options, trials: mixed };
}

export function rateTrial(round, value, ratedAt = new Date().toISOString()) {
  const trial = round.trials.find((item) => item.rating == null);
  if (!trial || !RATINGS.some((rating) => rating.value === value)) return false;
  trial.rating = value;
  trial.ratedAt = ratedAt;
  return true;
}

export function summarizeRatings(rounds) {
  return summarize(rounds.filter((round) => !round.kind), algorithmIds, (trial) => trial.algorithm);
}

export function summarizeEndingRatings(rounds) {
  return summarize(rounds.filter((round) => round.kind === "endings"), Object.keys(ENDING_CONDITIONS), (trial) => trial.condition);
}

function summarize(rounds, ids, group) {
  const stats = Object.fromEntries(ids.map((id) => [id, {
    count: 0, sum: 0, mean: null, distribution: Object.fromEntries(RATINGS.map(({ value }) => [value, 0])),
  }]));
  for (const round of rounds) {
    if (round.trials.some((trial) => trial.rating == null)) continue;
    for (const trial of round.trials) {
      const { rating } = trial;
      const result = stats[group(trial)];
      result.count++;
      result.sum += rating;
      result.distribution[rating]++;
      result.mean = result.sum / result.count;
    }
  }
  return stats;
}
