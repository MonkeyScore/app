import assert from "node:assert/strict";
import { test } from "node:test";
import { diatonicOf, generateItems, midiOf } from "../../js/music.js";
import { compareCoverage, makeBlindRound, rateTrial, summarizeRatings } from "./experiment.js";
import { ALGORITHMS, createMelodicStream, generateTake, legalNotes, resolveOptions, seeded } from "./generation.js";

const config = {
  length: 16,
  tempo: 128,
  generation: { clef: "treble", keySignature: 0, accidentals: "diatonic", ledgerLines: 1, maxLeap: 4, midiRange: null },
  preferences: { candidates: 4 },
};

test("the random control returns the app's original output", () => {
  const options = resolveOptions(config.generation, 2026);
  assert.deepEqual(generateTake("random", 16, options, 100), generateItems(16, options, seeded(100)));
});

test("melodic streams carry state across refills and respect written and sounding constraints", () => {
  for (const signature of [7, "min:-6", "hmin:7"]) {
    for (const accidentals of ["diatonic", "chromatic"]) {
      const options = resolveOptions({
        ...config.generation, keySignature: signature, accidentals, clef: "grand", ledgerLines: 2,
        maxLeap: 2, midiRange: [48, 74],
      }, 19);
      const legal = Object.fromEntries(Object.entries(legalNotes(options)).map(([staff, notes]) =>
        [staff, new Set(notes.map(({ pitch }) => JSON.stringify(pitch)))]));
      for (const algorithm of ["weighted", "phrase"]) {
        const stream = createMelodicStream(algorithm, options, seeded(97));
        const items = [...stream.take(1), ...stream.take(99), ...stream.take(17), ...stream.take(183)];
        assert.deepEqual(items, createMelodicStream(algorithm, options, seeded(97)).take(300));
        const last = {};
        for (const { staff, notes } of items) {
          assert.equal(notes.length, 1);
          const [pitch] = notes;
          assert.ok(legal[staff].has(JSON.stringify(pitch)));
          assert.ok(midiOf(pitch) >= 48 && midiOf(pitch) <= 74);
          const d = diatonicOf(pitch);
          if (last[staff] != null) assert.ok(Math.abs(d - last[staff]) <= 2);
          last[staff] = d;
        }
      }
    }
  }
});

test("a narrow range can use a chromatic-only pitch, skip an unplayable staff, and end on schedule", () => {
  const options = resolveOptions({
    ...config.generation, clef: "grand", ledgerLines: 0, midiRange: [42, 42], accidentals: "chromatic",
  }, 1);
  const stream = createMelodicStream("phrase", options, seeded(8), { length: 11 });
  const items = [...stream.take(1), ...stream.take(20)];
  assert.equal(items.length, 11);
  assert.ok(items.every(({ staff, notes }) => staff === "bass" && midiOf(notes[0]) === 42));
  assert.deepEqual(stream.take(4), []);
  assert.throws(() => createMelodicStream("phrase", { ...options, clef: "treble" }, seeded(8)), /No playable notes/);
});

test("harmonic minor includes the raised leading tone and identifies the minor tonic", () => {
  const options = resolveOptions({ ...config.generation, keySignature: "hmin:-3" }, 1);
  const notes = legalNotes(options).treble;
  assert.ok(notes.filter((note) => note.degree === 0).every(({ pitch }) => pitch.step === 0 && pitch.alter === 0));
  const leading = notes.filter((note) => note.degree === 6);
  assert.ok(leading.length && leading.every(({ pitch }) => pitch.step === 6 && pitch.alter === 0));
});

test("coverage uses matched seeds and counts the random MIDI fallback separately", async () => {
  const report = await compareCoverage({
    ...config, generation: { ...config.generation, clef: "grand", ledgerLines: 0, midiRange: [36, 48] },
  }, 245, 8);
  const { random, weighted, phrase } = report.algorithms;
  assert.deepEqual(random.trials.map((trial) => trial.seed), phrase.trials.map((trial) => trial.seed));
  assert.ok(random.outOfRange > 0);
  assert.equal(weighted.outOfRange, 0);
  assert.equal(phrase.outOfRange, 0);
  for (const stats of Object.values(report.algorithms)) {
    assert.deepEqual(stats.checkpoints.map(({ notes }) => notes), [16, 64, 256]);
    assert.ok(stats.checkpoints.every((sample) => sample.pitches <= report.pitches.length));
    assert.equal(Object.values(stats.pitchCounts).reduce((a, b) => a + b, 0) + stats.outOfRange, 8 * 256);
  }
});

test("blind rounds are matched, reproducible, and summarized only once all clips are scored", () => {
  const startedAt = "2026-01-01T00:00:00Z";
  const round = makeBlindRound(config, 35, 4, startedAt);
  assert.deepEqual(round, makeBlindRound(config, 35, 4, startedAt));
  for (let group = 0; group < 4; group++) {
    const set = round.trials.filter((trial) => trial.group === group);
    assert.deepEqual(set.map((trial) => trial.algorithm).sort(), Object.keys(ALGORITHMS).sort());
    assert.equal(new Set(set.map((trial) => trial.seed)).size, 1);
  }
  assert.equal(rateTrial(round, 3), false);
  assert.equal(rateTrial(round, -2, startedAt), true);
  assert.equal(summarizeRatings([round]).random.count, 0);
  for (let i = 1; i < 12; i++) assert.equal(rateTrial(round, i % 5 - 2, startedAt), true);
  assert.equal(rateTrial(round, 0), false);
  const saved = JSON.parse(JSON.stringify(round));
  for (const stats of Object.values(summarizeRatings([saved]))) {
    assert.equal(stats.count, 4);
    assert.equal(Object.values(stats.distribution).reduce((a, b) => a + b, 0), 4);
  }
});
