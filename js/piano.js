// Piano keyboard component, used as the on-screen input and as the results miss map.
import { pitchFromMidi, pitchName } from "./music.js";

const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (midi) => BLACK.has(((midi % 12) + 12) % 12);

/** Expand [low, high] outward so both ends are white keys. */
export function whiteRange(low, high) {
  while (isBlack(low)) low--;
  while (isBlack(high)) high++;
  return [low, high];
}

/**
 * opts: { low, high, interactive, onDown(midi), onUp(midi) }
 * Returns { el, keys: Map(midi -> element), setPressed, flash, setLabels, setNoteNames, destroy }
 */
export function createPiano(container, opts) {
  const [low, high] = whiteRange(opts.low, opts.high);
  const el = document.createElement("div");
  el.className = `piano${opts.interactive ? " interactive" : ""}`;
  const keys = new Map();
  const whites = [];
  for (let m = low; m <= high; m++) if (!isBlack(m)) whites.push(m);
  el.style.setProperty("--whites", whites.length);

  const labelsHtml = (midi) => {
    const octave = midi % 12 === 0;
    const name = opts.interactive || octave
      ? `<span class="key-name${octave ? " octave-name" : ""}">${pitchName(pitchFromMidi(midi))}</span>`
      : "";
    const shortcut = '<span class="key-label"></span>';
    return opts.interactive ? name + shortcut : shortcut + name;
  };

  whites.forEach((m) => {
    const key = document.createElement("div");
    key.className = "key white";
    key.dataset.midi = m;
    key.innerHTML = labelsHtml(m);
    el.appendChild(key);
    keys.set(m, key);
  });
  for (let m = low + 1; m < high; m++) {
    if (!isBlack(m)) continue;
    const key = document.createElement("div");
    key.className = "key black";
    key.dataset.midi = m;
    key.style.left = `${(whites.indexOf(m - 1) + 1) * (100 / whites.length)}%`;
    key.innerHTML = labelsHtml(m);
    el.appendChild(key);
    keys.set(m, key);
  }

  const pointers = new Map(); // pointerId -> midi
  const release = (e) => {
    const midi = pointers.get(e.pointerId);
    if (midi === undefined) return;
    pointers.delete(e.pointerId);
    opts.onUp?.(midi);
  };
  if (opts.interactive) {
    el.addEventListener("pointerdown", (e) => {
      const key = e.target.closest(".key");
      if (!key) return;
      e.preventDefault();
      const midi = Number(key.dataset.midi);
      pointers.set(e.pointerId, midi);
      opts.onDown?.(midi);
    });
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("pointerleave", release);
  }

  container.replaceChildren(el);

  return {
    el,
    keys,
    setPressed(midi, on) {
      keys.get(midi)?.classList.toggle("pressed", on);
    },
    flash(midi, kind) {
      const key = keys.get(midi);
      if (!key) return;
      key.classList.remove("flash-correct", "flash-error");
      void key.offsetWidth; // restart the animation
      key.classList.add(`flash-${kind}`);
    },
    setLabels(labels) {
      el.classList.toggle("show-key-labels", !!labels);
      for (const [midi, key] of keys) key.querySelector(".key-label").textContent = labels?.get(midi) ?? "";
    },
    setNoteNames(mode) {
      el.dataset.noteNames = mode;
    },
    destroy() {
      for (const midi of pointers.values()) opts.onUp?.(midi);
      pointers.clear();
      el.remove();
    },
  };
}

/** Paint each tested piano key by its miss rate. Use the original spelling when available. */
export function renderMissPiano(container, pitches, { padding = 2, minTint = 0.3, showPercentage = false } = {}) {
  if (!pitches.length) return;
  const midis = pitches.map((p) => p.midi);
  const { keys } = createPiano(container, { low: Math.min(...midis) - padding, high: Math.max(...midis) + padding, interactive: false });
  for (const { midi, pitch, attempts, misses } of pitches) {
    const key = keys.get(midi);
    const rate = attempts ? misses / attempts : 0;
    key.classList.add("tested");
    key.style.setProperty("--miss", rate ? minTint + (1 - minTint) * rate : 0);
    key.dataset.tip = `${pitchName(pitch ?? pitchFromMidi(midi))}: ${misses}/${attempts} missed${showPercentage ? ` (${Math.round(rate * 100)}%)` : ""}`;
  }
}
