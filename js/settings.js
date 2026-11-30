// Settings store: defaults, validation, localStorage persistence, change subscriptions.
import { THEMES } from "./data/themes.js";
import { isKeySpec } from "./music.js";

const STORAGE_KEY = "monkeyscore.settings";
export const PRESENTATION_KEYS = ["memory", "ear"];
export const isFlash = (values) => values.memory && values.memoryFlash;
export const MODE_VALUE_KEYS = { notes: "notesCount", time: "timeLimit", attack: "attackSpeed" };
export const modeValue = (cfg) => cfg[MODE_VALUE_KEYS[cfg.mode]] ?? null;
export const NOTATION_KEYS = ["clef", "keySignature", "accidentals", "ledgerLines", "maxLeap", "chords", "chordStyle", "maxChordNotes", "chordPower"];

// Allowed values per setting. The first-listed default lives in DEFAULTS.
export const OPTIONS = {
  // test config bar
  mode: ["notes", "time", "attack", "zen"],
  notesCount: [8, 16, 32, 64],
  timeLimit: [15, 30, 60, 120],
  attackSpeed: [20, 30, 45, 60],
  chords: [false, true],
  memory: [false, true],
  ear: [false, true],
  memoryFlash: [false, true],
  // input
  chordWindow: [50, 100, 150, 250],
  ignoreOctave: ["off", "keyboard", "all"],
  fitRange: [false, true],
  onScreenKeyboard: [false, true],
  keyLabels: [false, true],
  // sound
  playOnPress: ["off", "nomidi", "all"],
  soundOutput: ["browser", "midi"],
  keyLights: ["off", "current", "mistake"],
  keyLightChannel: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
  instrument: ["piano", "soft"],
  volume: Array.from({ length: 21 }, (_, i) => i / 20), // 0, 5%, ..., 100%
  errorSound: [false, true],
  // notation
  clef: ["treble", "bass", "grand"],
  // more key specs are valid (see music.js isKeySpec): minor keys, random up to N sharps/flats
  keySignature: ["random", "random2", 0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7, ...[0, 1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7].flatMap((f) => [`min:${f}`, `hmin:${f}`])],
  accidentals: ["diatonic", "chromatic"],
  ledgerLines: [0, 1, 2, 3, 4],
  maxLeap: [1, 2, 3, 4, 7, "any"],
  chordStyle: ["random", "triads", "sevenths", "both"],
  maxChordNotes: [2, 3, 4, 5],
  chordPower: [3, 2, 1, 0.5, 0.33],
  memoryBatch: [2, 4, 8], // or any custom 1..32 (validated separately)
  earBatch: [2, 3, 4], // or any custom 2..8
  noteNames: [false, true],
  // appearance
  noteSize: ["small", "medium", "large", "xl"],
  staffLines: [1, 2, 3],
  barLines: [0, 4],
  caretStyle: ["off", "line", "block", "outline", "underline"],
  smoothCaret: [false, true],
  paceCaret: ["off", "average", "pb", "custom"],
  flipColors: [false, true],
  randomTheme: [false, true],
  fontFamily: ["Roboto Mono", "Lexend Deca", "Fira Code", "Source Code Pro", "Nunito"],
};

/**
 * Numbers set from the test bar: any whole number in [min, max], plus editable quick picks (presetsKey).
 * `units`: the prompt shows value / units (flash duration: ms shown as seconds); `step`: its stepper's step.
 */
export const TEST_NUMBERS = {
  notesCount: { title: "notes per test", min: 1, max: 999, presetsKey: "notesPresets", presets: OPTIONS.notesCount },
  timeLimit: { title: "seconds per test", min: 5, max: 3600, presetsKey: "timePresets", presets: OPTIONS.timeLimit },
  attackSpeed: { title: "attack starting speed (npm)", min: 1, max: 400, presetsKey: "attackPresets", presets: OPTIONS.attackSpeed },
  memoryBatch: { title: "notes to memorize", min: 1, max: 32, presetsKey: "memoryPresets", presets: OPTIONS.memoryBatch },
  earBatch: { title: "notes heard in a row", min: 2, max: 8, presetsKey: "earPresets", presets: OPTIONS.earBatch },
  flashDuration: { title: "flash preview (seconds)", min: 100, max: 10000, presetsKey: "flashDurationPresets", presets: [500, 1000, 2000, 3000], units: 1000, step: 100 },
};
const testNumbers = Object.entries(TEST_NUMBERS);
export const TEST_PRESET_KEYS = testNumbers.map(([, { presetsKey }]) => presetsKey);

/** Colors a custom theme defines (the rest are derived). */
export const CUSTOM_THEME_KEYS = ["bg", "main", "caret", "sub", "subAlt", "text", "error", "errorExtra"];
/** "#abc" / "#aabbccdd" -> "#aabbcc" (color inputs and custom themes use 6-digit hex). */
const toHex6 = (hex) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex.slice(0, 7));
export function pickColors(theme) {
  return Object.fromEntries(CUSTOM_THEME_KEYS.map((k) => [k, toHex6(theme[k])]));
}

export const DEFAULTS = {
  mode: "notes",
  notesCount: 16,
  timeLimit: 30,
  attackSpeed: 30,
  chords: false,
  memory: false,
  ear: false,
  memoryFlash: false,
  chordWindow: 100,
  ignoreOctave: "keyboard",
  fitRange: true,
  onScreenKeyboard: false,
  keyLabels: true,
  playOnPress: "nomidi",
  soundOutput: "browser",
  keyLights: "off",
  keyLightChannel: 4,
  instrument: "piano",
  volume: 0.5,
  errorSound: false,
  clef: "treble",
  keySignature: 0,
  accidentals: "diatonic",
  ledgerLines: 2,
  maxLeap: 7,
  chordStyle: "random",
  maxChordNotes: 3,
  chordPower: 1,
  memoryBatch: 4,
  earBatch: 2,
  flashDuration: 1000,
  ...Object.fromEntries(testNumbers.map(([, { presetsKey, presets }]) => [presetsKey, presets])),
  noteNames: false,
  noteSize: "medium",
  staffLines: 2,
  barLines: 4,
  caretStyle: "line",
  smoothCaret: true,
  paceCaret: "off",
  paceCaretNpm: 40,
  flipColors: false,
  randomTheme: false,
  fontFamily: "Roboto Mono",
  theme: "serika_dark",
  customTheme: pickColors(THEMES.serika_dark),
};

const HEX = /^#[0-9a-f]{6}$/i;
const testNumberValidators = testNumbers.flatMap(([key, { min, max, presetsKey, presets }]) => {
  const isNumberInRange = (v) => Number.isInteger(v) && v >= min && v <= max;
  return [
    [key, isNumberInRange],
    [presetsKey, (v) => Array.isArray(v) && v.length === presets.length && v.every(isNumberInRange)],
  ];
});
const VALIDATORS = {
  ...Object.fromEntries(testNumberValidators),
  theme: (v) => v === "custom" || Object.hasOwn(THEMES, v),
  keySignature: isKeySpec,
  paceCaretNpm: (v) => Number.isInteger(v) && v >= 1 && v <= 400,
  customTheme: (v) => !!v && typeof v === "object" && CUSTOM_THEME_KEYS.every((k) => HEX.test(v[k])),
};
const isValid = (key, value) => (VALIDATORS[key] ? VALIDATORS[key](value) : (OPTIONS[key]?.includes(value) ?? false));

/** Test modes available with these settings (flash has no attack mode). */
export const testModes = (values) => (isFlash(values) ? OPTIONS.mode.filter((mode) => mode !== "attack") : OPTIONS.mode);

function load() {
  const values = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    for (const key in DEFAULTS) if (key in saved && isValid(key, saved[key])) values[key] = saved[key];
  } catch {
    // unreadable or blocked storage: fall back to defaults
  }
  if (isFlash(values) && values.mode === "attack") values.mode = "notes";
  return values;
}

function save(values) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // storage unavailable: settings last for this page view only
  }
}

let values = load();
const listeners = new Set();
let resetting = false;
const pendingChanges = new Set();
let publishing = false;

function publish(keys) {
  for (const key of keys) pendingChanges.add(key);
  if (publishing) return;
  publishing = true;
  try {
    // A subscriber can restore a presentation profile before the other changes are delivered.
    for (const key of pendingChanges) {
      pendingChanges.delete(key);
      const value = values[key];
      for (const fn of listeners) fn(key, value);
    }
  } finally {
    publishing = false;
    pendingChanges.clear();
  }
}

export const settings = {
  get: (key) => values[key],
  all: () => ({ ...values }),
  set(key, value) {
    if (!isValid(key, value) || values[key] === value) return;
    if (key === "mode" && !testModes(values).includes(value)) return;
    const before = values;
    values = { ...values, [key]: value };
    // Presentations are mutually exclusive, and flash has no attack mode.
    if (value === true && PRESENTATION_KEYS.includes(key)) {
      for (const presentation of PRESENTATION_KEYS) values[presentation] = presentation === key;
    }
    if (isFlash(values) && values.mode === "attack") values.mode = "notes";
    save(values);
    // Announce the key that was set, then any it changed along with it.
    publish([key, ...Object.keys(values).filter((k) => k !== key && values[k] !== before[k])]);
  },
  reset() {
    const changed = Object.keys(DEFAULTS).filter((k) => values[k] !== DEFAULTS[k]);
    values = { ...DEFAULTS };
    save(values);
    resetting = true;
    try {
      for (const key of changed) for (const fn of listeners) fn(key, values[key]);
    } finally {
      resetting = false;
    }
  },
  /** True while reset() is announcing its changes (so listeners don't react to them one by one). */
  isResetting: () => resetting,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
