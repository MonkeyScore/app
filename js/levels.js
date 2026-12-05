// Ranked difficulty levels: fixed notation settings everyone can compete on (locally for now).
// A test is ranked when its settings match a level, its length is a ranked length, notes are read
// in the default presentation, and no hints were used. Anything else is "practice".
import { modeValue, PRESENTATION_KEYS, settings } from "./settings.js";
import { presentationOf, setPresentation } from "./profiles.js";

export const LEVELS = [
  {
    id: "beginner",
    text: "treble clef, C major, no ledger lines, single notes, small steps",
    settings: { clef: "treble", keySignature: 0, accidentals: "diatonic", ledgerLines: 0, maxLeap: 2, chords: false },
  },
  {
    id: "intermediate",
    text: "grand staff, keys up to 2 sharps or flats, 2 ledger lines, single notes",
    settings: { clef: "grand", keySignature: "random2", accidentals: "diatonic", ledgerLines: 2, maxLeap: 4, chords: false },
  },
  {
    id: "advanced",
    text: "grand staff, any key, chromatic, 3 ledger lines, chords",
    settings: { clef: "grand", keySignature: "random", accidentals: "chromatic", ledgerLines: 3, maxLeap: 7, chords: true, chordStyle: "random", maxChordNotes: 3, chordPower: 1 },
  },
  {
    id: "expert",
    text: "grand staff, any key, chromatic, 4 ledger lines, dense chords",
    settings: { clef: "grand", keySignature: "random", accidentals: "chromatic", ledgerLines: 4, maxLeap: "any", chords: true, chordStyle: "random", maxChordNotes: 4, chordPower: 0.5 },
  },
];

/** Test lengths that count for ranking. */
export const RANKED_LENGTHS = { notes: [16, 32], time: [30, 60] };
const rankedLengthLabel = Object.entries(RANKED_LENGTHS).map(([mode, lengths]) => `${mode} ${lengths.join("/")}`).join(", ");

/** The level whose notation settings match cfg exactly, or null. */
export function matchingLevel(cfg) {
  return LEVELS.find((level) => Object.entries(level.settings).every(([key, value]) => cfg[key] === value)) ?? null;
}

/** Resolve the global preference for a practice run under these notation settings. */
export function generationFor(cfg) {
  return cfg.material !== "pieces" && ["melodic", "harmony"].includes(cfg.generation) && !matchingLevel(cfg) ? cfg.generation : "random";
}

/** Why a test with these settings is or isn't ranked: { level, ranked, reason }. */
export function rankStatus(cfg, { hints = false } = {}) {
  if (cfg.material === "pieces") return { level: null, ranked: false, reason: "piece practice" };
  const level = matchingLevel(cfg);
  if (!level) return { level: null, ranked: false, reason: "custom settings" };
  if (!RANKED_LENGTHS[cfg.mode]?.includes(modeValue(cfg))) return { level, ranked: false, reason: `ranked lengths: ${rankedLengthLabel}` };
  const presentation = presentationOf(cfg);
  if (presentation !== "default") return { level, ranked: false, reason: `${presentation} isn't ranked` };
  if (hints) return { level, ranked: false, reason: "key-light hints are on" };
  return { level, ranked: true, reason: "" };
}

// Your own ("custom") settings are remembered when you switch to a level, so "custom" brings them back.
const CUSTOM_KEY = "monkeyscore.customSettings";
const LEVEL_KEYS = [...new Set(LEVELS.flatMap((l) => Object.keys(l.settings))), "handBalance"];

let remembered = (() => {
  try {
    return JSON.parse(localStorage.getItem(CUSTOM_KEY));
  } catch {
    return null;
  }
})();

function saveCustom() {
  remembered = Object.fromEntries([...PRESENTATION_KEYS, ...LEVEL_KEYS].map((k) => [k, settings.get(k)]));
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(remembered));
  } catch {
    // storage unavailable: remembered for this page view only
  }
}

/** Switch to a level's settings (the test restarts once). Leaving custom settings remembers them. */
export function applyLevel(id) {
  const level = LEVELS.find((l) => l.id === id);
  if (!level) return;
  if (!matchingLevel(settings.all())) saveCustom();
  // Presentation first: switching it brings back that presentation's own settings (profiles.js).
  setPresentation("default");
  for (const [key, value] of Object.entries(level.settings)) settings.set(key, value);
}

/** Back to the settings you had before picking a level (if any were remembered). */
export function restoreCustom() {
  if (!matchingLevel(settings.all()) || !remembered) return;
  // Presentation first: switching it brings back its own settings, which the remembered ones then override.
  setPresentation(presentationOf(remembered));
  for (const key of LEVEL_KEYS) if (key in remembered) settings.set(key, remembered[key]);
}
