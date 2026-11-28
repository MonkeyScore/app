// Separate test settings per presentation, since each is a different kind of
// difficulty: switching presentation saves the current settings to the one you leave and brings back
// the ones you last used in the other. A presentation used for the first time starts from the current ones.
import { PRESENTATION_KEYS, settings } from "./settings.js";

const STORAGE_KEY = "monkeyscore.profiles";

/** Settings kept per presentation: what you play (mode, length) and how hard it reads (notation). */
export const PROFILE_KEYS = [
  "mode", "notesCount", "timeLimit", "attackSpeed",
  "clef", "keySignature", "accidentals", "ledgerLines", "maxLeap",
  "chords", "chordStyle", "maxChordNotes", "chordPower",
];

export const presentationOf = (s) => (s.ear ? "ear" : s.memory ? "memory" : "default");

export function setPresentation(presentation) {
  if (presentation === "default") {
    for (const key of PRESENTATION_KEYS) settings.set(key, false);
  } else settings.set(presentation, true);
}

let profiles = {};
let current = null;

const snapshot = () => Object.fromEntries(PROFILE_KEYS.map((k) => [k, settings.get(k)]));

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // storage unavailable: profiles last for this page view
  }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || typeof saved !== "object") return {};
    const { flash, ...stored } = saved;
    if (flash && !stored.memory) stored.memory = flash;
    return stored;
  } catch {
    return {};
  }
}

/** The settings saved for a presentation, or null if it hasn't been used yet. */
export const profileOf = (presentation) => profiles[presentation] ?? null;

let started = false;

/** Start keeping profiles (once, at startup). */
export function initProfiles() {
  if (started) return;
  started = true;
  profiles = load();
  current = presentationOf(settings.all());
  profiles[current] = snapshot();
  save();
  settings.subscribe(onChange);
}

function onChange(key) {
  if (settings.isResetting()) {
    // "reset settings": every presentation starts over from the defaults
    current = presentationOf(settings.all());
    profiles = { [current]: snapshot() };
    return save();
  }
  if (PRESENTATION_KEYS.includes(key)) {
    const next = presentationOf(settings.all());
    if (next === current) return;
    current = next;
    const saved = profiles[next];
    if (saved) for (const k of PROFILE_KEYS) if (k in saved) settings.set(k, saved[k]); // (invalid values are ignored)
    profiles[next] = snapshot();
    return save();
  }
  if (PROFILE_KEYS.includes(key) || key === "memoryFlash") {
    profiles[current] = snapshot();
    save();
  }
}
