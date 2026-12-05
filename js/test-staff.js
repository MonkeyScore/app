import { fitStaffSpace, lineCapacity, renderStaff, staffSlots } from "./staff.js";
import { applyGroupVisibility, dividerEvery, groupSize } from "./test-groups.js";

export const LINE_END_MS = 320;
export const LINE_HOLD_MS = 200;
const LINE_EASING = "cubic-bezier(0.3, 0, 0.2, 1)";
const HURRY_RATE = 4;
const FLASH_LEAVING = ["advance", "fade-out", "return"];
const FLASH_FADED = ["fade-out", "return", "enter"];

export function createPagedStaff(container, test, getLayout) {
  let transition = null;
  let view = null;
  let staffHeight = 0;

  function cancelTransition() {
    transition?.anims.forEach((animation) => animation.cancel());
    transition = null;
  }

  function draw({ enter = null, fast = false } = {}) {
    const shakes = transition?.shakes ?? [];
    cancelTransition();
    if (!container.clientWidth) return;
    const { settings: s, rowCount, staffSpace: preferredSpace } = getLayout();
    const { engine, genOpts, cfg } = test;
    let staffSpace = preferredSpace;
    const width = container.clientWidth;
    const layout = { ...genOpts, meter: test.piece?.meter, chordNames: cfg.generation === "harmony" && s.chordNames, noteNames: !test.lesson && s.noteNames };
    let capacity = cfg.flash ? cfg.memoryBatch : lineCapacity(width / staffSpace, layout);
    // Groups (memory batch, ear group) stay on one line when they fit, so a rewind to a group's start
    // doesn't go back a line.
    const group = groupSize(cfg);
    if (group > 1 && capacity >= group) capacity -= capacity % group;
    if (cfg.flash) staffSpace = fitStaffSpace(width, staffSpace, capacity + 1, layout);
    const pageOf = (i) => Math.floor(Math.min(i, engine.items.length - 1) / capacity);
    const leavingFlash = FLASH_LEAVING.includes(test.flashPause);
    const page = pageOf(leavingFlash ? engine.index - 1 : engine.index);
    const pageStart = page * capacity;

    // Line ranges [start, end) to show.
    const ranges = [];
    for (let l = 0; l < rowCount; l++) {
      const a = pageStart + l * capacity;
      if (a >= engine.items.length) break;
      ranges.push([a, Math.min(a + capacity, engine.items.length)]);
    }

    // Keep the staff area's height while lines change, so fewer rows near the end of a test
    // (the last line, a short last batch) don't make the page jump. A fresh draw measures again.
    if (enter === null) {
      container.style.minHeight = "";
      staffHeight = 0;
    }
    container.replaceChildren();
    const lines = ranges.map(([a, b]) => {
      const holder = document.createElement("div");
      holder.className = "staff-row";
      container.appendChild(holder);
      const items = engine.items.slice(a, b);
      const meter = a === 0 ? layout.meter : null;
      const rowSpace = test.piece ? fitStaffSpace(width, staffSpace, items.reduce((n, item) => n + staffSlots(item), 0), { ...layout, meter }) : staffSpace;
      const handle = renderStaff(holder, { ...layout, meter, items, indexOffset: a, barEvery: dividerEvery(s, cfg), width, staffSpace: rowSpace, caretStyle: s.caretStyle, smoothCaret: s.smoothCaret, fixedCaret: cfg.flash });
      handle.svg.classList.toggle("flash-answer", cfg.flash && !test.flashPreview);
      handle.svg.classList.toggle("flash-faded", FLASH_FADED.includes(test.flashPause));
      items.forEach((_, k) => handle.setState(k, engine.states[a + k]));
      return { handle, holder, startIndex: a, count: b - a };
    });
    staffHeight = Math.max(staffHeight, container.offsetHeight);
    container.style.minHeight = `${staffHeight}px`;

    // After a line change: fade in the rows that weren't on screen before.
    const entering = enter === null ? [] : lines.slice(enter);
    for (const { holder } of entering) {
      holder.animate([{ opacity: 0, transform: "translateY(1rem)" }, { opacity: 1, transform: "none" }], { duration: fast ? 120 : LINE_END_MS, easing: LINE_EASING });
    }

    const locate = (index) => {
      const line = lines.find((ln) => index >= ln.startIndex && index < ln.startIndex + ln.count);
      return line ? { line, k: index - line.startIndex } : null;
    };
    const placeCaret = (index) => {
      const cur = locate(index === engine.items.length ? index - 1 : index);
      lines.forEach((ln) => ln.handle.setCaret(ln === cur?.line ? index - ln.startIndex : -1));
    };
    if (leavingFlash) lines[0].handle.setCaret(test.flashPause === "return" ? 0 : lines[0].count);
    else placeCaret(engine.index);

    const applyHiding = () => {
      for (const { handle, startIndex, count } of lines) applyGroupVisibility(handle, startIndex, count, test);
    };
    applyHiding();

    // During a line change: speed it up. The redraw at its end shows the engine's current state.
    const hurry = () => {
      if (!transition) return false;
      if (!transition.fast) {
        transition.fast = true;
        transition.anims.forEach((a) => a.updatePlaybackRate(HURRY_RATE));
      }
      return true;
    };

    /**
     * Line change. If the next line is on screen, the caret moves to it while the rows slide up and the
     * finished line fades out. Otherwise (one staff line) the last note shows played with
     * the caret past it for a moment, then the line fades out and the next one fades in.
     */
    const changeLine = (prev) => {
      const next = locate(engine.index);
      let anims;
      if (next) {
        placeCaret(engine.index);
        const dy = lines[0].holder.offsetTop - next.line.holder.offsetTop;
        anims = lines.map((ln, i) =>
          ln.holder.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${dy}px)`, opacity: i === 0 ? 0 : 1 }], {
            duration: LINE_END_MS,
            easing: LINE_EASING,
            fill: "forwards",
          }),
        );
      } else {
        prev?.line.handle.setCaret(prev.k + 1);
        anims = lines.map((ln) =>
          ln.holder.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-1rem)", opacity: 0 }], {
            duration: LINE_END_MS,
            delay: LINE_HOLD_MS,
            easing: LINE_EASING,
            fill: "forwards",
          }),
        );
      }
      const t = { anims, fast: false, shakes: [] };
      transition = t;
      Promise.all(anims.map((a) => a.finished))
        .then(() => {
          if (transition !== t) return;
          // Rows that slid up are already in place; only rows new to the screen fade in.
          draw({ enter: next ? lines.length - 1 : 0, fast: t.fast });
          t.shakes.forEach((i) => view?.shakeItem(i));
        })
        .catch(() => {}); // cancelled by another draw
    };

    view = {
      update(prevIndex) {
        const prev = locate(prevIndex);
        prev?.line.handle.setState(prev.k, engine.states[prevIndex]);
        if (hurry()) {
          if (engine.index !== engine.items.length) return;
          return prev ? placeCaret(engine.index) : draw();
        }
        if (cfg.flash && !locate(engine.index)) return prev?.line.handle.setCaret(prev.k + 1);
        if (pageOf(engine.index) !== page && !cfg.flash) return changeLine(prev);
        placeCaret(engine.index);
        applyHiding();
      },
      resetFlashCaret() {
        lines[0].handle.setCaret(0);
      },
      shakeItem(index) {
        if (hurry()) return void transition.shakes.push(index);
        const loc = locate(index);
        loc?.line.handle.shakeItem(loc.k);
      },
      reveal(index) {
        test.revealed.add(index);
        if (hurry()) return;
        const loc = locate(index);
        loc?.line.handle.setHidden(loc.k, false);
      },
      /** After engine.rewind: items from the new current one up to `from` are pending again. */
      rewind(from) {
        if (hurry()) return;
        if (pageOf(engine.index) !== page) return draw();
        for (let i = engine.index; i <= from; i++) {
          const loc = locate(i);
          loc?.line.handle.setState(loc.k, engine.states[i]);
        }
        placeCaret(engine.index);
        applyHiding();
      },
      pulse(index) {
        if (transition) return;
        const loc = locate(index);
        loc?.line.handle.pulse(loc.k);
      },
      setBlink(on) {
        lines.forEach((ln) => ln.handle.setCaretBlink(on));
      },
      setGhost(pos) {
        for (const ln of lines) {
          const local = pos - ln.startIndex;
          ln.handle.setGhost(local >= 0 && local < ln.count ? local : null);
        }
      },
    };
    view.setBlink(engine.state === "idle");
    shakes.forEach((i) => view.shakeItem(i));
  }

  return {
    draw,
    dispose() {
      cancelTransition();
      view = null;
    },
    update: (index) => view?.update(index),
    shakeItem: (index) => view?.shakeItem(index),
    reveal: (index) => view?.reveal(index),
    rewind: (index) => view?.rewind(index),
    pulse: (index) => view?.pulse(index),
    setBlink: (on) => view?.setBlink(on),
    setGhost: (position) => view?.setGhost(position),
    resetFlashCaret: () => view?.resetFlashCaret(),
  };
}
