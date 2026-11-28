// Share settings as a link: chosen groups of settings go into the URL (?s=...), and opening such a
// link applies them (then removes them from the address bar).
import { DEFAULTS, PRESENTATION_KEYS, TEST_NUMBERS, TEST_PRESET_KEYS, settings } from "./settings.js";

/** Groups offered in the share dialog: the settings that make a test easier or harder (not input, sound or looks). */
export const SHARE_GROUPS = [
  { id: "test", title: "test", text: "mode, length, presentation, batches and quick picks", keys: ["mode", ...PRESENTATION_KEYS, "memoryFlash", ...Object.keys(TEST_NUMBERS), ...TEST_PRESET_KEYS] },
  { id: "notation", title: "notation", text: "clef, key, accidentals, leaps, ledger lines, chords", keys: ["clef", "keySignature", "accidentals", "ledgerLines", "maxLeap", "chords", "chordStyle", "maxChordNotes", "chordPower"] },
];

const PARAM = "s";
// Applied first: switching presentation loads its own settings (profiles.js),
// which the rest of the link then overrides.
const FIRST = [...PRESENTATION_KEYS, "memoryFlash"];
// Link format. Links from before version 2 don't have the quick picks and flash duration added in it,
// so opening one leaves yours as they are instead of resetting them to the defaults. (Flash itself
// still turns off: those links were made without it.)
const VERSION = 2;
const ADDED_IN_2 = ["flashDuration", "notesPresets", "timePresets", "attackPresets", "flashDurationPresets"];

const toBase64Url = (text) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (code) => new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Encode the current values of the settings in the chosen groups: { g: group ids, v: values that differ
 * from the defaults, n: format version } (the rest of those groups means "default", which keeps links short).
 */
export function encodeSettings(groupIds, values = settings.all()) {
  const groups = SHARE_GROUPS.filter((g) => groupIds.includes(g.id));
  const changed = groups.flatMap((g) => g.keys).filter((k) => !same(values[k], DEFAULTS[k]));
  return toBase64Url(JSON.stringify({ g: groups.map((g) => g.id), v: Object.fromEntries(changed.map((k) => [k, values[k]])), n: VERSION }));
}

/** Decode a shared code into { key: value } for every setting in its groups, or null if it's unreadable. */
export function decodeSettings(code) {
  try {
    const { g, v = {}, n = 1 } = JSON.parse(fromBase64Url(code));
    if (!Array.isArray(g) || typeof v !== "object" || !v) return null;
    const keys = SHARE_GROUPS.filter((group) => g.includes(group.id))
      .flatMap((group) => group.keys)
      .filter((k) => n >= 2 || !ADDED_IN_2.includes(k));
    return Object.fromEntries(keys.map((k) => [k, Object.hasOwn(v, k) ? v[k] : DEFAULTS[k]]));
  } catch {
    return null;
  }
}

/** Link to this app with the chosen groups of settings. */
export function shareUrl(groupIds) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set(PARAM, encodeSettings(groupIds));
  return url.toString();
}

/** Apply decoded settings (invalid values are skipped). Returns how many were applied. */
export function applySettings(data) {
  const presentations = PRESENTATION_KEYS.filter((k) => k in data);
  // Enable the target before clearing the old presentation, so partial links keep the target profile.
  const keys = [...presentations.filter((k) => data[k] === true), ...presentations.filter((k) => data[k] !== true)];
  if ("memoryFlash" in data) keys.push("memoryFlash");
  keys.push(...Object.keys(data).filter((k) => !FIRST.includes(k)));
  let applied = 0;
  for (const key of keys) {
    settings.set(key, data[key]);
    if (JSON.stringify(settings.get(key)) === JSON.stringify(data[key])) applied++;
  }
  return applied;
}

/**
 * At startup: apply settings from a shared link, then take them out of the address bar (so a reload
 * doesn't apply them again). Returns { applied } or null when the page wasn't opened from a link.
 */
export function applySharedLink() {
  const url = new URL(location.href);
  const code = url.searchParams.get(PARAM);
  if (code === null) return null;
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url.toString());
  const data = decodeSettings(code);
  return { applied: data ? applySettings(data) : 0, ok: !!data };
}
