// @ts-check
// Input hub: every note source (MIDI, computer keyboard, on-screen piano) reports here.

/** @typedef {"midi" | "keyboard" | "screen" | "debug"} InputSource */
/** @typedef {{ type: "on" | "off", midi: number, source: InputSource, time: number }} NoteInputEvent */
/** @typedef {{ type: "control", name: string, source: InputSource, time: number }} ControlInputEvent */
/** @typedef {NoteInputEvent | ControlInputEvent} PianoInputEvent */
/** @type {Set<(event: PianoInputEvent) => void>} */
const listeners = new Set();
/** @type {Map<number, Set<InputSource>>} */
const held = new Map();

/** @param {NoteInputEvent["type"]} type @param {number} midi @param {InputSource} source */
function emit(type, midi, source) {
  const event = { type, midi, source, time: performance.now() };
  for (const fn of listeners) fn(event);
}

export const input = {
  /** @param {number} midi @param {InputSource} source */
  noteOn(midi, source) {
    const sources = held.get(midi) ?? new Set();
    sources.add(source);
    held.set(midi, sources);
    emit("on", midi, source);
  },
  /** @param {number} midi @param {InputSource} source */
  noteOff(midi, source) {
    const sources = held.get(midi);
    if (!sources?.delete(source)) return;
    if (!sources.size) held.delete(midi);
    emit("off", midi, source);
  },
  /** Non-note controls such as the sustain pedal.
   * @param {string} name
   * @param {InputSource} source
   */
  control(name, source) {
    /** @type {ControlInputEvent} */
    const event = { type: "control", name, source, time: performance.now() };
    for (const fn of listeners) fn(event);
  },
  /** @param {InputSource} source */
  releaseAll(source) {
    for (const [midi, sources] of [...held]) if (sources.has(source)) this.noteOff(midi, source);
  },
  /** @param {number} midi */
  isHeld: (midi) => held.has(midi),
  /** @param {(event: PianoInputEvent) => void} fn */
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
