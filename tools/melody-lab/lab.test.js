import assert from "node:assert/strict";
import { test } from "node:test";
import { diatonicOf, generateItems, midiOf } from "../../js/music.js";
import {
  ENDING_CONDITIONS, compareCoverage, makeBlindRound, makeEndingRound, makeHandRound,
  rateTrial, summarizeEndingRatings, summarizeHandRatings, summarizeRatings,
} from "./experiment.js";
import { createMelodicStream, generateTake, legalNotes, resolveOptions, seeded } from "./generation.js";

const config = {
  length: 16,
  tempo: 128,
  generation: { clef: "treble", keySignature: 0, accidentals: "diatonic", ledgerLines: 1, maxLeap: 4, midiRange: null },
  preferences: { candidates: 4 },
};

test("two-hand trials match melodies, sustain legal triads and balance presentation order", () => {
  for (const keySignature of [0, "min:-3", "hmin:7"]) {
    for (const batchSize of [3, 4, 8, 16]) {
      const settings = { ...config, length: 35, generation: { ...config.generation, keySignature, maxLeap: "any",
        clef: "bass", accidentals: "chromatic", midiRange: [40, 78] }, preferences: { batchSize } };
      const round = makeHandRound(settings, 731, "fixed");
      assert.deepEqual(round, makeHandRound(settings, 731, "fixed"));
      assert.equal(round.trials.length, 8);
      assert.equal(round.trials.slice(0, 4).filter((trial) => trial.condition === "solo").length, 2);
      const pool = legalNotes(round.options);
      for (const [i, trial] of round.trials.slice(0, 4).entries()) {
        const partner = round.trials[i + 4];
        assert.equal(partner.group, trial.group);
        assert.equal(partner.seed, trial.seed);
        const solo = trial.condition === "solo" ? trial : partner;
        const both = trial.condition === "accompanied" ? trial : partner;
        assert.deepEqual(solo.items, both.items.map(({ bassMidi, ...melody }) => melody));
        assert.ok(solo.items.every((note) => !note.bassMidi));
        let held;
        for (const [j, note] of both.items.entries()) {
          const midi = midiOf(note.notes[0]);
          assert.ok(midi >= 60 && midi <= 78 && note.staff === "treble");
          if (j) assert.ok(Math.abs(diatonicOf(note.notes[0]) - diatonicOf(both.items[j - 1].notes[0])) <= 4);
          assert.equal(Boolean(note.bassMidi), j % batchSize % 4 === 0);
          if (note.bassMidi) {
            if (!note.batchStart) assert.deepEqual(note.bassMidi, held);
            held = note.bassMidi;
            assert.equal(new Set(held.map((n) => n % 12)).size, 3);
            assert.ok(held.every((n) => n < 60 && pool.bass.some((pitch) => pitch.midi === n)));
          }
          assert.ok(held.some((n) => n % 12 === midi % 12));
        }
      }
    }
  }
  assert.throws(() => makeHandRound({ ...config, length: 4 }, 1), /chord change/);
  assert.throws(() => makeHandRound({ ...config, generation: { ...config.generation, midiRange: [60, 70] } }, 1), /Widen/);
});

test("two-hand results resume, compare within pairs and stay separate from other experiments", () => {
  const r = makeHandRound(config, 408);
  for (const trial of r.trials.slice(0, 7)) {
    rateTrial(r, trial.condition === "solo" ? 0 : [2, 1, 0, -1][trial.group]);
  }
  assert.deepEqual(summarizeHandRatings([r]).byBatchSize, {});
  const restored = JSON.parse(JSON.stringify(r));
  const last = restored.trials.at(-1);
  rateTrial(restored, last.condition === "solo" ? 0 : [2, 1, 0, -1][last.group]);
  const generator = makeBlindRound(config, 5, 1);
  const data = summarizeHandRatings([restored, generator]);
  assert.deepEqual(data.byBatchSize[4], { pairs: 4, accompaniedHigher: 2, tied: 1, soloHigher: 1, meanDifference: 0.5 });
  assert.equal(data.conditions.solo.count, 4);
  assert.deepEqual(summarizeRatings([restored, generator]), summarizeRatings([generator]));
  assert.equal(summarizeEndingRatings([restored])["15-tonic"].count, 0);
});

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
      for (const algorithm of ["weighted", "phrase", "batches"]) {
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

test("chord changes follow the batch size and every pitch belongs to the named triad", () => {
  const scales = [
    [0, { C: [0,4,7], Dm: [2,5,9], Em: [4,7,11], F: [5,9,0], G: [7,11,2], Am: [9,0,4], Bdim: [11,2,5] }],
    ["hmin:0", { Am: [9,0,4], Bdim: [11,2,5], Caug: [0,4,8], Dm: [2,5,9], E: [4,8,11], F: [5,9,0], "G♯dim": [8,11,2] }],
  ];
  for (const [signature, triads] of scales) {
    const options = resolveOptions({ ...config.generation, keySignature: signature, accidentals: "chromatic" }, 8);
    for (const batchSize of [1, 3, 4, 16]) {
      const items = generateTake("batches", 299, options, 12345, { batchSize });
      assert.equal(items.length, 299);
      items.forEach(({ chordName, batchStart, notes }, i) => {
        assert.equal(batchStart, i % batchSize === 0);
        if (i) assert.equal(items[i - 1].chordName !== chordName, batchStart);
        assert.ok(triads[chordName].includes(midiOf(notes[0]) % 12));
      });
    }
  }
});

test("a chromatic-only range keeps the other coverage results available", async () => {
  const generation = { ...config.generation, accidentals: "chromatic", midiRange: [61, 61] };
  const report = await compareCoverage({ ...config, generation }, 12, 1);
  assert.deepEqual(Object.keys(report.algorithms).sort(), ["phrase", "random", "weighted"]);
  assert.throws(() => generateTake("batches", 4, report.options, 1), /in-key note/);
});

test("blind rounds are matched, reproducible, and summarized only once all clips are scored", () => {
  const startedAt = "2026-01-01T00:00:00Z";
  const round = makeBlindRound(config, 35, 4, startedAt);
  assert.deepEqual(round, makeBlindRound(config, 35, 4, startedAt));
  for (let group = 0; group < 4; group++) {
    const set = round.trials.filter((trial) => trial.group === group);
    assert.deepEqual(set.map((trial) => trial.algorithm).sort(), ["batches", "random"]);
    assert.equal(new Set(set.map((trial) => trial.seed)).size, 1);
  }
  assert.equal(rateTrial(round, 3), false);
  assert.equal(rateTrial(round, -2, startedAt), true);
  assert.equal(summarizeRatings([round]).random.count, 0);
  for (let i = 1; i < round.trials.length; i++) assert.equal(rateTrial(round, i % 5 - 2, startedAt), true);
  assert.equal(rateTrial(round, 0), false);
  const saved = JSON.parse(JSON.stringify(round));
  const ratings = summarizeRatings([saved]);
  for (const stats of [ratings.batches, ratings.random]) {
    assert.equal(stats.count, 4);
    assert.equal(Object.values(stats.distribution).reduce((a, b) => a + b, 0), 4);
  }
});

test("phrase trials vary only the connecting note and final destination within a matched set", () => {
  const startedAt = "2026-01-01T00:00:00Z";
  for (const seed of [0, 1, 19, 973, 0xffffffff]) {
    const round = makeEndingRound(seed, startedAt);
    assert.deepEqual(round, makeEndingRound(seed, startedAt));
    assert.equal(round.trials.length, 16);
    const legal = new Set(legalNotes(round.options).treble.map(({ midi }) => midi));
    for (const [index, trial] of round.trials.entries()) {
      if (index) assert.notEqual(trial.group, round.trials[index - 1].group);
      for (const [i, { staff, notes: [pitch] }] of trial.items.entries()) {
        assert.equal(staff, "treble");
        assert.ok(legal.has(midiOf(pitch)));
        if (i) assert.ok(Math.abs(diatonicOf(pitch) - diatonicOf(trial.items[i - 1].notes[0])) <= round.options.maxLeap);
      }
    }
    for (let group = 0; group < 4; group++) {
      const set = round.trials.filter((trial) => trial.group === group);
      assert.deepEqual(new Set(set.map(({ condition }) => condition)), new Set(Object.keys(ENDING_CONDITIONS)));
      assert.equal(new Set(set.map((trial) => trial.seed)).size, 1);
      const endingIntervals = new Map();
      for (const trial of set) {
        assert.equal(trial.items.length, trial.length);
        assert.deepEqual(trial.items.slice(0, 13), set[0].items.slice(0, 13));
        assert.deepEqual(trial.items.at(-2), set[0].items.at(-2));
        const final = midiOf(trial.items.at(-1).notes[0]);
        assert.equal(final % 12 === 0, trial.ending === "tonic");
        const interval = final - midiOf(trial.items.at(-2).notes[0]);
        if (endingIntervals.has(trial.ending)) assert.equal(interval, endingIntervals.get(trial.ending));
        endingIntervals.set(trial.ending, interval);
      }
      assert.equal(endingIntervals.get("tonic"), -endingIntervals.get("other"));
    }
    for (let start = 0; start < 16; start += 4) {
      const pass = round.trials.slice(start, start + 4);
      assert.equal(new Set(pass.map(({ condition }) => condition)).size, 4);
      assert.equal(new Set(pass.map(({ group }) => group)).size, 4);
    }
  }
});

test("phrase readiness, summary and saved ratings are independent of generator comparison rounds", () => {
  const ending = makeEndingRound(6);
  const generator = makeBlindRound(config, 35, 1);
  rateTrial(ending, 2);
  assert.equal(summarizeEndingRatings([generator, ending])["15-tonic"].count, 0);
  for (const trial of ending.trials.filter((trial) => trial.rating == null)) {
    rateTrial(ending, trial.ending === "tonic" ? 2 : -1);
  }
  for (let i = 0; i < 3; i++) rateTrial(generator, 1);
  const saved = JSON.parse(JSON.stringify([ending, generator]));
  for (const [id, stats] of Object.entries(summarizeEndingRatings(saved))) {
    assert.equal(stats.count, 4);
    if (id.endsWith("-tonic")) assert.ok(stats.mean > 0);
  }
  assert.deepEqual(summarizeRatings(saved), summarizeRatings([generator]));
});
