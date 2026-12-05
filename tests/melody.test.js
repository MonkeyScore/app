import { test } from "node:test";
import assert from "node:assert/strict";
import { createMelodicStream, singleNotePools } from "../js/melody.js";
import { chordToneWeight, createHarmonyPractice, harmonyTuning } from "../js/harmony-practice.js";
import { midiRange } from "../js/midi-range.js";
import { diatonicOf, generateItems, midiOf, resolveKey } from "../js/music.js";
import { DEFAULTS } from "../js/settings.js";
import { createTestRun } from "../js/test-run.js";

function seeded(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const grand = { clef: "grand", ledgerLines: 2, accidentals: "chromatic", maxLeap: 2, midiRange: [48, 72] };
const options = { ...grand, ...resolveKey("hmin:-3") };

test("Harmony favors the batch triad across octaves while leaving room for all seven degrees", () => {
  const opts = { clef: "bass", fifths: 0, ledgerLines: 3, maxLeap: 7, accidentals: "diatonic" };
  const cfg = { ...DEFAULTS, leftNotes: 1 };
  const items = createHarmonyPractice(opts, cfg, 1000, seeded(37)).take(1000);
  assert.ok(items.every((item) => item.chordName === "C"));
  const notes = items.map((item) => item.notes[0]);
  const inside = notes.filter((p) => [0, 2, 4].includes(p.step)).length;
  assert.ok(inside > 600 && inside < 800);
  assert.equal(new Set(notes.map((p) => p.step)).size, 7);
  assert.ok([3, 4].every((octave) => notes.some((p) => p.step === 0 && p.octave === octave)));
  const leaps = notes.slice(1).map((p, i) => Math.abs(diatonicOf(p) - diatonicOf(notes[i])));
  assert.ok(leaps.some((leap) => leap > 4) && leaps.every((leap) => leap <= 7));
});

test("Harmony mixes triads and colorful voicings in a single batch", () => {
  const opts = { clef: "treble", fifths: 0, ledgerLines: 2, maxLeap: 4, accidentals: "diatonic" };
  const cfg = { ...DEFAULTS, rightNotes: 3 };
  const items = createHarmonyPractice(opts, cfg, 1000, seeded(19)).take(1000);
  const shapes = items.filter(({ notes }) => notes.length === 3).map(({ notes }) => [...new Set(notes.map((p) => p.step))].sort().join(","));
  const triads = shapes.filter((shape) => shape === "0,2,4").length;
  assert.ok(triads > shapes.length * 0.08 && triads < shapes.length * 0.5);
  assert.ok(shapes.includes("0,2,6")); // C, E and B imply a major seventh.
  assert.ok(shapes.includes("0,3,4")); // C, F and G form a suspended chord.
});

test("one temporary Harmony weight steers both singles and voicings", (t) => {
  const original = harmonyTuning.weight;
  t.after(() => { harmonyTuning.weight = original; });
  const opts = { clef: "treble", fifths: 0, ledgerLines: 2, maxLeap: 4, accidentals: "diatonic" };
  function sample(size) {
    const cfg = { ...DEFAULTS, rightNotes: size };
    const notes = createHarmonyPractice(opts, cfg, 500, seeded(48)).take(500).flatMap((item) => item.notes);
    return notes.filter((p) => [0, 2, 4].includes(p.step)).length / notes.length;
  }
  harmonyTuning.weight = 1;
  const lowSingle = sample(1), lowChord = sample(3);
  harmonyTuning.weight = 10;
  assert.deepEqual([chordToneWeight(true), chordToneWeight(false)], [19, 10]);
  assert.ok(sample(1) > lowSingle + 0.25);
  assert.ok(sample(3) > lowChord + 0.25);
});

test("Harmony repetition favors the prior batch position for both single notes and full chords", (t) => {
  const original = harmonyTuning.repetition;
  t.after(() => { harmonyTuning.repetition = original; });
  const opts = { clef: "treble", fifths: 0, ledgerLines: 2, maxLeap: 4, accidentals: "chromatic" };
  function sample(size, repetition) {
    harmonyTuning.repetition = repetition;
    const stream = createHarmonyPractice(opts, { ...DEFAULTS, rightNotes: size }, 4, seeded(73));
    const sequence = [...stream.take(3), ...stream.take(1997)].map(({ notes }) => notes.map(midiOf).join(","));
    return sequence.filter((notes, i) => i >= 4 && notes === sequence[i - 4]).length;
  }
  for (const size of [1, 5]) {
    const off = sample(size, 1), high = sample(size, 10);
    assert.ok(high > 2 * off, `size ${size}: ${off} vs ${high}`);
    assert.ok(high < 1000);
  }
});

test("the hand-size slider mixes playable sizes around the selected average", () => {
  const opts = { clef: "bass", fifths: 0, ledgerLines: 3, maxLeap: 7, accidentals: "diatonic" };
  for (const average of [1, 1.75, 3, 4.25, 5]) {
    const stream = createHarmonyPractice(opts, { ...DEFAULTS, leftNotes: average }, 4, seeded(89));
    const sizes = stream.take(1000).map(({ notes }) => notes.length);
    if (average === 1 || average === 5) assert.ok(sizes.every((size) => size === average));
    else {
      assert.ok(new Set(sizes).size >= 4);
      assert.ok(Math.abs(sizes.reduce((a, b) => a + b) / sizes.length - average) < 0.13);
    }
  }
});

test("Harmony chromatic voicings respect each hand’s range, span and outer-voice leap across refills", () => {
  const cfg = { ...DEFAULTS, leftNotes: 5, rightNotes: 5, handBalance: 0 };
  const stream = () => createHarmonyPractice(options, cfg, 4, seeded(27));
  const split = stream();
  const items = [...split.take(29), ...split.take(171)];
  assert.deepEqual(items, stream().take(200));
  const pools = singleNotePools(options);
  const previous = {};
  let chromatic = 0;
  for (const { notes, bassCount } of items) {
    for (const [staff, pitches] of [["bass", notes.slice(0, bassCount)], ["treble", notes.slice(bassCount)]]) {
      if (!pitches.length) continue;
      assert.equal(pitches.length, 5);
      const midis = pitches.map(midiOf);
      assert.ok(midis.every((m, i) => (staff === "bass" ? m < 60 : m >= 60) && (!i || m > midis[i - 1])));
      assert.ok(midis.at(-1) - midis[0] <= 12);
      const outer = diatonicOf(staff === "bass" ? pitches[0] : pitches.at(-1));
      if (previous[staff] != null) assert.ok(Math.abs(outer - previous[staff]) <= options.maxLeap);
      previous[staff] = outer;
      for (const pitch of pitches) {
        const note = pools[staff].find((n) => n.d === diatonicOf(pitch) && n.pitch.alter === pitch.alter);
        assert.ok(note);
        if (!note.inKey) chromatic++;
      }
    }
  }
  assert.ok(chromatic > 0);
  const oneKey = createHarmonyPractice({ ...options, fifths: 0, minor: false, harmonic: false, midiRange: [61, 61] }, cfg, 4, seeded(3));
  assert.ok(oneKey.take(16).every(({ notes }) => notes.length === 1 && midiOf(notes[0]) === 61));
});

test("hand balance counts individual pitches across refills and honors single-hand endpoints", () => {
  for (const handBalance of [-100, -80, 0, 50, 100]) {
    const cfg = { ...DEFAULTS, leftNotes: 3, rightNotes: 1, handBalance };
    const stream = createHarmonyPractice(options, cfg, 4, seeded(47));
    const items = [...stream.take(109), ...stream.take(291)];
    let bass = 0, total = 0;
    const sizes = new Set();
    for (const { notes, bassCount } of items) {
      bass += bassCount;
      total += notes.length;
      if (bassCount) sizes.add(bassCount);
      assert.ok(notes.length - bassCount <= 1);
      assert.ok(Math.abs(bass - total * (100 - handBalance) / 200) <= 6);
    }
    if (handBalance === 100) assert.equal(bass, 0);
    else assert.deepEqual([...sizes].sort(), [1, 2, 3, 4, 5]);
    if (handBalance === -100) assert.equal(bass, total);
    if (handBalance === 0) assert.ok(items.some((item) => item.bassCount && item.notes.length > item.bassCount));
  }
});

function assertPlayable(items, options) {
  const pools = singleNotePools(options);
  const previous = {};
  for (const { staff, notes } of items) {
    assert.equal(notes.length, 1);
    const [pitch] = notes;
    const position = diatonicOf(pitch);
    assert.ok(pools[staff]?.some(({ d, midi, pitch: allowed }) => d === position && midi === midiOf(pitch) && allowed.alter === pitch.alter));
    if (previous[staff] != null) assert.ok(Math.abs(position - previous[staff]) <= options.maxLeap);
    previous[staff] = position;
  }
}

test("melodic practice emits the exact requested length and preserves its phrases across refill sizes", () => {
  for (const length of [1, 8, 15, 16, 23, 32, 64, 999]) {
    const stream = createMelodicStream(options, { length, rng: seeded(31) });
    const items = [...stream.take(1), ...stream.take(11), ...stream.take(length)];
    assert.equal(items.length, length);
    assert.deepEqual(items, createMelodicStream(options, { length, rng: seeded(31) }).take(length));
    assert.deepEqual(stream.take(10), []);
    assertPlayable(items, options);
  }
});

test("Time and Attack feed the same melodic stream into each engine refill", () => {
  for (const mode of ["time", "attack"]) {
    const run = createTestRun({
      ...DEFAULTS, mode, generation: "melodic", clef: "grand", keySignature: "min:0",
      maxLeap: 1, accidentals: "chromatic", fitRange: false,
    });
    for (let i = 0; i < 180; i++) {
      const result = run.engine.noteOn(midiOf(run.engine.current.notes[0]), "screen", 1000 + i * 200, () => false);
      assert.equal(result.resolved, true);
    }
    assert.equal(run.engine.items.length, 300);
    assertPlayable(run.engine.items, run.genOpts);
  }
});

test("melodic practice uses the playable staff and never falls outside disjoint MIDI bounds", () => {
  const narrow = { ...options, clef: "grand", midiRange: [42, 42], fifths: 0, minor: false, harmonic: false };
  const items = createMelodicStream(narrow, { rng: seeded(5) }).take(64);
  assert.ok(items.every(({ staff, notes: [pitch] }) => staff === "bass" && midiOf(pitch) === 42));
  midiRange.observe(100);
  midiRange.observe(124);
  try {
    const run = createTestRun({ ...DEFAULTS, generation: "melodic", mode: "attack" });
    assert.equal(run.engine.items.length, 0);
    assert.equal(run.engine.noteOn(100, "midi", 1000, () => false), null);
    assert.equal(run.engine.state, "idle");
  } finally {
    midiRange.reset();
  }
});

test("coverage weighting reaches at least as many written positions as Random on a wide chromatic staff", () => {
  const wide = { ...options, maxLeap: 7, ledgerLines: 4, midiRange: null, chords: false };
  const countPositions = (items) => new Set(items.map(({ staff, notes }) => `${staff}:${diatonicOf(notes[0])}`)).size;
  let melodic = 0;
  let random = 0;
  for (let seed = 0; seed < 32; seed++) {
    melodic += countPositions(createMelodicStream(wide, { length: 64, rng: seeded(seed) }).take(64));
    random += countPositions(generateItems(64, wide, seeded(seed)));
  }
  assert.ok(melodic >= random);
});

test("melodic chords respect style, size, spelling, range, and bass limits across refills", () => {
  const triads = new Set(["2,2", "2,3", "3,2"]);
  const sevenths = new Set(["2,2,2", "2,2,1", "2,1,2", "1,2,2"]);
  const styled = { ...options, chords: true, maxChordNotes: 5, chordPower: 0, ledgerLines: 4, midiRange: [36, 85] };
  const legal = singleNotePools(styled);
  for (const chordStyle of ["random", "triads", "sevenths", "both"]) {
    const opts = { ...styled, chordStyle };
    const stream = createMelodicStream(opts, { rng: seeded(19) });
    const items = [...stream.take(100), ...stream.take(200)];
    assert.deepEqual(items, createMelodicStream(opts, { rng: seeded(19) }).take(300));
    const previous = {};
    let hasFullChord = false;
    for (const { staff, notes } of items) {
      const max = chordStyle === "triads" ? 3 : chordStyle === "random" ? 5 : 4;
      assert.ok(notes.length >= 1 && notes.length <= max);
      hasFullChord ||= notes.length === max;
      const midis = notes.map(midiOf);
      const ds = notes.map(diatonicOf);
      assert.ok(ds.at(-1) - ds[0] <= 7);
      assert.ok(midis.every((m, i) => !i || m > midis[i - 1]));
      if (previous[staff] != null) assert.ok(Math.abs(ds[0] - previous[staff]) <= opts.maxLeap);
      previous[staff] = ds[0];
      for (const pitch of notes) {
        assert.ok(legal[staff].some((n) => n.d === diatonicOf(pitch) && n.pitch.alter === pitch.alter
          && (chordStyle === "random" || notes.length === 1 || n.inKey)));
      }
      const intervals = ds.slice(1).map((d, i) => d - ds[i]).join(",");
      if (chordStyle === "triads" && notes.length === 3) assert.ok(triads.has(intervals));
      if (chordStyle !== "random" && notes.length === 4) assert.ok(sevenths.has(intervals));
    }
    assert.ok(hasFullChord);
  }
});

test("chord density changes the mix and a one-key range reduces chords to single notes", () => {
  const opts = { ...options, chords: true, chordStyle: "both", maxChordNotes: 2 };
  const dense = createMelodicStream({ ...opts, chordPower: 0.33 }, { rng: seeded(40) }).take(400);
  const sparse = createMelodicStream({ ...opts, chordPower: 3 }, { rng: seeded(40) }).take(400);
  assert.ok(dense.filter(({ notes }) => notes.length === 2).length > sparse.filter(({ notes }) => notes.length === 2).length);
  const oneKey = createMelodicStream({ ...opts, midiRange: [60, 60], chordPower: 0 }, { rng: seeded(51) }).take(40);
  assert.ok(oneKey.every(({ notes }) => notes.length === 1 && midiOf(notes[0]) === 60));
});

test("the app generates playable melodic chords and refills during Time", () => {
  const run = createTestRun({ ...DEFAULTS, mode: "time", chords: true, generation: "melodic",
    chordStyle: "triads", maxChordNotes: 3, chordPower: 0.33, maxLeap: 1, fitRange: false });
  assert.ok(run.engine.items.some(({ notes }) => notes.length === 3));
  for (let index = 0; index < 110; index++) {
    const { notes } = run.engine.current;
    for (const pitch of notes) run.engine.noteOn(midiOf(pitch), "screen", 1000 + index * 200, () => false);
    assert.equal(run.engine.index, index + 1);
  }
  assert.equal(run.engine.items.length, 200);
  assert.ok(run.engine.items[99].notes[0]);
  assert.ok(Math.abs(diatonicOf(run.engine.items[99].notes[0]) - diatonicOf(run.engine.items[100].notes[0])) <= 1);
});
