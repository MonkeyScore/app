// Phrase generation. Difficulty determines the candidate pool before musical scoring.
// @ts-check
import { diatonicOf, keyAlter, leadingToneStep, midiOf, pitchFromDiatonic, staffRange } from "./music.js";
import { createMelodicChordPool } from "./melody-chords.js";

/** @typedef {import("./music.js").Staff} Staff */
/** @typedef {import("./music.js").Pitch} Pitch */
/** @typedef {import("./music.js").PracticeItem} PracticeItem */
/** @typedef {{ staff: Staff, pitch: Pitch, d: number, midi: number, degree: number, inKey: boolean }} MelodyNote */
/** @typedef {Pick<import("./music.js").GenerationOptions, "clef" | "fifths" | "minor" | "harmonic" | "ledgerLines" | "accidentals" | "midiRange" | "maxLeap">} MelodyOptions */
/** @typedef {{ notes: MelodyNote[], visits: number, positions: Map<number, number>, previous: number | null }} StaffPractice */

export const NOTE_WEIGHTS = { steps: 1, tone: 1, resolution: 1, variety: 1 };
const PREFERRED_PHRASE_LENGTH = 15;
const RECENT_NOTES = 20;

/** @param {number} fifths @param {boolean} minor */
function tonicStep(fifths, minor) {
  return ((4 * fifths + (minor ? 5 : 0)) % 7 + 7) % 7;
}

/** @param {Staff} staff @param {Pitch} pitch @param {number} fifths @param {boolean} [minor] @param {boolean} [harmonic] */
export function melodyNote(staff, pitch, fifths, minor = false, harmonic = false) {
  const degree = (pitch.step - tonicStep(fifths, minor || harmonic) + 7) % 7;
  const alteration = keyAlter(fifths, pitch.step) + Number(harmonic && pitch.step === leadingToneStep(fifths));
  return { staff, pitch, d: diatonicOf(pitch), midi: midiOf(pitch), degree, inKey: pitch.alter === alteration };
}

/** @param {MelodyOptions} options @returns {Partial<Record<Staff, MelodyNote[]>>} */
export function singleNotePools(options) {
  /** @type {Staff[]} */
  const staves = options.clef === "grand" ? ["treble", "bass"] : [options.clef];
  const [low, high] = options.midiRange ?? [0, 127];
  const leading = options.harmonic ? leadingToneStep(options.fifths) : -1;
  return Object.fromEntries(staves.map((staff) => {
    const [bottom, top] = staffRange(staff, options.ledgerLines);
    const notes = [];
    for (let d = bottom; d <= top; d++) {
      const { step } = pitchFromDiatonic(d);
      const base = keyAlter(options.fifths, step) + Number(step === leading);
      const accidentals = options.accidentals === "chromatic" ? (base === 0 ? [-1, 1] : [0]) : [];
      for (const alter of [base, ...accidentals]) {
        const note = melodyNote(staff, pitchFromDiatonic(d, alter), options.fifths, options.minor, options.harmonic);
        if (note.midi >= low && note.midi <= high) notes.push(note);
      }
    }
    return [staff, notes];
  }));
}

/** @template T @param {() => number} rng @param {T[]} items @param {(item: T) => number} score */
export function weightedPick(rng, items, score) {
  const weights = items.map((item) => Math.exp(score(item)));
  let roll = rng() * weights.reduce((a, b) => a + b, 0);
  for (const [i, weight] of weights.entries()) {
    roll -= weight;
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}

/** @param {MelodyNote} note @param {MelodyNote[]} history @param {typeof NOTE_WEIGHTS} [weights] */
export function weightedNoteScore(note, history, weights = NOTE_WEIGHTS) {
  const last = history.at(-1);
  const before = history.at(-2);
  const third = history.at(-3);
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
  const loop = third && before && last && note.midi === before.midi && last.midi === third.midi;
  let score = weights.steps * motion + weights.tone * tone + weights.resolution * resolution;
  score -= weights.variety * (0.23 * frequency + (loop ? 1 : 0));
  if (last && !sameStaff) score -= Math.max(0, Math.abs(note.midi - last.midi) - 3) * 0.13;
  return score;
}

/**
 * Plan around readable destinations while giving each playable register and staff a chance to appear.
 * A stream generates complete phrases lazily, independent of the engine's request sizes.
 * @param {MelodyOptions & Partial<Pick<import("./music.js").GenerationOptions, "chords" | "chordStyle" | "maxChordNotes" | "chordPower">>} options
 * @param {{ length?: number, rng?: () => number }} [config]
 * @returns {{ take: (count: number) => PracticeItem[] } | null}
 */
export function createMelodicStream(options, { length = Infinity, rng = Math.random } = {}) {
  const pools = singleNotePools(options);
  const staves = /** @type {Staff[]} */ (Object.keys(pools)).filter((staff) => pools[staff]?.length);
  if (!staves.length) return null;
  /** @type {Record<Staff, StaffPractice>} */
  const byStaff = {
    treble: { notes: pools.treble ?? [], visits: 0, positions: new Map(), previous: null },
    bass: { notes: pools.bass ?? [], visits: 0, positions: new Map(), previous: null },
  };
  const chordPools = options.chords ? {
    treble: createMelodicChordPool(byStaff.treble.notes, options, rng),
    bass: createMelodicChordPool(byStaff.bass.notes, options, rng),
  } : null;
  /** @type {MelodyNote[]} */
  const recent = [];
  /** @type {PracticeItem[]} */
  let pending = [];
  let produced = 0;
  let phrases = Math.max(1, Math.round(length / PREFERRED_PHRASE_LENGTH));
  let chromatic = 0;
  let tones = 0;
  const midiVisits = new Uint32Array(128);
  const maxLeap = options.maxLeap ?? 7;

  /** @param {MelodyNote} note */
  function coverageScore(note) {
    const visits = byStaff[note.staff].positions.get(note.d) ?? 0;
    return -0.85 * Math.log1p(visits) - 0.65 * Math.log1p(midiVisits[note.midi]);
  }

  function nextPhrase() {
    const remaining = length - produced;
    const size = phrases === 1 ? remaining : Number.isFinite(remaining)
      ? Math.round(remaining / phrases) + Math.floor(rng() * 3) - 1
      : PREFERRED_PHRASE_LENGTH + Math.floor(rng() * 5) - 2;
    const first = weightedPick(rng, staves, (staff) => -2 * byStaff[staff].visits / Math.max(1, produced));
    const second = staves.find((staff) => staff !== first);
    const split = second && size > 1 ? Math.max(1, Math.floor(size * (0.4 + 0.25 * rng()))) : size;
    const lastStaff = split === size ? first : second ?? first;
    const isFinal = remaining === size;
    const wantsCadence = size >= 4 && (isFinal || rng() < 0.52);
    const tonics = wantsCadence ? byStaff[lastStaff].notes.filter((note) => note.inKey && note.degree === 0) : [];
    const goals = Object.fromEntries(staves.map((staff) => [staff, weightedPick(rng, byStaff[staff].notes, coverageScore)]));
    /** @type {PracticeItem[]} */
    const items = [];
    for (let index = 0; index < size; index++) {
      const staff = index < split ? first : lastStaff;
      const practice = byStaff[staff];
      const previous = practice.previous;
      const toEnd = size - 1 - index;
      const closing = staff === lastStaff && tonics.length > 0 && toEnd < 3;
      const chordPool = chordPools?.[staff];
      const voicings = chordPool?.choices(previous) ?? [];
      /** @param {MelodyNote} candidate @param {boolean} explore */
      const noteScore = (candidate, explore) => {
        const coverage = coverageScore(candidate);
        if (explore) return 1.65 * coverage;
        let score = weightedNoteScore(candidate, recent) + coverage;
        score -= 0.12 * Math.abs(candidate.d - goals[staff].d);
        if (closing) {
          const distance = Math.min(...tonics.map((tonic) => Math.abs(candidate.d - tonic.d)));
          if (toEnd === 0 && distance === 0 && candidate.inKey) score += isFinal ? 4 : 2.8;
          else if (toEnd > 0) score -= Math.min(distance, 8) * 0.25;
        }
        return score;
      };
      /** @type {MelodyNote[]} */
      let notes;
      if (chordPool && voicings.length) {
        const explore = !closing && rng() < 0.23;
        const chosen = weightedPick(rng, voicings, ({ top, bottom, notes }) => {
          const innerCoverage = notes.reduce((sum, note) => sum + coverageScore(note), 0) / notes.length;
          const bassMotion = previous === null ? 0 : 0.12 * Math.abs(bottom - previous);
          return noteScore(top, explore) + 0.4 * innerCoverage - (explore ? 0 : bassMotion);
        });
        notes = chordPool.realize(chosen.notes, closing);
      } else {
        let legal = practice.notes.filter((note) => previous === null || Math.abs(note.d - previous) <= maxLeap);
        if (options.accidentals === "chromatic") {
          // Maintain exposure to accidentals when both kinds of spelling are available.
          const chance = Math.max(0.05, Math.min(0.5, 0.20 + 0.05 * (0.20 * tones - chromatic)));
          const useInKey = closing || rng() >= chance;
          const spelling = legal.filter((note) => note.inKey === useInKey);
          if (spelling.length) legal = spelling;
        }
        // Exploration keeps harder intervals and seldom-read pitches in circulation.
        const explore = !closing && rng() < 0.23;
        notes = [weightedPick(rng, legal, (candidate) => noteScore(candidate, explore))];
      }
      practice.previous = notes[0].d;
      practice.visits++;
      recent.push(notes[notes.length - 1]);
      if (recent.length > RECENT_NOTES) recent.shift();
      for (const note of notes) {
        practice.positions.set(note.d, (practice.positions.get(note.d) ?? 0) + 1);
        midiVisits[note.midi]++;
        chromatic += Number(!note.inKey);
      }
      tones += notes.length;
      produced++;
      items.push({ staff, notes: notes.map(({ pitch }) => ({ ...pitch })) });
    }
    phrases--;
    return items;
  }

  return {
    take(count) {
      const items = [];
      while (items.length < count) {
        if (!pending.length && produced < length) pending = nextPhrase();
        if (!pending.length) break;
        items.push(...pending.splice(0, count - items.length));
      }
      return items;
    },
  };
}
