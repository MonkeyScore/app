import { test } from "node:test";
import assert from "node:assert/strict";
import { createMelodicStream, singleNotePools } from "../js/melody.js";
import { midiRange } from "../js/midi-range.js";
import { diatonicOf, generateItems, midiOf, resolveKey } from "../js/music.js";
import { DEFAULTS } from "../js/settings.js";
import { createTestRun } from "../js/test-run.js";

function seeded(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const grand = { clef: "grand", ledgerLines: 2, accidentals: "chromatic", maxLeap: 2, midiRange: [48, 72] };
const options = { ...grand, ...resolveKey("hmin:-3") };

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
