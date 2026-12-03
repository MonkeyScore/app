import { scaleTriads, nextTriad } from "./harmony.js";
import { singleNotePools, weightedPick } from "./melody.js";

// Only attacks become reading targets. Each target carries the combined pitches
// for input matching, and the number written on the bass staff for engraving.
/** @returns {{ take(count: number): import("./music.js").PracticeItem[] } | null} */
export function createHarmonyPractice(options, cfg, batchSize, rng = Math.random) {
  const pools = singleNotePools({ ...options, accidentals: "diatonic" });
  const hands = Object.entries(pools).map(([staff, pool]) => {
    const bass = staff === "bass";
    const notes = pool.filter((note) => options.clef !== "grand" || (bass ? note.midi < 60 : note.midi >= 60));
    return { staff, notes, bass, style: bass ? cfg.leftHand : cfg.rightHand,
      spacing: bass ? cfg.leftSpacing : cfg.rightSpacing, previous: null, attacks: 0 };
  }).filter((hand) => hand.notes.length);
  if (!hands.length) return null;
  const chords = scaleTriads(options, hands[0].notes);
  const leap = Math.min(4, options.maxLeap ?? 4);
  let chord, upcoming, emitted = 0, slot = 0;

  function choices(hand, harmony) {
    const tones = hand.notes.filter((note) => harmony.degrees.includes(note.degree));
    return tones.map((note, i) => {
      // The melody is the upper voice on treble and the lower voice on bass.
      const size = Math.min(3, cfg.maxChordNotes);
      const stack = hand.bass ? tones.slice(i, i + size) : tones.slice(Math.max(0, i + 1 - size), i + 1);
      return { note, stack };
    }).filter(({ note }) => !hand.previous || Math.abs(note.d - hand.previous.d) <= leap);
  }

  function part(hand, offset, available) {
    const wantsChord = hand.style === "chords" || (hand.style === "mixed" && (hand.bass ? hand.attacks % 2 === 1 : rng() < 0.35));
    hand.attacks++;
    if (wantsChord) {
      const size = Math.max(...available.map(({ stack }) => stack.length));
      available = available.filter(({ stack }) => stack.length === size);
    }
    const { note, stack } = weightedPick(rng, available, ({ note }) => {
      const motion = hand.previous ? Math.abs(hand.previous.d - note.d) : 0;
      const root = hand.bass && offset === 0 && note.degree === chord.degree;
      const approach = hand.bass && upcoming && offset > 0
        ? Math.min(3, ...hand.notes.filter((tone) => tone.degree === upcoming.degree).map((tone) => Math.abs(tone.d - note.d))) : 0;
      return Number(root) * 3 - 0.45 * motion - 0.5 * approach - Number(hand.previous?.d === note.d);
    });
    hand.previous = note;
    return (wantsChord ? stack : [note]).map((tone) => tone.pitch);
  }

  return {
    take(count) {
      const items = [];
      while (items.length < count) {
        const offset = emitted % batchSize;
        if (offset === 0) {
          slot = 0;
          const playable = chords.filter((next) => next !== chord && hands.every((hand) => choices(hand, next).length));
          if (!playable.length && !chord) return items;
          if (playable.length) chord = playable.includes(upcoming) ? upcoming : nextTriad(chords, playable, chord, rng);
          const following = chords.filter((next) => next !== chord && hands.every((hand) => choices(hand, next).length));
          upcoming = following.length ? nextTriad(chords, following, chord, rng) : null;
        }
        let bass = [], treble = [];
        do {
          for (const hand of hands) {
            const active = hand.spacing === "pattern" ? (hand.bass ? [0, 3] : [0, 1, 2]).includes(slot % 4) : slot % hand.spacing === 0;
            if (!active) continue;
            const pitches = part(hand, offset, choices(hand, chord));
            if (hand.bass) bass = pitches;
            else treble = pitches;
          }
          slot++;
        } while (!bass.length && !treble.length);
        items.push({ staff: treble.length ? "treble" : "bass", notes: [...bass, ...treble],
          bassCount: bass.length, chordName: chord.name, batchStart: offset === 0 });
        emitted++;
      }
      return items;
    },
  };
}
