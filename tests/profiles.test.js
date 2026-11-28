// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, settings } from "../js/settings.js";
import { initProfiles, PROFILE_KEYS, setPresentation as presentation } from "../js/profiles.js";
import { applyLevel } from "../js/levels.js";
import { decodeSettings, encodeSettings, SHARE_GROUPS, applySettings } from "../js/share.js";

initProfiles();

test("each presentation keeps its own test settings", () => {
  settings.reset();
  settings.set("clef", "bass");
  settings.set("notesCount", 32);
  presentation("ear"); // first visit: starts from the current settings
  assert.equal(settings.get("clef"), "bass");
  settings.set("clef", "treble");
  settings.set("notesCount", 8);
  presentation("memory");
  assert.equal(settings.get("clef"), "treble");
  settings.set("ledgerLines", 4);
  presentation("default");
  assert.deepEqual([settings.get("clef"), settings.get("notesCount"), settings.get("ledgerLines")], ["bass", 32, DEFAULTS.ledgerLines]);
  presentation("ear");
  assert.deepEqual([settings.get("clef"), settings.get("notesCount")], ["treble", 8]);
  presentation("memory");
  assert.equal(settings.get("ledgerLines"), 4);
});

test("a level picked in memory mode switches to default and keeps the level's settings", () => {
  settings.reset();
  presentation("memory");
  applyLevel("expert");
  assert.equal(settings.get("memory"), false);
  assert.equal(settings.get("ledgerLines"), 4);
  assert.equal(settings.get("clef"), "grand");
});

test("reset starts every presentation over", () => {
  settings.set("clef", "bass");
  presentation("ear");
  settings.set("clef", "grand");
  settings.reset();
  presentation("ear");
  assert.equal(settings.get("clef"), DEFAULTS.clef);
  presentation("default");
});

test("share groups: the test and notation settings, each once", () => {
  const keys = SHARE_GROUPS.flatMap((g) => g.keys);
  assert.deepEqual(SHARE_GROUPS.map((g) => g.id), ["test", "notation"]);
  assert.equal(new Set(keys).size, keys.length);
  for (const k of keys) assert.ok(k in DEFAULTS, k);
  for (const k of PROFILE_KEYS) assert.ok(keys.includes(k), k);
});

test("shared settings round-trip, presentation first", () => {
  settings.reset();
  const code = encodeSettings(["test", "notation"], { ...DEFAULTS, ear: true, earBatch: 3, clef: "grand", keySignature: "random#3" });
  const data = decodeSettings(code);
  assert.deepEqual(Object.keys(data).sort(), [...SHARE_GROUPS[0].keys, ...SHARE_GROUPS[1].keys].sort());
  applySettings(data);
  assert.deepEqual([settings.get("ear"), settings.get("earBatch"), settings.get("clef"), settings.get("keySignature")], [true, 3, "grand", "random#3"]);
  assert.equal(decodeSettings("not base64!!"), null);
  settings.reset();
});

test("a Flash link switches presentation before applying its test settings", () => {
  settings.reset();
  settings.set("mode", "attack");
  presentation("memory");
  const data = decodeSettings(encodeSettings(["test"], {
    ...DEFAULTS, flash: true, flashBatch: 6, flashDuration: 350, notesCount: 32,
    flashDurationPresets: [350, 625, 1200, 3000], notesPresets: [12, 24, 36, 48],
  }));
  applySettings(data);
  assert.deepEqual([settings.get("memory"), settings.get("ear"), settings.get("flash")], [false, false, true]);
  assert.deepEqual([settings.get("flashBatch"), settings.get("flashDuration"), settings.get("notesCount")], [6, 350, 32]);
  assert.deepEqual(settings.get("flashDurationPresets"), [350, 625, 1200, 3000]);
  assert.deepEqual(settings.get("notesPresets"), [12, 24, 36, 48]);
  settings.set("flashDurationPresets", [50, 625, 1200, 3000]);
  assert.deepEqual(settings.get("flashDurationPresets"), [350, 625, 1200, 3000]);
  settings.set("mode", "attack");
  assert.equal(settings.get("mode"), "notes");
  presentation("memory");
  assert.equal(settings.get("mode"), "attack");
  presentation("flash");
  assert.equal(settings.get("notesCount"), 32);
  settings.reset();
});
