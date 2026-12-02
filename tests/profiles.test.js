// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, PRESENTATION_KEYS, isFlash, settings } from "../js/settings.js";
import { initProfiles, presentationOf, PROFILE_KEYS, setPresentation as presentation } from "../js/profiles.js";
import { applyLevel } from "../js/levels.js";
import { decodeSettings, encodeSettings, SHARE_GROUPS, applySettings } from "../js/share.js";
import { notationKey } from "../js/history.js";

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

test("Flash is off by default and uses the same batch and profile as Classic Memory", () => {
  settings.reset();
  presentation("memory");
  assert.equal(isFlash(settings.all()), false);
  settings.set("mode", "attack");
  settings.set("clef", "bass");
  settings.set("memoryBatch", 16);
  settings.set("memoryPresets", [4, 12, 16]);
  settings.set("memoryFlash", true);
  assert.equal(isFlash(settings.all()), true);
  assert.equal(presentationOf(settings.all()), "memory");
  assert.equal(settings.get("mode"), "notes");
  settings.set("mode", "attack");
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

test("settings changed along with another one are announced too", () => {
  settings.reset();
  presentation("ear");
  const seen = [];
  const unsubscribe = settings.subscribe((key, value) => seen.push([key, value]));
  presentation("memory");
  assert.deepEqual(seen.filter(([k]) => PRESENTATION_KEYS.includes(k)), [["memory", true], ["ear", false]]);
  settings.set("mode", "attack");
  seen.length = 0;
  settings.set("memoryFlash", true); // flash has no attack mode
  unsubscribe();
  assert.deepEqual(seen, [["memoryFlash", true], ["mode", "notes"]]);
  settings.reset();
});

test("switching from Attack to Flash Memory keeps the restored mode", () => {
  settings.reset();
  presentation("memory");
  settings.set("memoryFlash", true);
  settings.set("mode", "time");
  presentation("default");
  settings.set("mode", "attack");

  const seen = [];
  const unsubscribe = settings.subscribe((key, value) => { if (key === "mode") seen.push(value); });
  presentation("memory");
  unsubscribe();
  assert.deepEqual(seen, ["time"]);
  presentation("default");
  assert.equal(settings.get("mode"), "attack");
  presentation("memory");
  assert.equal(settings.get("mode"), "time");
  settings.reset();
});
