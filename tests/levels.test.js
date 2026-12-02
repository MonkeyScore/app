// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { generationFor, LEVELS, matchingLevel, rankStatus } from "../js/levels.js";
import { DEFAULTS } from "../js/settings.js";
import { bestKey, notationKey } from "../js/history.js";
import { createTestRun } from "../js/test-run.js";

const withLevel = (id, extra = {}) => ({ ...DEFAULTS, ...LEVELS.find((l) => l.id === id).settings, mode: "notes", notesCount: 16, ...extra });

test("each level's settings match only that level", () => {
  for (const level of LEVELS) assert.equal(matchingLevel(withLevel(level.id))?.id, level.id);
  assert.equal(matchingLevel(DEFAULTS), null); // defaults are custom (2 ledger lines in treble)
});

test("ranked needs a level, a ranked length, normal reading and no hints", () => {
  assert.equal(rankStatus(withLevel("beginner")).ranked, true);
  assert.equal(rankStatus(withLevel("beginner", { notesCount: 8 })).ranked, false);
  assert.equal(rankStatus(withLevel("beginner", { mode: "time", timeLimit: 60 })).ranked, true);
  assert.equal(rankStatus(withLevel("beginner", { mode: "attack" })).ranked, false);
  assert.equal(rankStatus(withLevel("beginner", { memory: true })).ranked, false);
  assert.equal(rankStatus(withLevel("beginner"), { hints: true }).ranked, false);
  assert.equal(rankStatus(withLevel("beginner", { ledgerLines: 1 })).level, null);
});

test("bests are kept per ranked level, or under practice", () => {
  const cfg = withLevel("advanced");
  assert.equal(bestKey(cfg, rankStatus(cfg)), "advanced|notes|16");
  assert.equal(bestKey({ ...cfg, notesCount: 8 }, rankStatus({ ...cfg, notesCount: 8 })), "practice|notes|8");
});

test("ranked presets use Random under either global preference, and custom runs use the preference", () => {
  for (const { id } of LEVELS) {
    const cfg = withLevel(id, { generation: "melodic" });
    assert.equal(rankStatus(cfg).ranked, true);
    assert.equal(createTestRun(cfg).cfg.generation, "random");
    assert.equal(generationFor({ ...cfg, notesCount: 8 }), "random");
    assert.equal(notationKey(cfg), notationKey(withLevel(id)));
    assert.equal(bestKey(cfg, rankStatus(cfg)), `${id}|notes|16`);
  }
  for (const chords of [false, true]) {
    const custom = { ...DEFAULTS, chords, generation: "melodic" };
    assert.equal(rankStatus(custom).ranked, false);
    assert.equal(createTestRun(custom).cfg.generation, "melodic");
    assert.equal(bestKey(custom, rankStatus(custom)), "melodic|notes|16");
  }
});

test("custom settings come back after trying a level", async () => {
  const { settings } = await import("../js/settings.js");
  const { applyLevel, restoreCustom } = await import("../js/levels.js");
  settings.set("clef", "bass");
  settings.set("ledgerLines", 3);
  settings.set("generation", "melodic");
  applyLevel("expert");
  assert.equal(settings.get("clef"), "grand");
  assert.equal(settings.get("generation"), "melodic");
  applyLevel("beginner"); // level to level: the remembered custom settings stay
  assert.equal(settings.get("generation"), "melodic");
  restoreCustom();
  assert.deepEqual([settings.get("clef"), settings.get("ledgerLines")], ["bass", 3]);
  assert.equal(settings.get("generation"), "melodic");
});
