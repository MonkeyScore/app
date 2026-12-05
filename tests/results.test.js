import { test } from "node:test";
import assert from "node:assert/strict";
import { TestEngine } from "../js/engine.js";
import { computeResults } from "../js/results.js";

const C = { step: 0, octave: 4, alter: 0 };
const E = { step: 2, octave: 4, alter: 0 };
function engine(count, notes = [C]) {
  return new TestEngine({ items: Array.from({ length: count }, () => ({ notes })),
    mode: "notes", chordWindow: 100, ignoreOctave: "off" });
}
const play = (run, midi, time) => run.noteOn(midi, "screen", time, () => false);

test("evenly spaced notes produce constant recent NPM from the first measurable interval", () => {
  const run = engine(32);
  for (let i = 0; i < 32; i++) play(run, 60, 1000 + i * 3750);
  const result = computeResults(run);
  assert.equal(result.npm, 16);
  assert.equal(result.durationMs, 116250);
  assert.equal(result.series.length, 31);
  assert.ok(result.series.every((point, i) => point.second === (i + 1) * 3.75 && point.npm === 16));
});

test("recent NPM follows a change of tempo while the headline averages the whole run", () => {
  const run = engine(9);
  for (const t of [0, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000]) play(run, 60, t);
  const result = computeResults(run);
  assert.equal(result.npm, 40);
  assert.equal(result.series[3].npm, 60);
  assert.equal(result.series[4].npm, 48);
  assert.equal(result.series.at(-1).npm, 30);
});

test("an opening mistake and a partial last second each keep their exact error times", () => {
  const run = engine(2);
  for (const [midi, time] of [[61, 1000], [60, 2000], [63, 2700], [64, 2700], [60, 3250]]) play(run, midi, time);
  const result = computeResults(run);
  assert.equal(result.npm, 53);
  assert.equal(result.acc, 40);
  assert.deepEqual(result.series, [
    { second: 0, npm: null, errors: 1 }, { second: 1, npm: 60, errors: 0 },
    { second: 1.7, npm: null, errors: 2 }, { second: 2.25, npm: 120000 / 2250, errors: 0 },
  ]);
});

test("a chord struck at the start supplies the pace baseline even when MIDI keys arrive separately", () => {
  const run = engine(16, [C, E]);
  const hit = (midi, t) => run.noteOn(midi, "midi", 500 + t, () => false);
  const interval = (13246 - 1.5) / 15;
  for (let i = 0; i < 16; i++) {
    hit(60, i * interval);
    hit(64, i * interval + 1.5);
  }
  const result = computeResults(run);
  assert.equal(result.durationMs, 13246);
  assert.equal(result.npm, 68);
  assert.equal(result.series.length, 15);
  assert.ok(result.series.every((p) => Math.abs(p.npm - 60000 / interval) < 0.000001));
  assert.ok(Math.abs(result.series[0].second - (interval + 1.5) / 1000) < 0.000001);
});

test("a one-chord opening gesture records its duration and mistakes without inventing a pace", () => {
  const run = engine(1, [C, E]);
  play(run, 61, 1000);
  play(run, 60, 1001);
  play(run, 64, 1100); // exactly at the configured chord-window boundary
  const result = computeResults(run);
  assert.equal(result.durationMs, 100);
  assert.equal(result.npm, 0);
  assert.equal(result.acc, 67);
  assert.deepEqual(result.series, [{ second: 0, npm: null, errors: 1 }]);
});

test("completing the opening chord beyond the chord window counts one timed target", () => {
  const run = engine(1, [C, E]);
  play(run, 60, 1000);
  play(run, 64, 2500);
  const result = computeResults(run);
  assert.equal(result.npm, 40);
  assert.deepEqual(result.series, [{ second: 1.5, npm: 40, errors: 0 }]);
});

test("a run without a timed completion has no invented pace or duration", () => {
  const instant = engine(1);
  play(instant, 60, 3000);
  assert.deepEqual(computeResults(instant).series, []);
  assert.equal(computeResults(instant).durationMs, 0);
  assert.equal(computeResults(instant).npm, 0);
  const run = engine(2);
  play(run, 63, 1000);
  run.finish(3250);
  assert.equal(computeResults(run).durationMs, 2250);
  assert.deepEqual(computeResults(run).series, [{ second: 0, npm: null, errors: 1 }]);
});

test("replays, missed targets and paused time do not inflate pace", () => {
  const run = engine(5);
  play(run, 60, 0);
  play(run, 60, 1000);
  run.rewind(1);
  play(run, 60, 2000);
  run.miss(2500);
  play(run, 60, 3000);
  run.pause(3000);
  run.resume(8000);
  play(run, 60, 9000);
  run.pause(9500);
  run.finish(12000);
  const result = computeResults(run);
  assert.equal(result.durationMs, 4500);
  assert.equal(result.npm, 27);
  assert.deepEqual(result.series, [{ second: 1, npm: 60, errors: 0 }, { second: 4, npm: 30, errors: 0 }]);
});
