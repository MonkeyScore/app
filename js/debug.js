// Debug mode: cheat keys on the test page for trying the app without finding the right notes.
// Turn it on from the command palette ("toggle debug mode") or by opening the page with ?debug
// (?debug=0 turns it off). The choice is remembered in this browser.

const STORAGE_KEY = "monkeyscore.debug";
const listeners = new Set();

function initial() {
  const param = new URLSearchParams(location.search).get("debug");
  if (param !== null) {
    const enabled = param !== "0" && param !== "false";
    store(enabled);
    return enabled;
  }
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function store(enabled) {
  try {
    if (enabled) localStorage.setItem(STORAGE_KEY, "1");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable: lasts for this page view
  }
}

let enabled = initial();

export const debug = {
  get on() {
    return enabled;
  },
  set(value) {
    if (value === enabled) return;
    enabled = value;
    store(value);
    listeners.forEach((fn) => fn(value));
  },
  toggle() {
    this.set(!enabled);
  },
  logPace(engine, results) {
    if (!enabled) return;
    const elapsedMs = (t) => Number((t - engine.startTime).toFixed(3));
    const samples = results.series.filter((p) => p.npm != null);
    const peak = samples.reduce((best, p) => !best || p.npm > best.npm ? p : best, null);
    console.info("MonkeyScore pace " + JSON.stringify({
      npm: results.npm, durationMs: results.durationMs, chordWindowMs: engine.opts.chordWindow,
      openingPresses: engine.presses.slice(0, 8).map((p) => ({ ms: elapsedMs(p.t), midi: p.midi, correct: p.correct })),
      openingTargets: engine.results.slice(0, 5).map((r) => ({
        ms: elapsedMs(r.t), notes: engine.items[r.index].notes.length, clean: r.clean, missed: r.missed,
      })),
      firstSample: samples[0] ?? null, peakSample: peak,
    }));
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
