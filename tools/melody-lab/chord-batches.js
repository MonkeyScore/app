import { scaleTriads, nextTriad } from "../../js/harmony.js";
import { singleNotePools, weightedPick } from "../../js/melody.js";

// Close-position inversions keep the three voices within one hand span.
function bassVoicings(pool, degrees) {
  const tones = pool.filter((note) => degrees.includes(note.degree));
  const voicings = [];
  for (let i = 0; i + 2 < tones.length; i++) {
    voicings.push(tones.slice(i, i + 3).map((note) => note.midi));
  }
  return voicings;
}

function closestVoicing(voicings, previous) {
  const target = previous ?? [48, 52, 55];
  const motion = (notes) => notes.reduce((sum, midi, i) => sum + Math.abs(midi - target[i]), 0);
  return voicings.reduce((best, notes) => motion(notes) < motion(best) ? notes : best);
}

export function createChordBatches(options, rng, { batchSize = 4, length = Infinity, twoHands = false } = {}) {
  const pools = singleNotePools({ ...options, clef: twoHands ? "grand" : options.clef, accidentals: "diatonic" });
  const pool = twoHands ? pools.treble.filter((note) => note.midi >= 60) : Object.values(pools).flat();
  const bass = twoHands ? pools.bass.filter((note) => note.midi < 60) : [];
  const rangeError = "Widen the MIDI range or add ledger lines so two different triads fit below middle C with a melody above.";
  if (twoHands && !pool.length) throw new Error(rangeError);
  if (!pool.length) throw new Error("Chord batches need an in-key note. Widen the MIDI range or change the key.");
  const chords = scaleTriads(options, pool).map((chord) => ({
    ...chord, notes: pool.filter((note) => chord.degrees.includes(note.degree)),
    voicings: twoHands ? bassVoicings(bass, chord.degrees) : [],
  }));
  const previous = {};
  const heard = new Set();
  const reachable = (note) => previous[note.staff] == null || Math.abs(previous[note.staff] - note.d) <= (options.maxLeap ?? 7);
  let chord;
  let staff;
  let generated = 0;
  let bassChord;
  function startBatch() {
    const choices = chords.filter((next) => next !== chord && next.notes.some(reachable) && (!twoHands || next.voicings.length));
    if (!choices.length) throw new Error(rangeError);
    // Start on the tonic when playable. One pseudocount keeps rare transitions possible.
    chord = nextTriad(chords, choices, chord, rng);
    const staves = [...new Set(chord.notes.filter(reachable).map((note) => note.staff))];
    staff = staves[Math.floor(rng() * staves.length)];
    if (twoHands) bassChord = closestVoicing(chord.voicings, bassChord);
    heard.clear();
  }
  return {
    take(count) {
      const items = [];
      while (items.length < count && generated < length) {
        const batchStart = generated % batchSize === 0;
        if (batchStart) startBatch();
        const choices = chord.notes.filter((note) => note.staff === staff && reachable(note));
        const note = weightedPick(rng, choices, (note) =>
          (heard.has(note.degree) ? 0 : 2) - Number(previous[staff] === note.d)
          - (twoHands && previous[staff] != null ? 0.45 * Math.abs(previous[staff] - note.d) : 0));
        previous[staff] = note.d;
        heard.add(note.degree);
        items.push({ staff, notes: [{ ...note.pitch }], chordName: chord.name, batchStart });
        if (twoHands && (generated % batchSize) % 4 === 0) items.at(-1).bassMidi = [...bassChord];
        generated++;
      }
      return items;
    },
  };
}
