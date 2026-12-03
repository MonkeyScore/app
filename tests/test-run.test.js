import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { configKey, loadPbs, loadResults, loadStats, notationKey, saveResult } from "../js/history.js";
import { midiOf } from "../js/music.js";
import { DEFAULTS } from "../js/settings.js";
import { applyGroupVisibility, groupRange, startsGroup, wholeGroups } from "../js/test-groups.js";
import { createTestRun } from "../js/test-run.js";

const cfg = { ...DEFAULTS, notesCount: 2, fitRange: false };
const play = (run, time) => run.engine.noteOn(midiOf(run.engine.current.notes[0]), "screen", time, () => false);

test("harmony practice scores both staves as one pitch target and keeps silent hands empty", () => {
  const run = createTestRun({ ...cfg, generation: "harmony", clef: "grand", notesCount: 16,
    leftHand: "chords", rightHand: "single", leftSpacing: "pattern", rightSpacing: "pattern" });
  const items = run.engine.items;
  assert.equal(items.length, 16);
  let time = 100;
  for (const [i, item] of items.entries()) {
    assert.equal(item.batchStart, i % 4 === 0);
    if (i) assert.equal(item.chordName !== items[i - 1].chordName, item.batchStart);
    assert.equal(item.bassCount, [3, 0, 0, 3][i % 4]);
    assert.equal(item.notes.length - item.bassCount, i % 4 === 3 ? 0 : 1);
    for (const [j, pitch] of item.notes.entries()) {
      const result = run.engine.noteOn(midiOf(pitch), "midi", time++, () => false);
      assert.equal(result.resolved, j === item.notes.length - 1);
    }
  }
  assert.equal(run.engine.state, "done");
});

beforeEach(() => {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
});

test("a completed run is stored once even if restarted before results are shown", async () => {
  const run = createTestRun(cfg);
  play(run, 1000);
  play(run, 2000);
  const summary = run.complete();
  assert.equal(summary.results.npm, 60);
  assert.equal(loadResults().length, 1);
  assert.equal(loadPbs()["practice|notes|2"].npm, 60);
  run.timers.timeout("results", () => assert.fail("old run should stay closed"), 0);
  run.earSequence.timeout(0, () => assert.fail("old playback should stay stopped"), 0);
  run.dispose();
  run.dispose();
  assert.equal(run.complete(), summary);
  assert.equal(loadResults().length, 1);
  assert.deepEqual({ ...loadStats(), firstDate: null }, { started: 1, completed: 1, timeMs: 1000, firstDate: null });
  await new Promise((resolve) => setTimeout(resolve, 10));
});

test("disposing an unfinished run counts active practice time once", () => {
  const run = createTestRun(cfg);
  play(run, 1000);
  run.engine.pause(1500);
  run.dispose(2000);
  run.dispose(2500);
  assert.equal(loadStats().started, 1);
  assert.equal(loadStats().timeMs, 500);
  assert.equal(loadResults().length, 0);
});

test("current-configuration comparisons distinguish notation and keep earlier history readable", () => {
  const legacy = { date: 1, npm: 200, notation: "treble|diatonic|ledger2|single", config: "notes|2|treble|diatonic|ledger2|single" };
  localStorage.setItem("monkeyscore.results", JSON.stringify([legacy]));
  const result = { npm: 60, acc: 100 };
  saveResult(result, cfg);
  saveResult({ ...result, npm: 120 }, { ...cfg, keySignature: 1 });
  saveResult({ ...result, npm: 180 }, { ...cfg, maxLeap: 1 });
  assert.equal(loadResults().length, 4);
  assert.deepEqual(loadResults()[0], legacy);
  assert.deepEqual(loadResults().filter((r) => r.notation === notationKey(cfg)).map((r) => r.npm), [60]);
  assert.notEqual(configKey(cfg), configKey({ ...cfg, keySignature: "random" }));
  assert.notEqual(configKey(cfg), configKey({ ...cfg, generation: "melodic" }));
  assert.equal(createTestRun({ ...cfg, paceCaret: "average" }).pace, 60);
  assert.equal(createTestRun({ ...cfg, generation: "melodic", paceCaret: "average" }).pace, null);
});

test("staff views use the same batch boundaries and reveal rules", () => {
  const ear = { ear: true, earBatch: 3 };
  assert.deepEqual(groupRange(7, ear, 8), [6, 8]);
  assert.equal(startsGroup(6, ear), true);
  assert.equal(wholeGroups(8, 3), 9);
  const run = { cfg: ear, engine: { index: 4, states: Array(6).fill("pending") }, revealed: new Set([5]) };
  const hidden = [];
  const handle = { setHidden: (i, hide) => { hidden[i] = hide; } };
  applyGroupVisibility(handle, 3, 3, run);
  assert.deepEqual(hidden, [false, true, false]);
  run.cfg = { memory: true, memoryBatch: 3 };
  run.engine.index = 3;
  applyGroupVisibility(handle, 3, 3, run);
  assert.deepEqual(hidden, [false, false, false]);
});
