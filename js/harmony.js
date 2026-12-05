import { keyAlter, midiOf, pitchFromDiatonic, pitchName } from "./music.js";
import { weightedPick } from "./melody.js";

// de Clercq & Temperley (2011), Table 3, transcribed for the roots used by our scales.
// https://davidtemperley.com/wp-content/uploads/2015/11/declercq-temperley-pm11.pdf#page=15
// Rows and columns are semitones above the tonic, including the lowered minor degrees.
const ROOTS = [0, 2, 3, 4, 5, 7, 8, 9, 10, 11];
const TRANSITIONS = [
  [0, 132, 94, 44, 1052, 710, 104, 302, 470, 16],
  [120, 0, 2, 20, 58, 97, 0, 24, 10, 0],
  [50, 6, 0, 0, 64, 2, 67, 0, 41, 0],
  [16, 39, 0, 0, 46, 6, 0, 60, 3, 4],
  [1162, 30, 98, 45, 0, 514, 57, 72, 90, 4],
  [788, 36, 6, 17, 392, 0, 6, 191, 48, 0],
  [208, 1, 0, 0, 22, 22, 0, 10, 78, 0],
  [144, 87, 0, 32, 260, 124, 21, 0, 3, 0],
  [386, 0, 11, 2, 188, 26, 114, 6, 0, 0],
  [18, 0, 0, 12, 0, 0, 0, 3, 0, 0],
];

export function scaleTriads(options, pool) {
  const tonic = pool[0].d - pool[0].degree;
  const scale = Array.from({ length: 7 }, (_, degree) => {
    const pitch = pitchFromDiatonic(tonic + degree);
    pitch.alter = keyAlter(options.fifths, pitch.step) + Number(!!options.harmonic && degree === 6);
    return pitch;
  });
  return scale.map((root, degree) => {
    const degrees = [degree, (degree + 2) % 7, (degree + 4) % 7];
    const interval = (i) => (midiOf(scale[degrees[i]]) - midiOf(root) + 12) % 12;
    const suffix = interval(2) === 6 ? "dim" : interval(2) === 8 ? "aug" : interval(1) === 3 ? "m" : "";
    return {
      name: pitchName(root).replace(/-?\d+$/, "") + suffix,
      rootIndex: ROOTS.indexOf(midiOf(root) - midiOf(scale[0])),
      degree, degrees,
    };
  });
}

export function nextTriad(chords, choices, chord, rng) {
  return !chord && choices.includes(chords[0]) ? chords[0]
      : weightedPick(rng, choices, (next) => chord ? Math.log1p(TRANSITIONS[chord.rootIndex][next.rootIndex]) : 0);
}
