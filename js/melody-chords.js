// @ts-check
import { CHORD_SHAPES, chordSize } from "./music.js";

/** @typedef {import("./melody.js").MelodyNote} MelodyNote */
/** @typedef {Pick<import("./music.js").GenerationOptions, "accidentals" | "maxLeap" | "chordStyle" | "maxChordNotes" | "chordPower">} ChordOptions */
/** @typedef {{ notes: MelodyNote[], bottom: number, top: MelodyNote }} Voicing */

/**
 * Precompute the legal voicings on one staff. Chord density requests a size, then the
 * current bass position may narrow it to smaller voicings (or a single note).
 * @param {MelodyNote[]} notes
 * @param {ChordOptions} options
 * @param {() => number} rng
 */
export function createMelodicChordPool(notes, options, rng) {
  const style = options.chordStyle ?? "random";
  const sizeLimit = options.maxChordNotes ?? 3;
  const leap = options.maxLeap ?? 7;
  /** @type {Map<number, MelodyNote[]>} */
  const spellings = new Map();
  for (const note of notes) {
    if (!spellings.has(note.d)) spellings.set(note.d, []);
    spellings.get(note.d)?.push(note);
  }
  /** @param {number} d @param {number} [aboveMidi] */
  const noteAt = (d, aboveMidi = -Infinity) => {
    const pitches = spellings.get(d);
    const inKey = pitches?.find((pitch) => pitch.inKey && pitch.midi > aboveMidi);
    return inKey ?? (style === "random" ? pitches?.find((pitch) => pitch.midi > aboveMidi) : undefined);
  };

  /** @returns {Voicing[][]} */
  const bySize = () => Array.from({ length: sizeLimit + 1 }, () => []);
  /** @param {MelodyNote[]} stack @returns {Voicing} */
  const voicing = (stack) => ({ notes: stack, bottom: stack[0].d, top: stack[stack.length - 1] });
  const random = bySize();
  if (style === "random") {
    /** @param {MelodyNote[]} stack */
    function stackWithinOctave(stack) {
      const { bottom, top } = voicing(stack);
      if (stack.length > 1) random[stack.length].push({ notes: stack, bottom, top });
      if (stack.length >= sizeLimit) return;
      for (let distance = 1; distance <= 3 && top.d + distance <= bottom + 7; distance++) {
        const next = noteAt(top.d + distance, top.midi);
        if (next) stackWithinOctave([...stack, next]);
      }
    }
    for (const d of spellings.keys()) {
      const bottom = noteAt(d);
      if (bottom) stackWithinOctave([bottom]);
    }
  }

  /** @param {"triads" | "sevenths"} type */
  function shaped(type) {
    const buckets = bySize();
    if (style !== type && style !== "both") return buckets;
    for (const shape of CHORD_SHAPES[type]) {
      for (const bottom of spellings.keys()) {
        /** @type {MelodyNote[]} */
        const stack = [];
        for (const offset of shape.slice(0, sizeLimit)) {
          const note = noteAt(bottom + offset - shape[0], stack.at(-1)?.midi);
          if (!note) break;
          stack.push(note);
          if (stack.length > 1) buckets[stack.length].push(voicing([...stack]));
        }
      }
    }
    return buckets;
  }
  const triads = shaped("triads");
  const sevenths = shaped("sevenths");

  return {
    /** @param {number | null} previous @param {"bottom" | "top"} [voice] @param {number} [requestedSize] */
    choices(previous, voice = "bottom", requestedSize) {
      const family = style === "both" ? (rng() < 0.5 ? "triads" : "sevenths") : style;
      const buckets = family === "random" ? random : family === "triads" ? triads : sevenths;
      const max = Math.min(sizeLimit, family === "triads" ? 3 : family === "sevenths" ? 4 : sizeLimit);
      for (let size = requestedSize ?? chordSize(rng, max, options.chordPower); size > 1; size--) {
        const playable = buckets[size].filter(({ bottom, top }) =>
          previous === null || Math.abs((voice === "top" ? top.d : bottom) - previous) <= leap);
        if (playable.length) return playable;
      }
      return [];
    },
    /** @param {MelodyNote[]} notes @param {boolean} closing */
    realize(notes, closing) {
      if (style !== "random" || options.accidentals !== "chromatic") return notes;
      const result = [...notes];
      for (const [i, note] of notes.entries()) {
        if (!note.inKey || (closing && i === notes.length - 1) || rng() >= 0.2) continue;
        const low = result[i - 1]?.midi ?? -Infinity;
        const high = result[i + 1]?.midi ?? Infinity;
        const variants = spellings.get(note.d)?.filter((p) => !p.inKey && p.midi > low && p.midi < high) ?? [];
        if (variants.length) result[i] = variants[Math.floor(rng() * variants.length)];
      }
      return result;
    },
  };
}
