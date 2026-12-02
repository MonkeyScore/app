// Lessons use curated prompt pools so the skill in the example always appears in the exercise.
import { keyAlter, midiOf, STEP_NAMES } from "./music.js";
import { melodyNote, weightedNoteScore, weightedPick } from "./melody.js";

export const LESSON_LENGTH = 16;

/** @typedef {{ staff: import("./music.js").Staff, prompt: string }} LessonPrompt */
/** @typedef {{ count: number, pool: LessonPrompt[], maxLeap?: number }} LessonGroup */
/**
 * @typedef {{ id: string, title: string, intro: string | string[], clef?: import("./settings.js").Settings["clef"],
 *   ledgerLines?: import("./settings.js").Settings["ledgerLines"], fifths?: number[], alternate?: boolean,
 *   groups: LessonGroup[], example?: LessonPrompt[], examples?: LessonPrompt[][],
 * }} LessonDefinition
 */
/** @typedef {{ bestClean: number, attempts: number }} LessonProgress */

/** @param {LessonPrompt["staff"]} staff @param {string} prompts */
const pitches = (staff, prompts) => prompts.split(" ").map((prompt) => ({ staff, prompt }));
/** @param {string} prompts */
const treble = (prompts) => pitches("treble", prompts);
/** @param {string} prompts */
const bass = (prompts) => pitches("bass", prompts);
/** @param {number} count @param {...LessonPrompt[]} pools */
const group = (count, ...pools) => ({ count, pool: pools.flat() });
/** @param {number} maxLeap @param {LessonPrompt[]} pool */
const walk = (maxLeap, pool) => ({ count: LESSON_LENGTH, pool, maxLeap });

const trebleStaff = treble("E4 F4 G4 A4 B4 C5 D5 E5 F5");
const bassStaff = bass("G2 A2 B2 C3 D3 E3 F3 G3 A3");
const middle = [...treble("C4 D4 E4"), ...bass("A3 B3 C4")];
const outer = [...treble("G5 A5"), ...bass("E2 F2")];
const farther = [...treble("B5 C6"), ...bass("C2 D2")];
const thirds = treble("E4+G4 F4+A4 G4+B4 A4+C5 B4+D5 C5+E5 D5+F5");
const triads = treble("F4+A4+C5 G4+B4+D5 A4+C5+E5");

/** @type {{ title: string, lessons: LessonDefinition[] }[]} */
export const LESSON_SECTIONS = [
  { title: "Treble clef", lessons: [
    {
      id: "first-treble", title: "First treble notes", clef: "treble",
      intro: "The treble clef curls around G above middle C. Move one step down to the space for F, then one more to the bottom line for E.",
      example: treble("G4 F4 E4"), groups: [walk(1, treble("E4 F4 G4"))],
    },
    {
      id: "treble-steps", title: "Treble steps and skips", clef: "treble",
      intro: "A space next to a line is one step away. Two neighboring lines or two neighboring spaces are a skip apart. Try G–A–B and G–B.",
      example: treble("G4 A4 B4 G4 B4"), groups: [walk(2, treble("E4 F4 G4 A4 B4"))],
    },
    {
      id: "treble-staff", title: "The treble staff", clef: "treble",
      intro: "Use G as your starting point and count by steps. High C is in the third space and high F is on the top line.",
      example: treble("G4 C5 F5"), groups: [walk(2, trebleStaff)],
    },
  ] },
  { title: "Bass clef", lessons: [
    {
      id: "first-bass", title: "First bass notes", clef: "bass",
      intro: "The two bass-clef dots sit on either side of F below middle C. Step down to E in the space and D on the next line.",
      example: bass("F3 E3 D3"), groups: [walk(1, bass("D3 E3 F3"))],
    },
    {
      id: "bass-steps", title: "Bass steps and skips", clef: "bass",
      intro: "The same steps and skips work in bass clef. From F, skip down to D or step up to G.",
      example: bass("F3 D3 F3 G3 C3"), groups: [walk(2, bass("C3 D3 E3 F3 G3"))],
    },
    {
      id: "bass-staff", title: "The bass staff", clef: "bass",
      intro: "Read all five lines and four spaces. Low G is on the bottom line. A is on the top line, two steps above the F landmark.",
      example: bass("G2 D3 F3 A3"), groups: [walk(2, bassStaff)],
    },
  ] },
  { title: "Grand staff and ledger lines", lessons: [
    {
      id: "meet-grand-staff", title: "Meet the grand staff",
      intro: "Treble is on top and bass is below. Play four notes on one staff, then move to the other. Find each clef’s landmark when you switch.",
      example: [...treble("G4 F4"), ...bass("F3 E3")],
      groups: [group(4, treble("E4 F4 G4")), group(4, bass("D3 E3 F3")), group(4, treble("G4 A4 B4")), group(4, bass("C3 D3 E3"))],
    },
    {
      id: "switch-clefs", title: "Switch clefs", alternate: true,
      intro: "The notes now switch staves after every prompt. Look at the clef first, then find the note’s line or space.",
      example: [...treble("G4"), ...bass("F3"), ...treble("A4"), ...bass("E3")],
      groups: [group(8, treble("E4 F4 G4 A4 B4 C5")), group(8, bass("B2 C3 D3 E3 F3 G3"))],
    },
    {
      id: "middle-c", title: "Middle C", ledgerLines: 1,
      intro: "Middle C has a short line of its own below treble or above bass. Both spellings use the same piano key. Find it from either side.",
      example: [...treble("E4 D4 C4"), ...bass("C4 B3 A3")], groups: [group(16, middle)],
    },
    {
      id: "grand-staff-review", title: "Grand staff review", ledgerLines: 1,
      intro: "Read from the bottom of bass to the top of treble. Use middle C to find your place between the two staves.",
      example: [...bass("G2 F3 C4"), ...treble("C4 G4 F5")],
      groups: [group(4, bassStaff), group(4, bass("A3 B3 C4")), group(4, trebleStaff), group(4, treble("C4 D4 E4"))],
    },
    {
      id: "outer-ledger-lines", title: "Outer ledger lines", ledgerLines: 1,
      intro: "Keep counting by steps beyond the staff. Above treble, F–G–A lands on the first ledger line. Below bass, G–F–E does the same.",
      example: [...treble("F5 G5 A5"), ...bass("G2 F2 E2")],
      groups: [group(16, outer, treble("C4 D4 E4 G4 F5"), bass("G2 C3 F3 A3 C4"))],
    },
    {
      id: "second-ledger-line", title: "Farther from the staff", ledgerLines: 2,
      intro: "Past the first ledger line comes a space, then a second line. The second outer line is C above treble and C below bass.",
      example: [...treble("C6 A5 F5"), ...bass("C2 E2 G2")],
      groups: [group(16, farther, outer, treble("E4 G4 D5 F5"), bass("G2 B2 D3 F3"))],
    },
  ] },
  { title: "Key signatures and accidentals", lessons: [
    {
      id: "one-sharp", title: "One sharp",
      intro: "In G major, the sharp at the start of each staff changes every F to F♯. Look for it in both clefs and in different octaves.",
      fifths: [1], example: [...treble("E4 F4 G4 F5"), ...bass("E3 F3 G3")],
      groups: [group(16, treble("D4 E4 F4 G4 B4 D5 E5 F5 G5"), bass("G2 B2 D3 E3 F3 G3"))],
    },
    {
      id: "one-flat", title: "One flat",
      intro: "In F major, the flat at the start of each staff changes every B to B♭. On the piano, B♭ is the black key just below B.",
      fifths: [-1], example: [...bass("A2 B2 C3"), ...treble("A4 B4 C5")],
      groups: [group(16, treble("D4 F4 G4 A4 B4 C5 D5 F5"), bass("G2 A2 B2 C3 F3 G3 A3 B3"))],
    },
    {
      id: "two-accidentals", title: "Two sharps or flats",
      intro: ["This run is in D major. Play F♯ and C♯ wherever F and C appear on either staff.", "This run is in B♭ major. Play B♭ and E♭ wherever B and E appear on either staff."],
      fifths: [2, -2],
      examples: [[...treble("F4 C5"), ...bass("F3 C3")], [...treble("B4 E5"), ...bass("B2 E3")]],
      groups: [group(16, treble("E4 F4 G4 A4 B4 C5 D5 E5 F5"), bass("G2 A2 B2 C3 D3 E3 F3"))],
    },
    {
      id: "written-accidentals", title: "Written accidentals",
      intro: "Look just left of the note. A sharp raises it, a flat lowers it, and a natural cancels the key signature. Here F♮ cancels the F♯ in G major.",
      fifths: [1], example: [...treble("F4 F♮4 C♯5"), ...bass("E♭3 E3 F♮3")],
      groups: [group(16, treble("E4 F4 F♮4 G4 A♭4 B4 C5 C♯5 D5"), bass("B2 C3 D3 E♭3 E3 F3 F♮3"))],
    },
  ] },
  { title: "Chords and review", lessons: [
    {
      id: "two-notes-together", title: "Two notes together", clef: "treble",
      intro: "Read the bottom note first. A third skips one note, so its two heads sit on neighboring lines or neighboring spaces. Play both keys together. On the screen, tap each key in the chord.",
      example: treble("E4+G4 F4+A4 G4+B4"), groups: [group(16, thirds)],
    },
    {
      id: "triads", title: "Triads", clef: "treble",
      intro: "A root-position triad stacks two thirds. Find the bottom note, then read two skips upward. Play all three keys for each prompt.",
      example: triads, groups: [group(16, triads, treble("B4+D5+F5"))],
    },
    {
      id: "grand-staff-chords", title: "Chords on the grand staff",
      intro: "Switch between treble and bass. A prompt can be a single note, two notes, or a triad. Find the lowest note on its staff first.",
      example: [...treble("G4 G4+B4+D5"), ...bass("D3 B2+D3 C3+E3+G3")],
      groups: [group(16, treble("E4 F4 G4 A4 C5 E4+G4 A4+C5"), triads, bass("G2 C3 F3 A2+C3+E3 C3+E3+G3 B2+D3"))],
    },
    {
      id: "grand-staff-challenge", title: "Grand staff challenge", ledgerLines: 2, fifths: [1],
      intro: "Read both clefs in G major. Watch for ledger lines, written accidentals, and stacks of two or three notes.",
      example: [...treble("C4 F♮4 G4+B4+D5 C6"), ...bass("C2 C3+E3 A3")],
      groups: [group(16, treble("C4 F♮4 F4 C♯5 E♭5 A5 C6 E4+G4 G4+B4+D5"), bass("C2 E2 G2 B2+D3 C3+E3+G3 F3 F♮3"))],
    },
  ] },
];

export const LESSONS = LESSON_SECTIONS.flatMap(({ lessons }) => lessons);
export const lessonAfter = (lesson) => LESSONS[LESSONS.indexOf(lesson) + 1];

const alters = { "♯": 1, "♭": -1, "♮": 0 };
/** @param {LessonPrompt} prompt @param {number} fifths @returns {import("./music.js").PracticeItem} */
function makeItem({ staff, prompt }, fifths) {
  return {
    staff,
    notes: prompt.split("+").map((name) => {
      const [, letter, sign, octave] = /^([A-G])([♯♭♮]?)(\d)$/.exec(name);
      const step = STEP_NAMES.indexOf(letter);
      return { step, octave: Number(octave), alter: sign ? alters[sign] : keyAlter(fifths, step) };
    }),
  };
}

/** @param {LessonGroup} group @param {() => number} rng @param {number} fifths @param {boolean} melodic @returns {LessonPrompt[]} */
function drawGroup({ count, pool, maxLeap }, rng, fifths, melodic) {
  const notes = melodic ? new Map(pool.map((prompt) => [prompt, melodyNote(prompt.staff, makeItem(prompt, fifths).notes[0], fifths)])) : null;
  const pick = (choices, previous, next, last = false) => {
    if (!notes) return choices[Math.floor(rng() * choices.length)];
    const history = previous.map((prompt) => notes.get(prompt));
    return weightedPick(rng, choices, (prompt) => {
      const note = notes.get(prompt);
      const following = next && notes.get(next);
      let score = weightedNoteScore(note, history);
      if (following) score += 0.5 * weightedNoteScore(following, [note]);
      if (last && note.inKey && note.degree === 0) score += 1.5;
      return score;
    });
  };
  if (maxLeap) {
    // Visit every pitch, then add variation between pairs without exceeding the taught leap.
    const path = [...pool];
    if (maxLeap === 2) [path[1], path[2]] = [path[2], path[1]];
    if (rng() < 0.5) path.reverse();
    const position = (item) => pool.indexOf(item);
    while (path.length < count) {
      const i = Math.floor(rng() * (path.length - 1));
      const between = pool.filter((item) => [path[i], path[i + 1]].every((neighbor) => Math.abs(position(item) - position(neighbor)) <= maxLeap));
      path.splice(i + 1, 0, pick(between, path.slice(Math.max(0, i - 3), i + 1), path[i + 1]));
    }
    return path;
  }
  const items = [];
  const available = [];
  while (items.length < count) {
    if (!available.length) available.push(...pool);
    const choice = pick(available, items, null, items.length === count - 1);
    const i = available.indexOf(choice);
    items.push(available.splice(i, 1)[0]);
  }
  return items;
}

/** @param {LessonDefinition} lesson @param {import("./settings.js").Settings["generation"]} [generation] */
export function createLessonRun(lesson, attempts = 0, rng = Math.random, generation = "random") {
  const variant = attempts % (lesson.fifths?.length ?? 1);
  const fifths = lesson.fifths?.[variant] ?? 0;
  const melodic = generation === "melodic" && lesson.groups.every(({ pool }) => pool.every(({ prompt }) => !prompt.includes("+")));
  const groups = lesson.groups.map((part) => drawGroup(part, rng, fifths, melodic));
  const prompts = lesson.alternate ? groups[0].flatMap((item, i) => [item, groups[1][i]]) : groups.flat();
  const items = prompts.map((item) => makeItem(item, fifths));
  const example = (lesson.examples?.[variant] ?? lesson.example).map((item) => makeItem(item, fifths));
  const midis = items.flatMap((item) => item.notes.map(midiOf));
  const low = Math.min(...midis);
  const high = Math.max(...midis);
  /** @type {Pick<import("./settings.js").Settings, "clef" | "keySignature" | "ledgerLines" | "chords" | "accidentals">} */
  const cfg = {
    clef: lesson.clef ?? "grand",
    keySignature: fifths,
    ledgerLines: lesson.ledgerLines ?? 0,
    chords: items.some((item) => item.notes.length > 1),
    accidentals: items.some((item) => item.notes.some((note) => note.alter !== keyAlter(fifths, note.step))) ? "chromatic" : "diatonic",
  };
  return { lesson, items, example, cfg, low, high, intro: Array.isArray(lesson.intro) ? lesson.intro[variant] : lesson.intro };
}

export function lessonStars(clean) {
  if (clean >= LESSON_LENGTH) return 3;
  if (clean >= 14) return 2;
  return clean >= 12 ? 1 : 0;
}

const PROGRESS_KEY = "monkeyscore.lessons";
/** @type {Record<string, LessonProgress>} */
let progress = {};
let memoryOnly = false;

export function loadLessonProgress() {
  if (memoryOnly) return progress;
  try {
    progress = JSON.parse(localStorage.getItem(PROGRESS_KEY)) ?? {};
  } catch {
    // Keep in-memory progress when storage is unavailable.
  }
  return progress;
}

/** @param {LessonDefinition} lesson @param {number} clean */
export function saveLessonProgress(lesson, clean) {
  const saved = loadLessonProgress();
  const previous = saved[lesson.id];
  const entry = { bestClean: Math.max(previous?.bestClean ?? 0, clean), attempts: (previous?.attempts ?? 0) + 1 };
  progress = { ...saved, [lesson.id]: entry };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    memoryOnly = true;
  }
  return entry;
}

export function continueLesson(progress) {
  return LESSONS.find((lesson) => lessonStars(progress[lesson.id]?.bestClean ?? 0) === 0) ?? LESSONS.at(-1);
}
