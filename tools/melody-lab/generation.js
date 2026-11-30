import {
  diatonicOf, generateItems, keyAlter, leadingToneStep, midiOf, pitchFromDiatonic, resolveKey, staffRange,
} from "../../js/music.js";

export const ALGORITHMS = {
  random: "Random",
  weighted: "Weighted notes",
  phrase: "Melodic phrases",
};
export const DEFAULT_WEIGHTS = {
  steps: 1, tone: 1, resolution: 1, variety: 1, contour: 1, harmony: 0.6, motif: 0.7,
};
export const GENERATOR_VERSION = 1;
const CONTOURS = ["ascending", "descending", "arch", "wave"];
const RECENT_NOTES = 20;
const mod = (n, d) => ((n % d) + d) % d;
const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 15), seed | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

export function resolveOptions(config, seed) {
  const { keySignature, maxLeap, ...options } = config;
  return { ...options, maxLeap: maxLeap === "any" ? Infinity : maxLeap, ...resolveKey(keySignature, seeded(seed ^ 0xe948ab39)), chords: false };
}

export function legalNotes(options) {
  const staves = options.clef === "grand" ? ["treble", "bass"] : [options.clef];
  const [low, high] = options.midiRange ?? [0, 127];
  const tonic = mod(4 * options.fifths + (options.minor || options.harmonic ? 5 : 0), 7);
  const leading = options.harmonic ? leadingToneStep(options.fifths) : -1;
  return Object.fromEntries(staves.map((staff) => {
    const [bottom, top] = staffRange(staff, options.ledgerLines);
    const notes = [];
    for (let d = bottom; d <= top; d++) {
      const { step } = pitchFromDiatonic(d);
      const base = keyAlter(options.fifths, step) + Number(step === leading);
      const accidentals = options.accidentals === "chromatic" ? (base === 0 ? [-1, 1] : [0]) : [];
      for (const alter of [base, ...accidentals]) {
        const pitch = pitchFromDiatonic(d, alter);
        const midi = midiOf(pitch);
        if (midi >= low && midi <= high) {
          notes.push({ staff, pitch, d, midi, degree: mod(step - tonic, 7), inKey: alter === base });
        }
      }
    }
    return [staff, notes];
  }));
}

function draw(rng, items, score) {
  const weights = items.map((item) => Math.exp(score(item)));
  let roll = rng() * weights.reduce((a, b) => a + b, 0);
  for (const [i, weight] of weights.entries()) {
    roll -= weight;
    if (roll < 0) return items[i];
  }
  return items.at(-1);
}

function contourHeight(shape, t) {
  switch (shape) {
    case "ascending": return t;
    case "descending": return 1 - t;
    case "arch": return 1 - Math.abs(2 * t - 1);
    default: return 0.5 + 0.45 * Math.sin(2 * Math.PI * t);
  }
}

function chooseStaff(rng, pools, history, lastByStaff, leap) {
  const staves = Object.keys(pools);
  if (staves.length === 1 || !history.length) return pick(rng, staves);
  const previous = history.at(-1);
  return draw(rng, staves, (staff) => {
    const prior = lastByStaff[staff];
    const nearest = Math.min(...pools[staff]
      .filter((note) => prior == null || Math.abs(note.d - prior) <= leap)
      .map((note) => Math.abs(note.midi - previous.midi)));
    const visits = history.filter((note) => note.staff === staff).length;
    return -1.9 * visits / history.length - Math.min(nearest, 18) * 0.055;
  });
}

function noteScore(note, history, weights, plan, i) {
  const last = history.at(-1);
  const before = history.at(-2);
  const sameStaff = last?.staff === note.staff;
  const interval = last ? Math.abs(note.d - last.d) : 0;
  const motion = sameStaff ? (note.midi === last.midi ? -0.95 : interval <= 1 ? 1.1 : interval === 2 ? 0.35 : -0.13 * interval) : 0;
  const stable = note.degree === 0 ? 0.48 : [2, 4].includes(note.degree) ? 0.28 : 0;
  const tone = note.inKey ? stable : -1.65;
  let resolution = 0;
  if (last && note.inKey) {
    const semitones = note.midi - last.midi;
    if (!last.inKey && Math.abs(semitones) === 1) resolution += 0.75;
    if (last.inKey && last.degree === 6 && note.degree === 0 && semitones === 1) resolution += 1.05;
  }
  if (sameStaff && before?.staff === note.staff) {
    const leap = last.d - before.d;
    if (Math.abs(leap) >= 3 && (note.d - last.d) * Math.sign(leap) === -1) resolution += 1.15;
  }
  const frequency = history.filter((other) => other.midi === note.midi).length;
  const loop = history.length >= 3 && note.midi === before.midi && last.midi === history.at(-3).midi;
  let score = weights.steps * motion + weights.tone * tone + weights.resolution * resolution;
  score -= weights.variety * (0.23 * frequency + (loop ? 1 : 0));
  if (last && !sameStaff) score -= Math.max(0, Math.abs(note.midi - last.midi) - 3) * 0.13;
  if (!plan) return score;

  const progress = i / Math.max(1, plan.length - 1);
  const target = plan.low + (plan.high - plan.low) * contourHeight(plan.shape, progress);
  const chord = plan.chords[Math.min(3, Math.floor(progress * 4))];
  const chordTone = note.inKey && [0, 2, 4].includes(mod(note.degree - chord, 7));
  score -= weights.contour * Math.abs(note.d - target) * 0.23;
  if (chordTone) score += weights.harmony * (i === 0 || i === plan.length - 1 ? 0.83 : 0.55);
  if (i === plan.length - 1 && note.inKey && note.degree === plan.closingDegree) score += weights.tone * plan.cadence;
  if (i > 0 && i <= plan.motif.length && note.d - last.d === plan.motif[i - 1]) score += weights.motif * 1.15;
  return score;
}

function phrasePlan(rng, pool, previous, length, final) {
  const min = pool[0].d;
  const max = pool.at(-1).d;
  const width = Math.min(max - min, 4 + Math.floor(rng() * 4));
  const low = clamp(pick(rng, pool).d - Math.floor(width / 2), min, max - width);
  const closed = final || rng() < 0.48;
  const motif = previous.length && rng() < 0.54 ? [...previous] : [];
  if (motif.length && rng() < 0.52) motif[Math.floor(rng() * motif.length)] += pick(rng, [-1, 1]);
  return {
    length, low, high: low + width, shape: pick(rng, CONTOURS), motif,
    chords: [0, pick(rng, [1, 3, 5]), 4, closed ? 0 : 4],
    closingDegree: closed ? 0 : pick(rng, [2, 4]), cadence: final ? 1.8 : closed ? 1.2 : 0.8,
  };
}

function phraseQuality(notes, plan, history, weights) {
  const width = plan.high - plan.low;
  const contourError = notes.reduce((sum, note, i) => {
    const target = plan.low + width * contourHeight(plan.shape, i / Math.max(1, notes.length - 1));
    return sum + Math.abs(note.d - target);
  }, 0) / notes.length;
  const newlyVisited = new Set(notes.filter((note) => !history.some((p) => p.midi === note.midi)).map((note) => note.midi)).size;
  const unique = new Set(notes.map((note) => note.midi)).size;
  const end = notes.at(-1);
  return -0.24 * weights.contour * contourError
    + 0.8 * weights.variety * (unique + newlyVisited) / notes.length
    + (end.inKey && end.degree === plan.closingDegree ? 0.58 * weights.tone : 0);
}

/** Finite takes can close a phrase. Infinite streams preserve their output across refill sizes. */
export function createMelodicStream(algorithm, options, rng, { length = Infinity, weights = {}, candidates = 4 } = {}) {
  const pools = Object.fromEntries(Object.entries(legalNotes(options)).filter(([, notes]) => notes.length));
  if (!Object.keys(pools).length) throw new Error("No playable notes. Widen the MIDI range or change the clef, key, or ledger lines.");
  const preferences = { ...DEFAULT_WEIGHTS, ...weights };
  const leap = options.maxLeap ?? 7;
  const lastByStaff = {};
  let history = [];
  let previousMotif = [];
  let pending = [];
  let generated = 0;

  function buildPhrase() {
    const size = Math.min(length - generated, 6 + Math.floor(rng() * 5));
    const staff = chooseStaff(rng, pools, history, lastByStaff, leap);
    const pool = pools[staff];
    const plan = algorithm === "phrase" ? phrasePlan(rng, pool, previousMotif, size, size === length - generated) : null;
    const choices = [];
    for (let trial = 0; trial < (plan ? candidates : 1); trial++) {
      const line = [];
      let recent = history;
      let previous = lastByStaff[staff];
      for (let i = 0; i < size; i++) {
        const allowed = previous == null ? pool : pool.filter((note) => Math.abs(note.d - previous) <= leap);
        const note = rng() < 0.07 ? pick(rng, allowed) : draw(rng, allowed, (p) => noteScore(p, recent, preferences, plan, i));
        line.push(note);
        recent = [...recent.slice(-(RECENT_NOTES - 1)), note];
        previous = note.d;
      }
      choices.push({ line, recent, score: plan ? phraseQuality(line, plan, history, preferences) : 0 });
    }
    const chosen = choices.length === 1 ? choices[0] : draw(rng, choices, (choice) => choice.score);
    lastByStaff[staff] = chosen.line.at(-1).d;
    history = chosen.recent;
    previousMotif = chosen.line.slice(1, 4).map((note, i) => note.d - chosen.line[i].d);
    generated += chosen.line.length;
    return chosen.line.map(({ staff: clef, pitch }) => ({ staff: clef, notes: [{ ...pitch }] }));
  }

  return {
    take(count) {
      const items = [];
      while (items.length < count) {
        if (!pending.length && generated < length) pending = buildPhrase();
        if (!pending.length) break;
        const take = Math.min(count - items.length, pending.length);
        items.push(...pending.slice(0, take));
        pending = pending.slice(take);
      }
      return items;
    },
  };
}

export function generateTake(algorithm, count, options, seed, preferences) {
  const rng = seeded(seed);
  return algorithm === "random"
    ? generateItems(count, options, rng)
    : createMelodicStream(algorithm, options, rng, { ...preferences, length: count }).take(count);
}

/** Reading measurements from written staff positions and sounding MIDI pitches. */
export function describeTake(items) {
  const pitches = new Set();
  const positions = new Set();
  const intervals = {};
  const lastByStaff = {};
  let repeats = 0;
  for (const [i, { staff, notes: [pitch] }] of items.entries()) {
    const midi = midiOf(pitch);
    const position = diatonicOf(pitch);
    pitches.add(midi);
    positions.add(`${staff}:${position}`);
    if (i > 0 && midi === midiOf(items[i - 1].notes[0])) repeats++;
    if (lastByStaff[staff] != null) {
      const distance = Math.abs(position - lastByStaff[staff]);
      intervals[distance] = (intervals[distance] ?? 0) + 1;
    }
    lastByStaff[staff] = position;
  }
  return { pitches: [...pitches].sort((a, b) => a - b), positions: positions.size, intervals, repeats };
}
