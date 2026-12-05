// Each presentation remembers its generated notation. Material, format and length are shared.
import { NOTATION_KEYS, PRESENTATION_KEYS, settings } from "./settings.js";

const STORAGE_KEY = "monkeyscore.profiles";

export const PROFILE_KEYS = [...NOTATION_KEYS, "handBalance"];

export const presentationOf = (s) => (s.ear ? "ear" : s.memory ? "memory" : "default");

/** Switch presentation in one step (settings.set turns the others off), so each switch loads one profile. */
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
    return saved && typeof saved === "object" ? saved : {};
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

function onChange(key, value) {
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
  if (PROFILE_KEYS.includes(key)) {
    profiles[current] = { ...profiles[current], [key]: value };
    save();
  }
}
