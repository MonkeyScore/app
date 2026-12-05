import { scaleTriads, nextTriad } from "./harmony.js";
import { singleNotePools, weightedPick } from "./melody.js";
import { createMelodicChordPool } from "./melody-chords.js";

const chordTone = (note, chord) => note.inKey && chord.degrees.includes(note.degree);

// Playtest controls live only in this tab and reset when the page reloads.
export const harmonyTuning = { weight: 3, repetition: 2 };
export const chromaticWeight = 0.2;
export const chordToneWeight = (opening) => opening ? 2 * harmonyTuning.weight - 1 : harmonyTuning.weight;

function handSize(average, rng) {
  if (average === 1 || average === 5) return average;
  // Four optional pitches give a smooth distribution centered on the slider value.
  const chance = (average - 1) / 4;
  let size = 1;
  for (let i = 0; i < 4; i++) if (rng() < chance) size++;
  return size;
}

// Only attacks become reading targets. Each target carries the combined pitches
// for input matching, and the number written on the bass staff for engraving.
/** @returns {{ take(count: number): import("./music.js").PracticeItem[] } | null} */
export function createHarmonyPractice(options, cfg, batchSize, rng = Math.random) {
  const pools = singleNotePools(options);
  const leftShare = (100 - cfg.handBalance) / 200;
  const hands = Object.entries(pools).map(([staff, pool]) => {
    const bass = staff === "bass";
    const notes = pool.filter((note) => options.clef !== "grand" || (bass ? note.midi < 60 : note.midi >= 60));
    const average = bass ? cfg.leftNotes : cfg.rightNotes;
    const voicings = average === 1 ? null : createMelodicChordPool(notes, {
      ...options, chordStyle: "random", maxChordNotes: 5,
    }, rng);
    return { notes, bass, average, voicings, previous: null, echoes: [] };
  }).filter((hand) => hand.notes.length && (options.clef !== "grand" || (hand.bass ? leftShare > 0 : leftShare < 1)));
  if (!hands.length) return null;
  const chords = scaleTriads(options, hands[0].notes);
  const leap = options.maxLeap ?? 7;
  let chord, upcoming, emitted = 0, excessLeft = 0;

  function reachable(hand, note) {
    return !hand.previous || Math.abs(note.d - hand.previous.d) <= leap;
  }

  function nextChoices() {
    const other = chords.filter((next) => next !== chord);
    const playable = other.filter((next) => hands.every((hand) =>
      hand.notes.some((note) => chordTone(note, next) && reachable(hand, note))));
    return playable.length ? playable : other;
  }

  function part(hand, offset) {
    const size = handSize(hand.average, rng);
    const echo = hand.echoes[offset];
    const echoBonus = Math.log(harmonyTuning.repetition);
    const voicings = size > 1 ? hand.voicings.choices(hand.previous?.d ?? null, hand.bass ? "bottom" : "top", size) : [];
    const chordBonus = Math.log(chordToneWeight(offset === 0));
    const toneScore = (note) => chordTone(note, chord) ? chordBonus : note.inKey ? 0 : Math.log(chromaticWeight);
    const voiceScore = (note) => {
      const motion = hand.previous ? Math.abs(note.d - hand.previous.d) : 0;
      let score = -0.14 * motion - Number(note.midi === hand.previous?.midi);
      if (hand.bass && offset === 0 && note.inKey && note.degree === chord.degree) score += Math.log(3);
      if (hand.bass && offset === batchSize - 1) {
        const distance = Math.abs(note.degree - upcoming.degree);
        score -= 0.35 * Math.min(distance, 7 - distance);
      }
      return score;
    };
    let notes, voicing;
    if (voicings.length) {
      voicing = weightedPick(rng, voicings, (candidate) => {
        const { notes, top } = candidate;
        let score = voiceScore(hand.bass ? notes[0] : top) + (candidate === echo?.voicing ? echoBonus : 0);
        for (const note of notes) score += toneScore(note);
        // Favor distinct pitch classes over an octave doubling.
        if ((top.midi - notes[0].midi) % 12 === 0) score -= chordBonus;
        return score;
      });
      // The added weight replays the heard voicing, including any chromatic alterations.
      const repeat = voicing === echo?.voicing && echoBonus > 0 && rng() < 1 - 1 / harmonyTuning.repetition;
      notes = repeat ? echo.notes : hand.voicings.realize(voicing.notes, false);
      if (notes.at(-1).midi - notes[0].midi > 12) notes = voicing.notes;
    } else {
      notes = [weightedPick(rng, hand.notes.filter((note) => reachable(hand, note)),
        (note) => toneScore(note) + voiceScore(note) + (echo?.notes.length === 1 && note === echo.notes[0] ? echoBonus : 0))];
    }
    // A repeated position gets one batch without a bonus, even if it repeated by chance.
    const matched = echo?.notes.length === notes.length && notes.every((note, i) => note.midi === echo.notes[i].midi);
    hand.echoes[offset] = matched ? undefined : { notes, voicing };
    hand.previous = hand.bass ? notes[0] : notes.at(-1);
    return notes.map((note) => note.pitch);
  }

  return {
    take(count) {
      const items = [];
      while (items.length < count) {
        const offset = emitted % batchSize;
        if (offset === 0) {
          const playable = nextChoices();
          chord = playable.includes(upcoming) ? upcoming : nextTriad(chords, playable, chord, rng);
          upcoming = nextTriad(chords, nextChoices(), chord, rng);
        }
        let bass = [], treble = [];
        // Near the target, allow simultaneous attacks. Otherwise let the hand
        // behind its share catch up, counting every pitch in the actual voicing.
        let active = hands;
        if (hands.length === 2) {
          const nearTarget = Math.abs(excessLeft) < 0.75;
          if (!nearTarget || rng() >= 0.35) {
            const useBass = nearTarget ? rng() < leftShare : excessLeft < 0;
            active = hands.filter((hand) => hand.bass === useBass);
          }
        }
        for (const hand of hands) {
          if (!active.includes(hand)) hand.echoes[offset] = undefined;
          else if (hand.bass) bass = part(hand, offset);
          else treble = part(hand, offset);
        }
        excessLeft += bass.length - leftShare * (bass.length + treble.length);
        items.push({ staff: treble.length ? "treble" : "bass", notes: [...bass, ...treble],
          bassCount: bass.length, chordName: chord.name, batchStart: offset === 0 });
        emitted++;
      }
      return items;
    },
  };
}
