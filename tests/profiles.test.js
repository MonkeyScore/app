// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, PRESENTATION_KEYS, isFlash, settings } from "../js/settings.js";
import { initProfiles, presentationOf, PROFILE_KEYS, setPresentation as presentation } from "../js/profiles.js";
import { applyLevel } from "../js/levels.js";
import { decodeSettings, encodeSettings, SHARE_GROUPS, applySettings } from "../js/share.js";
import { notationKey } from "../js/history.js";

initProfiles();

test("each presentation keeps its notation while sharing format and length", () => {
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
  assert.deepEqual([settings.get("clef"), settings.get("notesCount"), settings.get("ledgerLines")], ["bass", 8, DEFAULTS.ledgerLines]);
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
  const code = encodeSettings(["test", "notation"], { ...DEFAULTS, ear: true, earBatch: 3, clef: "grand", handBalance: 0, keySignature: "random#3" });
  const data = decodeSettings(code);
  assert.deepEqual(Object.keys(data).sort(), [...SHARE_GROUPS[0].keys, ...SHARE_GROUPS[1].keys].sort());
  applySettings(data);
  assert.deepEqual([settings.get("ear"), settings.get("earBatch"), settings.get("clef"), settings.get("keySignature")], [true, 3, "grand", "random#3"]);
  assert.equal(decodeSettings("not base64!!"), null);
  settings.reset();
});

test("melodic generation stays global when switching presentations and applying shared settings", () => {
  settings.reset();
  presentation("ear");
  presentation("default");
  settings.set("generation", "melodic");
  presentation("ear");
  assert.equal(settings.get("generation"), "melodic");
  const code = encodeSettings(["test", "notation"]);
  assert.equal(Object.hasOwn(decodeSettings(code), "generation"), false);
  const otherSettings = decodeSettings(encodeSettings(["test", "notation"], DEFAULTS));
  applySettings(otherSettings);
  assert.equal(settings.get("generation"), "melodic");
  settings.reset();
});

test("shared notation carries hand averages and balance while older links preserve or migrate them", () => {
  settings.reset();
  const arrangement = { clef: "grand", leftNotes: 3.75, rightNotes: 1.25, handBalance: -45, harmonyBatch: 8 };
  applySettings(decodeSettings(encodeSettings(["notation"], { ...DEFAULTS, ...arrangement })));
  const oldCode = Buffer.from(JSON.stringify({ g: ["notation"], n: 3, v: { clef: "grand" } })).toString("base64url");
  applySettings(decodeSettings(oldCode));
  settings.set("leftNotes", 5.25);
  settings.set("rightNotes", 1.1);
  settings.set("handBalance", 101);
  for (const [key, value] of Object.entries(arrangement)) assert.deepEqual(settings.get(key), value);
  const ranges = Buffer.from(JSON.stringify({ g: ["notation"], n: 4, v: { rightNotes: [2, 5] } })).toString("base64url");
  applySettings(decodeSettings(ranges));
  assert.deepEqual([settings.get("leftNotes"), settings.get("rightNotes")], [2, 3.5]);
  assert.deepEqual([settings.get("clef"), settings.get("handBalance")], ["treble", 100]);
  const oldBass = Buffer.from(JSON.stringify({ g: ["notation"], n: 5, v: { clef: "bass", handBalance: 50 } })).toString("base64url");
  applySettings(decodeSettings(oldBass));
  assert.deepEqual([settings.get("clef"), settings.get("handBalance")], ["bass", -100]);
  settings.reset();
});

test("legacy hand ranges and entry frequencies migrate to average sizes and pitch balance", async (t) => {
  const previous = globalThis.localStorage;
  t.after(() => { globalThis.localStorage = previous; });
  globalThis.localStorage = { getItem: () => JSON.stringify({
    clef: "grand", leftHand: "chords", rightHand: "single", maxChordNotes: 4, leftSpacing: 4, rightSpacing: 1,
  }) };
  const { settings: migrated } = await import("../js/settings.js?legacy-hand-migration");
  assert.equal(migrated.get("leftNotes"), 4);
  assert.equal(migrated.get("rightNotes"), 1);
  assert.equal(migrated.get("handBalance"), 0);
  globalThis.localStorage = { getItem: () => JSON.stringify({ leftNotes: [2, 5], rightNotes: [4, 4] }) };
  const { settings: ranges } = await import("../js/settings.js?hand-ranges");
  assert.deepEqual([ranges.get("leftNotes"), ranges.get("rightNotes")], [3.5, 4]);
});

test("Flash is off by default and uses the same batch and profile as Classic Memory", () => {
  settings.reset();
  presentation("memory");
  assert.equal(isFlash(settings.all()), false);
  settings.set("clef", "bass");
  settings.set("memoryBatch", 16);
  settings.set("memoryPresets", [4, 12, 16]);
  settings.set("memoryFlash", true);
  assert.equal(isFlash(settings.all()), true);
  assert.equal(presentationOf(settings.all()), "memory");
  assert.equal(settings.get("mode"), "notes");
  settings.set("mode", "attack"); // An active Flash test cannot switch to Attack.
  assert.equal(settings.get("mode"), "notes");
  settings.set("memoryBatch", 12);
  settings.set("notesCount", 32);
  settings.set("memoryFlash", false);
  assert.deepEqual([settings.get("memoryBatch"), settings.get("clef"), settings.get("notesCount")], [12, "bass", 32]);
  assert.deepEqual(settings.get("memoryPresets"), [4, 12, 16]);
  settings.set("memoryFlash", true);
  assert.match(notationKey(settings.all()), /\|flash12@1000ms$/);
  presentation("ear");
  assert.equal(isFlash(settings.all()), false);
  presentation("memory");
  assert.equal(isFlash(settings.all()), true);
  assert.equal(settings.get("memoryBatch"), 12);
  settings.reset();
});

test("shared Flash settings enable Memory and use its batch picker", () => {
  settings.reset();
  settings.set("mode", "attack");
  const data = decodeSettings(encodeSettings(["test"], {
    ...DEFAULTS, memory: true, memoryFlash: true, memoryBatch: 6, flashDuration: 350, notesCount: 32,
    flashDurationPresets: [350, 625, 1200, 3000], notesPresets: [12, 24, 36, 48],
  }));
  applySettings(data);
  assert.deepEqual([settings.get("memory"), settings.get("ear"), isFlash(settings.all())], [true, false, true]);
  assert.deepEqual([settings.get("memoryBatch"), settings.get("flashDuration"), settings.get("notesCount")], [6, 350, 32]);
  assert.deepEqual(settings.get("flashDurationPresets"), [350, 625, 1200, 3000]);
  assert.deepEqual(settings.get("notesPresets"), [12, 24, 36, 48]);
  settings.set("flashDurationPresets", [50, 625, 1200, 3000]);
  assert.deepEqual(settings.get("flashDurationPresets"), [350, 625, 1200, 3000]);
  applySettings(decodeSettings(encodeSettings(["test"], { ...DEFAULTS, memory: true, mode: "attack" })));
  assert.equal(isFlash(settings.all()), false);
  assert.equal(settings.get("mode"), "attack");
  settings.reset();
});

test("links from before quick picks leave yours as they are", () => {
  settings.reset();
  settings.set("notesPresets", [12, 24, 36, 48]);
  settings.set("memoryFlash", true);
  const code = Buffer.from(JSON.stringify({ g: ["test"], v: { memory: true, memoryBatch: 8 } })).toString("base64url");
  applySettings(decodeSettings(code));
  assert.deepEqual(settings.get("notesPresets"), [12, 24, 36, 48]);
  assert.deepEqual([settings.get("memory"), settings.get("memoryBatch"), settings.get("memoryFlash")], [true, 8, false]);
  settings.reset();
});

test("switching to Pieces preserves the generated test format", () => {
  settings.reset();
  presentation("ear");
  const seen = [];
  const unsubscribe = settings.subscribe((key, value) => seen.push([key, value]));
  presentation("memory");
  assert.deepEqual(seen.filter(([k]) => PRESENTATION_KEYS.includes(k)), [["memory", true], ["ear", false]]);
  settings.set("mode", "zen");
  seen.length = 0;
  settings.set("material", "pieces");
  settings.set("mode", "zen");
  unsubscribe();
  assert.deepEqual(seen, [["material", "pieces"]]);
  assert.equal(settings.get("mode"), "zen");
  settings.reset();
});

test("Attack keeps its format in Memory and suspends Flash until a compatible format is selected", () => {
  settings.reset();
  presentation("memory");
  settings.set("memoryFlash", true);
  settings.set("material", "pieces");
  presentation("default");
  settings.set("mode", "attack");

  const seen = [];
  const unsubscribe = settings.subscribe((key, value) => { if (key === "mode") seen.push(value); });
  presentation("memory");
  unsubscribe();
  assert.deepEqual(seen, []);
  assert.equal(settings.get("mode"), "attack");
  assert.equal(settings.get("material"), "pieces");
  assert.equal(isFlash(settings.all()), true);
  settings.set("material", "generated");
  assert.equal(isFlash(settings.all()), false);
  settings.set("mode", "time");
  assert.equal(settings.get("mode"), "time");
  assert.equal(isFlash(settings.all()), true);
  settings.reset();
});

test("shared links preserve piece formats and convert the old Pieces mode", () => {
  settings.reset();
  const legacy = Buffer.from(JSON.stringify({ g: ["test"], v: { mode: "pieces" }, n: 2 })).toString("base64url");
  applySettings(decodeSettings(legacy));
  assert.deepEqual([settings.get("material"), settings.get("mode")], ["pieces", "notes"]);
  const code = encodeSettings(["test"], { ...DEFAULTS, material: "pieces", mode: "attack", attackSpeed: 45, pieceDifficulty: "hard" });
  applySettings(decodeSettings(code));
  assert.deepEqual([settings.get("material"), settings.get("mode"), settings.get("attackSpeed"), settings.get("pieceDifficulty")], ["pieces", "attack", 45, "hard"]);
  settings.reset();
});
