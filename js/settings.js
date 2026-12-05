// @ts-check
// Settings store: defaults, validation, localStorage persistence, change subscriptions.
import { THEMES } from "./data/themes.js";
import { isKeySpec } from "./music.js";

const STORAGE_KEY = "monkeyscore.settings";
export const PRESENTATION_KEYS = /** @type {const} */ (["memory", "ear"]);
/** @param {Pick<Settings, "mode" | "material" | "memory" | "memoryFlash">} values */
export const isFlash = (values) => values.memory && values.memoryFlash && (values.material === "pieces" || values.mode !== "attack");
export const ATTACK_FLASH_REASON = "Flash needs pauses between batches. Attack keeps scrolling.";
export const MODE_LABELS = { notes: "complete", time: "timed", attack: "attack", zen: "zen" };
export const MODE_VALUE_KEYS = /** @type {const} */ ({ notes: "notesCount", time: "timeLimit", attack: "attackSpeed" });
/** @param {Pick<Settings, "mode" | "material">} cfg */
export function formatValueKey(cfg) {
  if (cfg.mode === "zen" || cfg.material === "pieces") return null;
  return MODE_VALUE_KEYS[cfg.mode];
}

/** @param {Pick<Settings, "mode" | "material" | (typeof MODE_VALUE_KEYS)[keyof typeof MODE_VALUE_KEYS]>} cfg */
export function modeValue(cfg) {
  const key = formatValueKey(cfg);
  return key ? cfg[key] ?? null : null;
}
export const NOTATION_KEYS = /** @type {const} */ (["clef", "keySignature", "accidentals", "ledgerLines", "maxLeap", "chords", "chordStyle", "maxChordNotes", "chordPower"]);

/** @param {number} balance @returns {Settings["clef"]} */
export const clefForBalance = (balance) => balance === -100 ? "bass" : balance === 100 ? "treble" : "grand";
/** @param {Settings["clef"]} clef @param {number} balance */
export const balanceForClef = (clef, balance) => clef === "bass" ? -100 : clef === "treble" ? 100 : balance;

// Allowed values per setting. The first-listed default lives in DEFAULTS.
export const OPTIONS = /** @type {const} */ ({
  // behavior
  generation: ["random", "harmony", "melodic"],
  harmonyBatch: [2, 4, 8, 16],
  chordNames: [true, false],
  // test config bar
  material: ["generated", "pieces"],
  mode: ["notes", "time", "attack", "zen"],
  pieceDifficulty: ["all", "easy", "medium", "hard"],
  pieceFavouritesOnly: [false, true],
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
  pianoNoteNames: ["off", "octaves", "all"],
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
});

/**
 * Numbers set from the test bar: any whole number in [min, max], plus editable quick picks (presetsKey).
 * `units`: the prompt shows value / units (flash duration: ms shown as seconds); `step`: its stepper's step.
 */
export const TEST_NUMBERS = /** @type {const} */ ({
  notesCount: { title: "notes per test", min: 1, max: 999, presetsKey: "notesPresets", presets: OPTIONS.notesCount },
  timeLimit: { title: "seconds per test", min: 5, max: 3600, presetsKey: "timePresets", presets: OPTIONS.timeLimit },
  attackSpeed: { title: "attack starting speed (npm)", min: 1, max: 400, presetsKey: "attackPresets", presets: OPTIONS.attackSpeed },
  memoryBatch: { title: "notes to memorize", min: 1, max: 32, presetsKey: "memoryPresets", presets: OPTIONS.memoryBatch },
  earBatch: { title: "notes heard in a row", min: 2, max: 8, presetsKey: "earPresets", presets: OPTIONS.earBatch },
  flashDuration: { title: "flash preview (seconds)", min: 100, max: 10000, presetsKey: "flashDurationPresets", presets: [500, 1000, 2000, 3000], units: 1000, step: 100 },
});
/** @typedef {keyof typeof TEST_NUMBERS} TestNumberKey */
const testNumbers = /** @type {[TestNumberKey, (typeof TEST_NUMBERS)[TestNumberKey]][]} */ (Object.entries(TEST_NUMBERS));
export const TEST_PRESET_KEYS = testNumbers.map(([, { presetsKey }]) => presetsKey);

/** Colors a custom theme defines (the rest are derived). */
export const CUSTOM_THEME_KEYS = /** @type {const} */ (["bg", "main", "caret", "sub", "subAlt", "text", "error", "errorExtra"]);

/** @typedef {Record<(typeof CUSTOM_THEME_KEYS)[number], string>} ThemeColors */
/** @typedef {(typeof TEST_NUMBERS)[TestNumberKey]["presetsKey"]} PresetKey */
/** @typedef {{ -readonly [K in keyof typeof OPTIONS]: (typeof OPTIONS)[K][number] }} OptionValues */
/**
 * Preset lists are finite, while numeric settings can also take validated custom values.
 * @typedef {Omit<OptionValues, "keySignature" | TestNumberKey> & Record<TestNumberKey, number> & {
 *   keySignature: import("./music.js").KeySpec, paceCaretNpm: number,
 *   leftNotes: number, rightNotes: number, handBalance: number,
 *   theme: keyof typeof THEMES | "custom", customTheme: ThemeColors,
 * } & Record<PresetKey, readonly number[]>} Settings
 */
/** @typedef {keyof Settings} SettingKey */
/** @typedef {{ [K in SettingKey]: [key: K, value: Settings[K]] }[SettingKey]} SettingChange */
/** @typedef {(...change: SettingChange) => void} SettingsListener */
/** @typedef {(value: unknown) => boolean} SettingValidator */

/** "#abc" / "#aabbccdd" -> "#aabbcc" (color inputs and custom themes use 6-digit hex).
 * @param {string} hex
 */
const toHex6 = (hex) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex.slice(0, 7));
/** @param {ThemeColors} theme */
export function pickColors(theme) {
  return /** @type {ThemeColors} */ (Object.fromEntries(CUSTOM_THEME_KEYS.map((k) => [k, toHex6(theme[k])])));
}

/** @type {[PresetKey, readonly number[]][]} */
const presetEntries = testNumbers.map(([, { presetsKey, presets }]) => [presetsKey, presets]);
const presetDefaults = /** @type {Record<PresetKey, readonly number[]>} */ (Object.fromEntries(presetEntries));

/** @type {Settings} */
export const DEFAULTS = {
  generation: "random",
  harmonyBatch: 4, leftNotes: 2, rightNotes: 1, handBalance: 100, chordNames: true,
  material: "generated",
  mode: "notes",
  pieceDifficulty: "all",
  pieceFavouritesOnly: false,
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
  pianoNoteNames: "octaves",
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
  ...presetDefaults,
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
const settingKeys = /** @type {SettingKey[]} */ (Object.keys(DEFAULTS));

const HEX = /^#[0-9a-f]{6}$/i;
/** @type {[TestNumberKey | PresetKey, SettingValidator][]} */
const testNumberValidators = testNumbers.flatMap(([key, { min, max, presetsKey, presets }]) => {
  /** @param {unknown} v */
  const isNumberInRange = (v) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
  return [
    [key, isNumberInRange],
    [presetsKey, (v) => Array.isArray(v) && v.length === presets.length && v.every(isNumberInRange)],
  ];
});
/** @param {unknown} v */
export function migrateHandSize(v) {
  if (Array.isArray(v) && v.length === 2 && v.every(Number.isInteger)
      && v[0] >= 1 && v[0] <= v[1] && v[1] <= 5) return (v[0] + v[1]) / 2;
  return v;
}
/** @param {unknown} v */
const validHandSize = (v) => typeof v === "number" && v >= 1 && v <= 5 && Number.isInteger(4 * v);
/** @type {Partial<Record<SettingKey, SettingValidator>>} */
const VALIDATORS = {
  ...Object.fromEntries(testNumberValidators),
  leftNotes: validHandSize, rightNotes: validHandSize,
  handBalance: (v) => typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= 100,
  theme: (v) => typeof v === "string" && (v === "custom" || Object.hasOwn(THEMES, v)),
  keySignature: isKeySpec,
  paceCaretNpm: (v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 400,
  customTheme: (v) => {
    if (!v || typeof v !== "object") return false;
    const colors = /** @type {Record<string, unknown>} */ (v);
    return CUSTOM_THEME_KEYS.every((k) => typeof colors[k] === "string" && HEX.test(colors[k]));
  },
};
/** @type {Partial<Record<SettingKey, readonly unknown[]>>} */
const optionValues = OPTIONS;

/**
 * @template {SettingKey} K
 * @param {K} key
 * @param {unknown} value
 * @returns {value is Settings[K]}
 */
function isValid(key, value) {
  const validate = VALIDATORS[key];
  return validate ? validate(value) : (optionValues[key]?.includes(value) ?? false);
}

/**
 * @param {Settings["mode"]} mode
 * @param {Pick<Settings, "mode" | "material" | "memory" | "memoryFlash">} values
 */
export function formatUnavailable(mode, values) {
  if (values.material !== "pieces" && mode === "attack" && isFlash(values)) return ATTACK_FLASH_REASON;
  return "";
}

/** @param {Settings} values */
export const testModes = (values) => OPTIONS.mode.filter((mode) => !formatUnavailable(mode, values));

function load() {
  const values = { ...DEFAULTS };
  try {
    const saved = /** @type {Record<string, unknown>} */ (JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"));
    /** @template {SettingKey} K @param {K} key */
    function restore(key) {
      if (key in saved && isValid(key, saved[key])) values[key] = saved[key];
    }
    for (const key of ["leftNotes", "rightNotes"]) {
      if (key in saved) saved[key] = migrateHandSize(saved[key]);
    }
    settingKeys.forEach(restore);
    // Convert the old attack cadence to its approximate share of individual pitches.
    if ("leftHand" in saved && !("leftNotes" in saved)) {
      const size = values.maxChordNotes;
      const densities = ["left", "right"].map((side) => {
        const style = saved[side + "Hand"];
        if (style !== "single" && style !== "chords" && style !== "mixed") return 1;
        const key = side === "left" ? "leftNotes" : "rightNotes";
        const spacing = saved[side + "Spacing"];
        const rate = spacing === "pattern" ? (side === "left" ? 0.5 : 0.75) : spacing === 2 || spacing === 4 ? 1 / spacing : 1;
        const chordFraction = style === "chords" ? 1 : style === "mixed" ? (side === "left" ? 0.5 : 0.35) : 0;
        values[key] = Math.round(4 * (1 + chordFraction * (size - 1))) / 4;
        return rate * (1 + chordFraction * (size - 1));
      });
      values.handBalance = Math.round(100 * (densities[1] - densities[0]) / (densities[0] + densities[1]));
    }
    if (saved.mode === "pieces") {
      values.material = "pieces";
      values.mode = "notes";
    }
    // Older saves kept an independent two-hand mix even when a solo clef was selected.
    const oldBalance = isValid("handBalance", saved.handBalance) || "leftHand" in saved ? values.handBalance : 0;
    values.handBalance = balanceForClef(values.clef, oldBalance);
    values.clef = clefForBalance(values.handBalance);
  } catch {
    // unreadable or blocked storage: fall back to defaults
  }
  return values;
}

/** @param {Settings} values */
function save(values) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // storage unavailable: settings last for this page view only
  }
}

let values = load();
/** @type {Set<SettingsListener>} */
const listeners = new Set();
let resetting = false;
/** @type {Set<SettingKey>} */
const pendingChanges = new Set();
let publishing = false;

/** @param {SettingKey} key */
function notifyChange(key) {
  const change = /** @type {SettingChange} */ ([key, values[key]]);
  for (const fn of listeners) fn(...change);
}

/** @param {SettingKey[]} keys */
function publish(keys) {
  for (const key of keys) pendingChanges.add(key);
  if (publishing) return;
  publishing = true;
  try {
    // A subscriber can restore a presentation profile before the other changes are delivered.
    for (const key of pendingChanges) {
      pendingChanges.delete(key);
      notifyChange(key);
    }
  } finally {
    publishing = false;
    pendingChanges.clear();
  }
}

export const settings = {
  /** @template {SettingKey} K @param {K} key */
  get: (key) => values[key],
  all: () => ({ ...values }),
  /** @template {SettingKey} K @param {K} key @param {Settings[NoInfer<K>]} value */
  set(key, value) {
    if (!isValid(key, value) || values[key] === value) return;
    if (key === "mode" && !testModes(values).some((mode) => mode === value)) return;
    const before = values;
    values = { ...values, [key]: value };
    if (key === "handBalance") values.clef = clefForBalance(values.handBalance);
    if (key === "clef") {
      const mix = before.clef === "grand" ? before.handBalance : 0;
      values.handBalance = balanceForClef(values.clef, mix);
    }
    // Attack suspends the saved Flash preference, so switching presentation keeps the format.
    if (value === true && PRESENTATION_KEYS.some((presentation) => presentation === key)) {
      for (const presentation of PRESENTATION_KEYS) values[presentation] = presentation === key;
    }
    save(values);
    // Announce the key that was set, then any it changed along with it.
    publish([key, ...settingKeys.filter((k) => k !== key && values[k] !== before[k])]);
  },
  reset() {
    const changed = settingKeys.filter((k) => values[k] !== DEFAULTS[k]);
    values = { ...DEFAULTS };
    save(values);
    resetting = true;
    try {
      changed.forEach(notifyChange);
    } finally {
      resetting = false;
    }
  },
  /** True while reset() is announcing its changes (so listeners don't react to them one by one). */
  isResetting: () => resetting,
  /** @param {SettingsListener} fn */
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
