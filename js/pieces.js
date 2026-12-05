// Pitch-reading excerpts from public-domain Mutopia editions. Each array is one
// measure of the excerpt. Durations and onset spacing are in sixteenth notes.
import { diatonicOf, keyAlter, pitchFromMidi, resolveKey } from "./music.js";

const note = (midi, ticks) => ({ midi, ticks });
const phrase = (pitches, ticks) => pitches.map((midi, i) => note(midi, Array.isArray(ticks) ? ticks[i] : ticks));
// Each group ends at a beam break in the written rhythm.
const beam = (notes, size = notes.length) => notes.map((event, i) => ({
  ...event, beamToNext: i + 1 < notes.length && (i + 1) % size !== 0,
}));
const minuetBar = (first, ...tail) => [note(first, 4), ...beam(phrase(tail, 2))];
const silentNightBar = (a, b, c, d) => [...beam([note(a, 3), note(b, 1)]), note(c, 2), { ...note(d, 4), restAfter: 2 }];
const eliseBar = (first, ...tail) => [{ ...note(first, 2), restAfter: 1 }, ...beam(phrase(tail, 1))];

// BWV 846 overlays three voices. Each half-bar begins with a sustained bass note,
// then a second bass voice tied across the beat, beneath the treble arpeggio.
function preludeBar(low, middle, a, b, c) {
  const half = [
    { ...note(low, 8), staff: "bass", stem: "Down", advance: 1, rests: [{ staff: "treble", ticks: 2 }, { staff: "bass", ticks: 1, offset: -5 }] },
    { ...note(middle, 3), staff: "bass", stem: "Up", advance: 1, tieTo: 3, soundingTicks: 7 },
    ...beam(phrase([a, b], 1)),
    ...beam([{ ...note(c, 1), continuation: middle }, ...phrase([a, b, c], 1)]),
  ];
  return [...half, ...half];
}

/** @typedef {{ midi: number, ticks: number, restAfter?: number, grace?: boolean, beamToNext?: boolean, staff?: string,
 * stem?: string, advance?: number, rests?: { staff: string, ticks: number, offset?: number }[],
 * continuation?: number, tieTo?: number, soundingTicks?: number }} ScoreNote */
/** @typedef {{ id: string, title: string, composer: string, passage: string, difficulty: string,
 * staff: import("./settings.js").Settings["clef"], key: import("./music.js").KeySpec, edition: number,
 * editor: string, meter: number[], bars: ScoreNote[][], doubleBars?: number[], endRepeat?: boolean }} Piece */
/** @type {Piece[]} */
export const PIECES = [
  {
    id: "ode-to-joy", title: "Ode to Joy", composer: "Ludwig van Beethoven",
    passage: "Soprano · bars 1–8", difficulty: "easy", staff: "treble", key: 1, edition: 528, editor: "Peter Chubb",
    meter: [4, 4], doubleBars: [4, 8],
    bars: [phrase([71,71,72,74], 4), phrase([74,72,71,69], 4), phrase([67,67,69,71], 4), phrase([71,69,69], [6,2,8]),
           phrase([71,71,72,74], 4), phrase([74,72,71,69], 4), phrase([67,67,69,71], 4), phrase([69,67,67], [6,2,8])],
  },
  {
    id: "silent-night", title: "Silent Night", composer: "Franz Xaver Gruber",
    passage: "Soprano · bars 1–4", difficulty: "easy", staff: "treble", key: 2, edition: 81, editor: "Peter Chubb",
    meter: [6, 8],
    bars: [silentNightBar(69,71,69,66), silentNightBar(69,71,69,66),
           silentNightBar(76,75,76,73), silentNightBar(74,73,74,69)],
  },
  {
    id: "minuet-in-g", title: "Minuet in G", composer: "Christian Petzold",
    passage: "BWV Anh. 114 · right hand · bars 1–8", difficulty: "medium", staff: "treble", key: 1, edition: 75, editor: "Allen Garvin",
    meter: [3, 4],
    bars: [minuetBar(74,67,69,71,72), phrase([74,67,67], 4), minuetBar(76,72,74,76,78), phrase([79,67,67], 4),
           minuetBar(72,74,72,71,69), minuetBar(71,72,71,69,67), minuetBar(66,67,69,71,67),
           [{ ...note(71, 2), grace: true }, note(69, 12)]],
  },
  {
    id: "fur-elise", title: "Für Elise", composer: "Ludwig van Beethoven",
    passage: "WoO 59 · right hand · opening phrase", difficulty: "medium", staff: "treble", key: "min:0", edition: 931, editor: "Stelios Samelis",
    meter: [3, 8], endRepeat: true,
    bars: [beam(phrase([76,75], 1)), beam(phrase([76,75,76,71,74,72], 1)), eliseBar(69,60,64,69), eliseBar(71,64,68,71), eliseBar(72,64,76,75),
           beam(phrase([76,75,76,71,74,72], 1)), eliseBar(69,60,64,69), eliseBar(71,64,72,71), [note(69, 4)]],
  },
  {
    id: "prelude-in-c", title: "Prelude in C major", composer: "Johann Sebastian Bach",
    passage: "BWV 846 · bars 1–4", difficulty: "hard", staff: "grand", key: 0, edition: 5, editor: "Tobias Erbsland",
    meter: [4, 4],
    bars: [preludeBar(60,64,67,72,76), preludeBar(60,62,69,74,77), preludeBar(59,62,67,74,77), preludeBar(60,64,67,72,76)],
  },
  {
    id: "cello-suite-1", title: "Cello Suite No. 1 · Prelude", composer: "Johann Sebastian Bach",
    passage: "BWV 1007 · bars 1–4", difficulty: "hard", staff: "bass", key: 1, edition: 517, editor: "Andreas Scherer",
    meter: [4, 4],
    bars: [[43,50,59,57,59,50,59,50,43,50,59,57,59,50,59,50],
           [43,52,60,59,60,52,60,52,43,52,60,59,60,52,60,52],
           [43,54,60,59,60,54,60,54,43,54,60,59,60,54,60,54],
           [43,55,59,57,59,55,59,55,43,55,59,57,59,55,59,54]].map((bar) => beam(phrase(bar, 1), 4)),
  },
];

/** @param {Piece} piece */
export function pieceItems(piece) {
  const { fifths } = resolveKey(piece.key);
  return piece.bars.flatMap((bar, measure) => {
    const accidentals = new Map();
    let barline = "single";
    if (piece.doubleBars?.includes(measure + 1)) barline = "double";
    if (piece.endRepeat && measure === piece.bars.length - 1) barline = "end-repeat";
    return bar.map((event, i) => {
      const pitch = pitchFromMidi(event.midi);
      const position = diatonicOf(pitch);
      const previous = accidentals.get(position) ?? keyAlter(fifths, pitch.step);
      accidentals.set(position, pitch.alter);
      const staff = /** @type {import("./music.js").Staff} */ (event.staff ?? (piece.staff === "grand" ? "treble" : piece.staff));
      return {
        staff, notes: [pitch], barStart: i === 0,
        barEnd: i === bar.length - 1 && barline,
        rhythm: { ...event, accidental: pitch.alter !== previous },
      };
    });
  });
}

const FAVOURITES = "monkeyscore.favouritePieces";
let sessionFavourites = new Set();
let storageWritable = true;
export function favouritePieces() {
  if (!storageWritable) return sessionFavourites;
  try {
    const ids = JSON.parse(localStorage.getItem(FAVOURITES) ?? "[]");
    sessionFavourites = new Set(Array.isArray(ids) ? ids : []);
  } catch { /* Keep this session's selection if storage is unavailable. */ }
  return sessionFavourites;
}

export function toggleFavourite(id) {
  const ids = favouritePieces();
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  try { localStorage.setItem(FAVOURITES, JSON.stringify([...ids])); }
  catch { storageWritable = false; }
  return ids.has(id);
}

const normalize = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function matchingPieces(cfg, query = "") {
  const favourites = cfg.pieceFavouritesOnly ? favouritePieces() : null;
  const terms = normalize(query).trim().split(/\s+/);
  return PIECES.filter((piece) => (cfg.pieceDifficulty === "all" || cfg.pieceDifficulty === piece.difficulty)
    && (!favourites || favourites.has(piece.id))
    && terms.every((term) => normalize([piece.title, piece.composer, piece.passage].join(" ")).includes(term)));
}

export function randomPiece(cfg, previousId) {
  const matches = matchingPieces(cfg);
  const pool = matches.length > 1 ? matches.filter((piece) => piece.id !== previousId) : matches;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}
