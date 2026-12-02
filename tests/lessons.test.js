import test from "node:test";
import assert from "node:assert/strict";
import { LESSON_LENGTH, LESSONS, continueLesson, createLessonRun, lessonAfter, lessonStars, loadLessonProgress, saveLessonProgress } from "../js/lessons.js";
import { diatonicOf, keyAlter, midiOf, staffRange } from "../js/music.js";

const lesson = (id) => LESSONS.find((entry) => entry.id === id);

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

test("all lessons generate a full exercise within their displayed staff and ledger ranges", () => {
  assert.equal(LESSONS.length, 20);
  assert.equal(new Set(LESSONS.map(({ id }) => id)).size, LESSONS.length);
  for (const entry of LESSONS) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const { items, example, cfg } = createLessonRun(entry, attempt, random(attempt));
      assert.equal(items.length, LESSON_LENGTH, entry.id);
      for (const { staff, notes } of [...items, ...example]) {
        assert.ok(cfg.clef === "grand" || cfg.clef === staff, entry.id);
        const [lo, hi] = staffRange(staff, cfg.ledgerLines);
        assert.ok(notes.every((note) => diatonicOf(note) >= lo && diatonicOf(note) <= hi), entry.id);
        assert.ok(cfg.chords || notes.length === 1, entry.id);
      }
    }
  }
});

test("the first lesson in each clef covers its three notes in steps and repeats", () => {
  for (const [id, range] of [["first-treble", [64, 65, 67]], ["first-bass", [50, 52, 53]]]) {
    const { items, cfg } = createLessonRun(lesson(id), 0, random(1));
    const found = items.map(({ notes }) => midiOf(notes[0]));
    assert.deepEqual([...new Set(found)].sort(), range);
    assert.ok(found.every((midi, i) => i === 0 || Math.abs(range.indexOf(midi) - range.indexOf(found[i - 1])) <= 1));
    assert.equal(cfg.keySignature, 0);
    assert.equal(cfg.ledgerLines, 0);
    assert.equal(cfg.chords, false);
  }
});

test("clef switches and middle C work from both staves", () => {
  const blocked = createLessonRun(lesson("meet-grand-staff"), 0, random(2));
  const alternating = createLessonRun(lesson("switch-clefs"), 0, random(3));
  assert.ok(blocked.items.every(({ staff }, i) => staff === (Math.floor(i / 4) % 2 ? "bass" : "treble")));
  assert.ok(alternating.items.every(({ staff }, i) => staff === (i % 2 ? "bass" : "treble")));
  const { items } = createLessonRun(lesson("middle-c"), 0, random(4));
  assert.deepEqual(new Set(items.filter(({ notes }) => midiOf(notes[0]) === 60).map(({ staff }) => staff)), new Set(["treble", "bass"]));
});

test("key signature and capstone runs always include what they teach", () => {
  const two = lesson("two-accidentals");
  assert.deepEqual([0, 1, 2].map((attempt) => createLessonRun(two, attempt).cfg.keySignature), [2, -2, 2]);
  for (const id of ["one-sharp", "one-flat", "two-accidentals"]) {
    for (const attempt of [0, 1]) {
      const { items } = createLessonRun(lesson(id), attempt, random(5));
      for (const staff of ["treble", "bass"]) assert.ok(items.some((item) => item.staff === staff && item.notes[0].alter), id);
    }
  }
  const { items, cfg } = createLessonRun(LESSONS.at(-1), 0, random(6));
  assert.equal(cfg.keySignature, 1);
  assert.equal(cfg.ledgerLines, 2);
  assert.deepEqual(new Set(items.map(({ staff }) => staff)), new Set(["treble", "bass"]));
  assert.deepEqual(new Set(items.map(({ notes }) => notes.length)), new Set([1, 2, 3]));
  const accidentals = items.flatMap(({ notes }) => notes.filter(({ step, alter }) => alter !== keyAlter(cfg.keySignature, step)).map(({ alter }) => alter));
  assert.deepEqual(new Set(accidentals), new Set([-1, 0, 1]));
});

test("melodic lesson drills keep their reading targets and chord lessons draw their original prompts", () => {
  for (let seed = 0; seed < 12; seed++) {
    const range = createLessonRun(lesson("second-ledger-line"), 0, random(seed), "melodic");
    assert.ok(range.items.some(({ staff, notes }) => staff === "bass" && midiOf(notes[0]) === 36));
    assert.ok(range.items.some(({ staff, notes }) => staff === "treble" && midiOf(notes[0]) === 84));
    const written = createLessonRun(lesson("written-accidentals"), 0, random(seed), "melodic");
    const accidentals = written.items.flatMap(({ notes }) => notes.filter(({ step, alter }) => alter !== keyAlter(1, step)).map(({ alter }) => alter));
    assert.deepEqual(new Set(accidentals), new Set([-1, 0, 1]));
    const capstone = lesson("grand-staff-challenge");
    assert.deepEqual(createLessonRun(capstone, 0, random(seed), "melodic").items, createLessonRun(capstone, 0, random(seed)).items);
  }
});

test("stars use clean prompts and progress keeps the best score after a retry", () => {
  const storage = new Map();
  globalThis.localStorage = { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const first = LESSONS[0];
  const second = lessonAfter(first);
  assert.deepEqual([0, 11, 12, 13, 14, 15, 16].map(lessonStars), [0, 0, 1, 1, 2, 2, 3]);
  assert.equal(continueLesson(loadLessonProgress()), first);
  assert.deepEqual(saveLessonProgress(first, 0), { bestClean: 0, attempts: 1 });
  assert.equal(continueLesson(loadLessonProgress()), first);
  assert.deepEqual(saveLessonProgress(first, 16), { bestClean: 16, attempts: 2 });
  assert.deepEqual(saveLessonProgress(first, 12), { bestClean: 16, attempts: 3 });
  assert.equal(continueLesson(loadLessonProgress()), second);
});
