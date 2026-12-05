import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { configKey, loadPbs, loadResults, loadStats, notationKey, saveResult } from "../js/history.js";
import { midiOf } from "../js/music.js";
import { DEFAULTS, settings } from "../js/settings.js";
import { applyGroupVisibility, groupRange, startsGroup, wholeGroups } from "../js/test-groups.js";
import { createTestRun } from "../js/test-run.js";
import { PIECES, favouritePieces, matchingPieces, randomPiece, toggleFavourite } from "../js/pieces.js";

const cfg = { ...DEFAULTS, notesCount: 2, fitRange: false };
const play = (run, time) => run.engine.noteOn(midiOf(run.engine.current.notes[0]), "screen", time, () => false);

test("hand balance selects the staff and hands used for Harmony practice", () => {
  settings.reset();
  settings.set("generation", "harmony");
  settings.set("notesCount", 64);
  try {
    for (const [balance, clef] of [[-100, "bass"], [-90, "grand"], [0, "grand"], [90, "grand"], [100, "treble"]]) {
      settings.set("handBalance", balance);
      const run = createTestRun(settings.all());
      assert.equal(run.cfg.clef, clef);
      assert.equal(run.genOpts.clef, clef);
      const items = run.engine.items;
      assert.equal(items.some((item) => item.bassCount > 0), balance < 100);
      assert.equal(items.some((item) => item.notes.length > item.bassCount), balance > -100);
      run.dispose();
    }
  } finally {
    settings.reset();
  }
});

test("harmony practice scores both staves as one pitch target and keeps silent hands empty", () => {
  const run = createTestRun({ ...cfg, generation: "harmony", clef: "grand", notesCount: 16,
    leftNotes: 5, rightNotes: 1, handBalance: 0 });
  const items = run.engine.items;
  assert.equal(items.length, 16);
  let time = 100;
  for (const [i, item] of items.entries()) {
    assert.equal(item.batchStart, i % 4 === 0);
    if (i) assert.equal(item.chordName !== items[i - 1].chordName, item.batchStart);
    assert.ok([0, 5].includes(item.bassCount));
    assert.ok([0, 1].includes(item.notes.length - item.bassCount));
    assert.ok(item.notes.length > 0);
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

test("each excerpt uses the score's pitches and finishes on its last note", () => {
  const settings = { ...cfg, material: "pieces", generation: "melodic", clef: "grand", chords: true };
  for (const piece of PIECES) {
    const run = createTestRun(settings, null, piece);
    assert.deepEqual(run.engine.items.map((item) => midiOf(item.notes[0])), piece.bars.flat().map((event) => event.midi));
    assert.equal(run.engine.items.filter((item) => item.barStart).length, piece.bars.length);
    assert.equal(run.cfg.clef, piece.staff);
    assert.equal(run.cfg.keySignature, piece.key);
    for (let i = 0; i < piece.bars.flat().length; i++) play(run, 1000 + i * 500);
    assert.equal(run.engine.state, "done");
    assert.equal(run.complete().rank.ranked, false);
    assert.equal(loadResults().at(-1).pieceId, piece.id);
    assert.equal(loadResults().at(-1).mode, "notes");
    assert.equal(loadResults().at(-1).material, "pieces");
    assert.equal(loadPbs()[`practice|pieces|${piece.id}`].npm, 120);
  }
  assert.equal(Object.keys(loadPbs()).length, PIECES.length);
  assert.equal(settings.clef, "grand");
});

test("Pieces plays a full excerpt in every presentation regardless of the saved Test format", () => {
  const piece = PIECES.find((entry) => entry.id === "silent-night");
  for (const mode of ["time", "attack", "zen"]) {
    for (const presentation of [{}, { memory: true, memoryFlash: true }, { ear: true }]) {
      const run = createTestRun({ ...cfg, material: "pieces", mode, timeLimit: 5, ...presentation }, null, piece);
      assert.equal(run.cfg.mode, "notes");
      assert.equal(run.cfg.flash, !!presentation.memoryFlash);
      assert.equal(run.attack, null);
      for (let i = 0; i < 16; i++) play(run, 1000 + i * 1000);
      assert.equal(run.engine.state, "done");
      assert.equal(run.complete().results.seconds, 15);
      assert.equal(loadResults().at(-1).mode, "notes");
    }
  }
});

test("notated measures retain rests, pickups, held voices and grace notes", () => {
  for (const piece of PIECES) {
    const [numerator, denominator] = piece.meter;
    for (const [i, bar] of piece.bars.entries()) {
      const ticks = bar.reduce((sum, n) => sum + (n.grace ? 0 : n.advance ?? n.ticks) + (n.restAfter ?? 0), 0);
      const partial = piece.id === "fur-elise" && (i === 0 ? 2 : i === piece.bars.length - 1 ? 4 : 0);
      assert.equal(ticks, partial || numerator * 16 / denominator, `${piece.title}, bar ${i + 1}`);
    }
  }
  const silent = PIECES.find((piece) => piece.id === "silent-night");
  const run = createTestRun({ ...cfg, material: "pieces" }, null, silent);
  assert.deepEqual(run.engine.items.slice(0, 4).map((item) => item.rhythm.ticks), [3, 1, 2, 4]);
  assert.equal(run.engine.items[3].rhythm.restAfter, 2);
  assert.equal(run.engine.items[3].barEnd, "single");
});

test("difficulty, search and favourites use the same pool, including an empty pool", () => {
  const filters = { ...cfg, material: "pieces", pieceDifficulty: "medium", pieceFavouritesOnly: true };
  assert.equal(randomPiece(filters), null);
  assert.equal(createTestRun(filters).engine.current, undefined);
  toggleFavourite("fur-elise");
  toggleFavourite("ode-to-joy");
  assert.deepEqual(matchingPieces(filters, "beethoven fur").map((p) => p.id), ["fur-elise"]);
  assert.equal(randomPiece(filters, "fur-elise").id, "fur-elise");
  assert.equal(matchingPieces(filters, "ode").length, 0);
  assert.equal(randomPiece({ ...filters, pieceDifficulty: "all" }, "fur-elise").id, "ode-to-joy");
  assert.deepEqual(JSON.parse(localStorage.getItem("monkeyscore.favouritePieces")), ["fur-elise", "ode-to-joy"]);
  toggleFavourite("fur-elise");
  assert.equal(favouritePieces().has("fur-elise"), false);
  assert.equal(randomPiece(filters), null);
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
