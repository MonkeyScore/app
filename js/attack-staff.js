import { renderStaff } from "./staff.js";
import { applyGroupVisibility, dividerEvery } from "./test-groups.js";

/** Attack mode view: one staff line whose notes scroll toward the hit line. */
export function renderAttackStaff(container, test, s, staffSpace) {
  const { engine, genOpts, attack: a } = test;
  const width = container.clientWidth;
  const W = width / staffSpace;
  const layout = { ...genOpts, chordNames: test.cfg.generation === "harmony" && s.chordNames, noteNames: s.noteNames, track: true };

  // Render the items visible at the current distance (plus a little either side).
  let handle, base, end;
  const render = () => {
    const probe = handle ?? renderStaff(container, { ...layout, items: [], width, staffSpace, caretStyle: s.caretStyle, smoothCaret: false });
    const { hitX, slot } = probe;
    const x0 = probe.noteX(0);
    if (a.distance === null) a.distance = x0 - (hitX + 0.35 * (W - hitX)); // first note starts a third of the way in
    base = Math.max(0, Math.floor((a.distance - (x0 - hitX)) / slot) - 1);
    end = Math.min(engine.items.length, base + Math.ceil((W - hitX) / slot) + 8);
    handle = renderStaff(container, { ...layout, items: engine.items.slice(base, end), indexOffset: base, barEvery: dividerEvery(s, test.cfg), width, staffSpace, caretStyle: s.caretStyle, smoothCaret: false });
    for (let k = base; k < end; k++) handle.setState(k - base, stateOf(k));
    handle.setCaret(engine.index - base);
    view.attack = { x0, hitX, slot };
    applyGroupVisibility(handle, base, end - base, test);
    view.scroll();
  };
  // A missed note that is still current shows red until it's played.
  const stateOf = (k) => (k === engine.index && engine.currentMissed ? "pending missed" : engine.states[k]);
  const view = {
    attack: null,
    scroll() {
      const { x0, hitX, slot } = view.attack;
      // Re-render once the window has drifted: new notes coming in, or old ones long gone.
      const neededEnd = Math.floor((a.distance + W - x0) / slot) + 2;
      const neededBase = Math.max(0, Math.floor((a.distance - (x0 - hitX)) / slot) - 1);
      if (neededEnd >= end && end < engine.items.length) return render();
      if (neededBase > base + 8 || neededBase < base) return render(); // < base: sprang back after a miss
      handle.setTrackOffset(base * slot - a.distance);
    },
    update(prevIndex) {
      if (engine.index >= end - 1) return render();
      if (prevIndex >= base && prevIndex < end) handle.setState(prevIndex - base, engine.states[prevIndex]);
      handle.setCaret(engine.index - base);
      applyGroupVisibility(handle, base, end - base, test);
    },
    shakeItem(index) {
      if (index >= base && index < end) handle.shakeItem(index - base);
    },
    reveal(index) {
      test.revealed.add(index);
      if (index >= base && index < end) handle.setHidden(index - base, false);
    },
    markMissed(index) {
      if (index >= base && index < end) handle.setState(index - base, stateOf(index));
    },
    pulse(index) {
      if (index >= base && index < end) handle.pulse(index - base);
    },
    setBlink(on) {
      handle?.setCaretBlink(on);
    },
  };
  render();
  view.setBlink(engine.state === "idle");
  return view;
}
