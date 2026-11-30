import { diatonicOf, midiOf } from "../../js/music.js";
import { ALGORITHMS, GENERATOR_VERSION, createMelodicStream, generateTake, legalNotes, resolveOptions, seeded } from "./generation.js";

const algorithmIds = Object.keys(ALGORITHMS);
export const HORIZONS = [16, 64, 256];
export const RATINGS = [
  { value: -2, label: "Very bad" }, { value: -1, label: "Bad" }, { value: 0, label: "OK" },
  { value: 1, label: "Good" }, { value: 2, label: "Very good" },
];

const nextSeed = (rng) => Math.floor(rng() * 2 ** 32);
const compareNumbers = (a, b) => a - b;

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
  const rng = seeded(seed ^ 0x53481d29);
  const algorithms = Object.fromEntries(algorithmIds.map((id) => [id, {
    pitchCounts: Object.fromEntries(pitches.map((midi) => [midi, 0])),
    outOfRange: 0,
    checkpoints: HORIZONS.map((notes) => ({ notes, pitches: 0, positions: 0, fullPitchRuns: 0, fullPositionRuns: 0 })),
    trials: [],
  }]));

  for (let run = 0; run < repetitions; run++) {
    const trialSeed = nextSeed(rng);
    for (const id of algorithmIds) {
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
    for (const algorithm of algorithmIds) {
      const items = generateTake(algorithm, config.length, options, trialSeed, config.preferences);
      trials.push({ group, algorithm, seed: trialSeed, items, rating: null });
    }
  }
  for (let i = trials.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [trials[i], trials[j]] = [trials[j], trials[i]];
  }
  return { generatorVersion: GENERATOR_VERSION, seed, startedAt, config, options, trials };
}

export function rateTrial(round, value, ratedAt = new Date().toISOString()) {
  const trial = round.trials.find((item) => item.rating == null);
  if (!trial || !RATINGS.some((rating) => rating.value === value)) return false;
  trial.rating = value;
  trial.ratedAt = ratedAt;
  return true;
}

export function summarizeRatings(rounds) {
  const stats = Object.fromEntries(algorithmIds.map((id) => [id, {
    count: 0, sum: 0, mean: null, distribution: Object.fromEntries(RATINGS.map(({ value }) => [value, 0])),
  }]));
  for (const round of rounds) {
    if (round.trials.some((trial) => trial.rating == null)) continue;
    for (const { algorithm, rating } of round.trials) {
      const result = stats[algorithm];
      result.count++;
      result.sum += rating;
      result.distribution[rating]++;
      result.mean = result.sum / result.count;
    }
  }
  return stats;
}
