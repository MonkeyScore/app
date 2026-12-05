// SVG staff renderer. All geometry is in staff spaces (distance between two staff lines);
// the SVG viewBox maps staff spaces to pixels.
import { GLYPHS } from "./data/glyphs.js";
import { CLEFS, diatonicOf, keyAlter, keySignature, midiOf, pitchFromMidi, STEP_NAMES } from "./music.js";

const NS = "http://www.w3.org/2000/svg";
// SMuFL engraving defaults (Bravura), in staff spaces.
const ENG = { staffLine: 0.13, ledger: 0.16, ledgerExt: 0.4, barline: 0.16 };
const HEAD = "noteheadWhole";
const HEAD_W = GLYPHS[HEAD].advance;
const ACC_ROOM = 1.6; // room left of the notehead for accidentals, inside the item's slot
const ACC_COL = 1.15; // horizontal step between accidental columns in a chord
const ACC_GLYPHS = {
  "-2": "accidentalDoubleFlat",
  "-1": "accidentalFlat",
  0: "accidentalNatural",
  1: "accidentalSharp",
  2: "accidentalDoubleSharp",
};

const ACC_SIGNS = { "-2": "𝄫", "-1": "♭", 0: "", 1: "♯", 2: "𝄪" };

const r = (v) => Math.round(v * 1000) / 1000;
let clipCounter = 0;

function el(name, attrs, parent) {
  const node = document.createElementNS(NS, name);
  for (const k in attrs) node.setAttribute(k, attrs[k]);
  parent?.appendChild(node);
  return node;
}

const glyph = (name, x, y, parent, cls) =>
  el("path", { d: GLYPHS[name].d, transform: `translate(${r(x)} ${r(y)})`, ...(cls && { class: cls }) }, parent);

const hline = (x1, x2, y, width, parent, cls) =>
  el("line", { x1: r(x1), x2: r(x2), y1: r(y), y2: r(y), "stroke-width": width, class: cls }, parent);

/** Vertical layout: top line y of each staff and total height, fixed per clef + ledger setting. */
export function staffGeometry({ clef, ledgerLines }) {
  const pad = Math.max(2.5, ledgerLines + 1.5);
  const tops = clef === "grand" ? { treble: pad, bass: pad + 4 + Math.max(6, 2 * ledgerLines + 1) } : { [clef]: pad };
  const lowest = Math.max(...Object.values(tops));
  return { tops, height: lowest + 4 + pad, grand: clef === "grand" };
}

/** Horizontal layout of everything before the first item. */
function headerLayout(geo, fifths, meter) {
  let x = 0.5;
  let brace = null;
  if (geo.grand) {
    const span = geo.tops.bass + 4 - geo.tops.treble;
    const sy = span / 4; // brace glyph is one em (4 staff spaces) tall
    const sx = sy * 0.7;
    brace = { x, sx, sy, bottom: geo.tops.bass + 4 };
    x += GLYPHS.brace.bbox[2] * sx + 0.35;
  }
  const lineStart = x;
  const clefX = lineStart + 0.7;
  const keyX = clefX + 2.8 + 0.6;
  const accName = fifths > 0 ? "accidentalSharp" : "accidentalFlat";
  const keyStep = GLYPHS[accName].advance + 0.12;
  const n = Math.abs(fifths);
  const meterX = keyX + n * keyStep + (n ? 0.8 : 0.2);
  const itemsStart = meterX + (meter ? 2.6 : 0);
  return { brace, lineStart, clefX, keyX, keyStep, accName, itemsStart, meterX };
}

// Note-name labels sit right of the noteheads, so they need extra room in each slot.
export const slotWidth = (chords, noteNames) => (chords ? 5.5 : 4.5) + (noteNames ? (chords ? 2 : 1.3) : 0);

// A written rest following a note occupies its own space but has no input index.
export const staffSlots = (item) => item.rhythm?.restAfter ? 1.65 : 1;

/** How many items fit in a line of the given width (in staff spaces). */
export function lineCapacity(widthUnits, { clef, ledgerLines, fifths, chords, noteNames, meter }) {
  const head = headerLayout(staffGeometry({ clef, ledgerLines }), fifths, meter);
  const free = widthUnits - head.itemsStart - ACC_ROOM - HEAD_W - 0.5;
  return Math.max(1, Math.floor(free / slotWidth(chords, noteNames)) + 1);
}

/** Keep a whole batch on one staff by shrinking its staff spaces when necessary. */
export function fitStaffSpace(width, staffSpace, count, { clef, ledgerLines, fifths, chords, noteNames, meter }) {
  const { itemsStart } = headerLayout(staffGeometry({ clef, ledgerLines }), fifths, meter);
  return Math.min(staffSpace, width / (itemsStart + count * slotWidth(chords, noteNames) + 0.5));
}

/**
 * Render a line of items into `container`.
 * opts: { clef, fifths, ledgerLines, chords, noteNames, items, width (px), staffSpace (px), caretStyle, smoothCaret,
 *         track (attack mode: scrolling, clipped items with a hit line) }
 * Returns a handle to update item states and the caret without re-rendering.
 */
export function renderStaff(container, opts) {
  const s = opts.staffSpace;
  const W = opts.width / s;
  const geo = staffGeometry(opts);
  if (opts.chordNames) {
    for (const staff of Object.keys(geo.tops)) geo.tops[staff] += 1.6;
    geo.height += 1.6;
  }
  const head = headerLayout(geo, opts.fifths, opts.meter);
  const slot = slotWidth(opts.chords, opts.noteNames);
  const yOf = (staff, d) => geo.tops[staff] + 4 - (d - CLEFS[staff].bottom) / 2;

  // "no-anim" until the first frame: items hidden right after rendering (ear/memory) start hidden
  // instead of fading out.
  const svg = el("svg", {
    class: "staff no-anim",
    viewBox: `0 0 ${r(W)} ${r(geo.height)}`,
    width: opts.width,
    height: Math.round(geo.height * s),
    "aria-hidden": "true",
  });

  // Staff furniture: lines, brace, barline, clefs, key signatures.
  const furniture = el("g", { class: "furniture" }, svg);
  const lineEnd = W - 0.3;
  for (const [staff, top] of Object.entries(geo.tops)) {
    for (let i = 0; i < 5; i++) hline(head.lineStart, lineEnd, top + i, ENG.staffLine, furniture, "staff-line");
    opts.meter?.forEach((digit, i) => {
      const name = `timeSig${digit}`;
      glyph(name, head.meterX + (1.9 - GLYPHS[name].advance) / 2, top + 1 + 2 * i, furniture, "time-signature");
    });
    const clef = CLEFS[staff];
    glyph(clef.glyph, head.clefX, yOf(staff, clef.glyphAt), furniture, "clef");
    keySignature(opts.fifths, staff).forEach((acc, i) =>
      glyph(head.accName, head.keyX + i * head.keyStep, yOf(staff, acc.d), furniture, "key-signature"),
    );
  }
  if (head.brace) {
    const b = head.brace;
    el("path", { d: GLYPHS.brace.d, transform: `translate(${r(b.x)} ${r(b.bottom)}) scale(${r(b.sx)} ${r(b.sy)})`, class: "brace" }, furniture);
    el("line", {
      x1: r(head.lineStart), x2: r(head.lineStart),
      y1: r(geo.tops.treble), y2: r(b.bottom),
      "stroke-width": ENG.barline, class: "barline",
    }, furniture);
  }

  // Attack mode: items and caret sit on a "track" that scrolls left, clipped at a hit line
  // just after the key signature (notes vanish into it).
  const hitX = head.itemsStart + 0.3;
  let parent = svg;
  let track = null;
  if (opts.track) {
    const clipId = `track-clip-${++clipCounter}`;
    el("rect", { x: r(hitX), y: 0, width: r(W - hitX), height: r(geo.height) }, el("clipPath", { id: clipId }, el("defs", {}, svg)));
    track = el("g", { class: "track" }, el("g", { "clip-path": `url(#${clipId})` }, svg));
    parent = track;
    const tops = Object.values(geo.tops);
    el("line", { x1: r(hitX), x2: r(hitX), y1: r(Math.min(...tops) - 1.5), y2: r(Math.max(...tops) + 5.5), class: "hit-line", "stroke-width": 0.2 }, svg);
  }

  // Items.
  const positions = [head.itemsStart];
  for (const item of opts.items) positions.push(positions.at(-1) + slot * staffSlots(item));
  const slotLeft = (k) => positions[k];

  // Divider lines every `barEvery` items (counted from the start of the test, so they stay put
  // across lines), just left of the item's accidental room. Grand staff: one line through both staves.
  if (opts.barEvery || opts.items[0]?.rhythm) {
    const tops = Object.values(geo.tops);
    const y1 = Math.min(...tops);
    const y2 = Math.max(...tops) + 4;
    const barline = (x, weight = ENG.barline) => el("line", { x1: r(x), x2: r(x), y1, y2, "stroke-width": weight, class: "barline divider" }, parent);
    opts.items.forEach((item, k) => {
      if (item.rhythm) {
        if (!item.barEnd) return;
        const x = Math.min(lineEnd, slotLeft(k + 1) - 0.25);
        const repeat = item.barEnd === "end-repeat";
        barline(x, repeat ? 0.44 : ENG.barline);
        if (item.barEnd === "double" || repeat) barline(x - (repeat ? 0.6 : 0.36));
        if (repeat) {
          for (const top of tops) {
            for (const dy of [1.5, 2.5]) el("circle", { cx: x - 1.04, cy: top + dy, r: 0.2, class: "repeat-dot" }, parent);
          }
        }
      } else if (k && ((opts.indexOffset ?? 0) + k) % opts.barEvery === 0) barline(slotLeft(k) - 0.3);
    });
  }
  const beams = layoutBeams(opts.items, positions);
  const itemNodes = opts.items.map((item, k) => {
    const g = el("g", { class: "item pending", "data-index": k, "data-midi": item.notes.map(midiOf).join(" ") }, parent);
    const x = slotLeft(k) + ACC_ROOM;
    if (opts.chordNames && item.chordName && (item.batchStart || k === 0)) {
      el("text", { x, y: 1.3, "font-size": 1.2 }, g).textContent = item.chordName;
    }
    if (item.bassCount && item.bassCount < item.notes.length) {
      drawItem(g, { staff: "bass", notes: item.notes.slice(0, item.bassCount) }, x, (d) => yOf("bass", d), opts.fifths, opts.noteNames);
      drawItem(g, { staff: "treble", notes: item.notes.slice(item.bassCount) }, x, (d) => yOf("treble", d), opts.fifths, opts.noteNames);
    } else drawItem(g, item, x, (d) => yOf(item.staff, d), opts.fifths, opts.noteNames, beams[k]);
    const rhythm = item.rhythm;
    if (rhythm) {
      const drawRest = (staff, ticks, rx, offset = 0) => glyph(ticks === 1 ? "rest16th" : "rest8th", rx, geo.tops[staff] + 2 + offset, g, "rest");
      if (rhythm.restAfter) drawRest(item.staff, rhythm.restAfter, x + slot * 0.8);
      for (const rest of rhythm.rests ?? []) drawRest(rest.staff, rest.ticks, x, rest.offset);
      // A tied continuation sounds from its original attack. Draw it alongside the
      // treble note at this beat, without adding a second bass input target.
      if (rhythm.continuation != null) {
        const continuation = { staff: "bass", notes: [pitchFromMidi(rhythm.continuation)], rhythm: { ticks: 4, stem: "Up", accidental: false } };
        drawItem(g, continuation, x, (d) => yOf("bass", d), opts.fifths, false);
      }
      if (rhythm.tieTo || (rhythm.continuation != null && k < 3)) {
        const from = rhythm.tieTo ? x + 0.6 : head.itemsStart;
        const to = rhythm.tieTo ? Math.min(lineEnd, (positions[k + rhythm.tieTo] ?? lineEnd) + ACC_ROOM + 0.3) : x + 0.3;
        const pitch = rhythm.tieTo ? item.notes[0] : pitchFromMidi(rhythm.continuation);
        const y = yOf("bass", diatonicOf(pitch)) + 0.65;
        if (to > from) el("path", { class: "tie", d: `M${from} ${y} Q${(from + to) / 2} ${y + 1.3} ${to} ${y} Q${(from + to) / 2} ${y + 1.65} ${from} ${y}Z` }, g);
      }
    }
    return g;
  });

  // Pace caret: a faint line moving at a target speed (hidden until placed).
  const ghost = el("g", { class: "ghost-caret", style: "display:none" }, parent);
  el("rect", { x: -0.1, y: -1, width: 0.2, height: 6 + (geo.grand ? geo.tops.bass - geo.tops.treble : 0), rx: 0.1 }, ghost);

  // Caret, positioned by a CSS transform so it can animate between items.
  const caret = el("g", { class: `caret caret-${opts.caretStyle}${opts.smoothCaret ? " smooth" : ""}` }, parent);
  // Grand staff: the caret (and pace caret) spans both staves, from the treble's top line.
  const span = geo.grand ? geo.tops.bass - geo.tops.treble : 0;
  const caretTop = (item) => (geo.grand ? geo.tops.treble : geo.tops[item.staff]);
  const shape = drawCaret(caret, opts.caretStyle, slot, opts.ledgerLines, span);
  // Stretch the caret over notes beyond the staff (ledger lines), so it always covers the item.
  const fitCaret = (item) => {
    if (!shape || opts.fixedCaret) return;
    const ys = item.notes.map((p, i) => yOf(i < item.bassCount ? "bass" : item.staff, diatonicOf(p)) - caretTop(item));
    if (shape.underline) {
      shape.rect.style.y = `${r(Math.max(shape.y, Math.max(...ys) + 1.1))}px`;
      return;
    }
    const top = Math.min(shape.y, Math.min(...ys) - 0.5 - shape.pad);
    const bottom = Math.max(shape.y + shape.height, Math.max(...ys) + 0.5 + shape.pad);
    shape.rect.style.y = `${r(top)}px`;
    shape.rect.style.height = `${r(bottom - top)}px`;
  };
  caret.style.display = "none";
  let caretShown = false;

  container.replaceChildren(svg);
  requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.remove("no-anim")));

  return {
    svg,
    count: opts.items.length,
    // Track geometry (attack mode): item k's notehead is at noteX(k) + offset on screen.
    hitX,
    slot,
    noteX: (k) => slotLeft(k) + ACC_ROOM,
    setTrackOffset(dx) {
      track?.setAttribute("transform", `translate(${r(dx)} 0)`);
    },
    setState(k, state) {
      itemNodes[k]?.setAttribute("class", `item ${state}`);
    },
    /** Memory mode: hide (fade out) or show an item. */
    setHidden(k, hidden) {
      itemNodes[k]?.classList.toggle("hidden", hidden);
    },
    /** Caret before item k; k = items.length puts it just after the last item; -1 hides it. */
    setCaret(k) {
      const afterLast = k === opts.items.length;
      const item = opts.items[afterLast ? k - 1 : k];
      if (!item) {
        caret.style.display = "none";
        caretShown = false;
        return;
      }
      const x = afterLast ? Math.min(slotLeft(k), lineEnd - (shape?.x ?? 0) - 0.2) : slotLeft(k);
      const transform = `translate(${r(x)}px, ${r(caretTop(item))}px)`;
      fitCaret(item);
      if (caretShown) {
        caret.style.transform = transform;
        return;
      }
      // Appearing (new line, new render): jump straight there instead of animating in from the corner.
      const nodes = [caret, shape?.rect].filter(Boolean);
      nodes.forEach((n) => (n.style.transition = "none"));
      caret.style.transform = transform;
      caret.style.display = "";
      void caret.getBoundingClientRect();
      nodes.forEach((n) => (n.style.transition = ""));
      caretShown = true;
    },
    /** Pace caret at a fractional item position (e.g. 3.5 = halfway through item 3); null hides it. */
    setGhost(pos) {
      if (pos == null || pos < 0 || pos >= opts.items.length) {
        ghost.style.display = "none";
        return;
      }
      const k = Math.floor(pos);
      ghost.style.display = "";
      ghost.style.transform = `translate(${r(slotLeft(k) + (pos - k) * (slotLeft(k + 1) - slotLeft(k)))}px, ${r(caretTop(opts.items[k]))}px)`;
    },
    /** Wrong note: shake the item and flash it red; it stays current. */
    shakeItem(k) {
      const g = itemNodes[k];
      if (!g) return;
      // The caret flashes too, so a wrong note shows even when the note itself is hidden.
      for (const node of [g, caret]) node.classList.remove("shake");
      void g.getBoundingClientRect(); // restart the animations
      for (const node of [g, caret]) node.classList.add("shake");
    },
    /** A short scale up and back, e.g. as the note sounds in ear mode. */
    pulse(k) {
      itemNodes[k]?.animate([{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
    },
    setCaretBlink(on) {
      caret.classList.toggle("blink", on);
    },
  };
}

// Caret shapes, drawn relative to (slot left, staff top line). span: extra height (grand staff: top of
// treble to top of bass), so the caret covers both staves.
function drawCaret(g, style, slot, ledgerLines, span = 0) {
  // Returns the shape's geometry so it can be fitted to an item and kept in view at the end.
  const shape = (attrs, pad, underline = false) => ({ rect: el("rect", attrs, g), x: attrs.x, y: attrs.y, height: attrs.height, pad, underline });
  if (style === "line") return shape({ x: -0.1, y: -1, width: 0.2, height: 6 + span, rx: 0.1 }, 0.3);
  if (style === "block") return shape({ x: 0.2, y: -1.5, width: slot - 0.4, height: 7 + span, rx: 0.4 }, 0.5);
  if (style === "outline") return shape({ x: 0.25, y: -1.45, width: slot - 0.5, height: 6.9 + span, rx: 0.4, "stroke-width": 0.14 }, 0.45);
  if (style === "underline")
    return shape({ x: ACC_ROOM - 0.2, y: span + 4 + ledgerLines + 1.1, width: HEAD_W + 0.4, height: 0.25, rx: 0.1 }, 0, true);
  return null;
}

function drawItem(g, item, nx, yOf, fifths, noteNames, beam) {
  const bottom = CLEFS[item.staff].bottom;
  const top = bottom + 8;
  const notes = item.notes.map((p) => ({ p, d: diatonicOf(p) })).sort((a, b) => a.d - b.d);

  // Seconds in a chord: every other note of a run of seconds moves to the right of the stem side.
  let prevD = -Infinity;
  let prevShift = false;
  for (const n of notes) {
    n.shift = n.d - prevD === 1 && !prevShift;
    prevShift = n.shift;
    prevD = n.d;
  }
  const anyShift = notes.some((n) => n.shift);

  // Ledger lines.
  const lo = notes[0].d;
  const hi = notes[notes.length - 1].d;
  const lx1 = nx - ENG.ledgerExt;
  const lx2 = nx + HEAD_W * (anyShift ? 2 : 1) + ENG.ledgerExt;
  for (let d = top + 2; d <= hi; d += 2) hline(lx1, lx2, yOf(d), ENG.ledger, g, "ledger");
  for (let d = bottom - 2; d >= lo; d -= 2) hline(lx1, lx2, yOf(d), ENG.ledger, g, "ledger");

  // Accidentals: placed top to bottom, each in the first column clear of others within 3 spaces.
  const withAcc = notes.filter((n) => item.rhythm ? item.rhythm.accidental : n.p.alter !== keyAlter(fifths, n.p.step));
  const columns = [];
  for (const n of [...withAcc].reverse()) {
    let c = 0;
    while (columns[c]?.some((d) => Math.abs(d - n.d) < 6)) c++;
    (columns[c] ||= []).push(n.d);
    const name = ACC_GLYPHS[n.p.alter];
    glyph(name, nx - 0.2 - GLYPHS[name].advance - c * ACC_COL, yOf(n.d), g, "accidental");
  }

  for (const n of notes) {
    const x = nx + (n.shift ? HEAD_W - 0.05 : 0);
    if (item.rhythm) drawRhythmicNote(g, x, yOf(n.d), n.d, bottom, item.rhythm, beam);
    else glyph(HEAD, x, yOf(n.d), g, "notehead");
  }

  // Note names (helper): right of the noteheads; a label a second above the previous one steps
  // further right so the two don't overlap.
  if (noteNames) {
    const labelX = nx + HEAD_W * (anyShift ? 2 : 1) + 0.25;
    let prevLabel = null;
    for (const n of notes) {
      const col = prevLabel && n.d - prevLabel.d < 2 && prevLabel.col === 0 ? 1 : 0;
      const label = el("text", { x: r(labelX + col * 1.1), y: r(yOf(n.d) + 0.33), class: "note-name" }, g);
      label.textContent = STEP_NAMES[n.p.step] + (ACC_SIGNS[n.p.alter] ?? "");
      prevLabel = { d: n.d, col };
    }
  }
}

// Split each beam at the midpoints between attacks. Hiding or colouring a note
// then affects its own part of the beam, including during Memory and Ear practice.
function layoutBeams(items, positions) {
  const beams = [];
  for (let first = 0; first < items.length; first++) {
    let last = first;
    while (last + 1 < items.length && items[last].rhythm?.beamToNext) last++;
    if (first === last) continue;
    const ds = items.slice(first, last + 1).map((item) => diatonicOf(item.notes[0]));
    const middle = CLEFS[items[first].staff].bottom + 4;
    const up = ds.reduce((sum, d) => sum + d, 0) / ds.length < middle;
    const extreme = up ? Math.max(...ds) : Math.min(...ds);
    for (let k = first; k <= last; k++) {
      const left = k > first ? (positions[k - 1] - positions[k]) / 2 : 0;
      const right = k < last ? (positions[k + 1] - positions[k]) / 2 : 0;
      const segments = [[left, right]];
      if (items[k].rhythm.ticks === 1) {
        const prev = k > first && items[k - 1].rhythm.ticks === 1;
        const next = k < last && items[k + 1].rhythm.ticks === 1;
        segments.push([prev ? left : !next && left ? -0.9 : 0, next ? right : !prev && !left ? 0.9 : 0]);
      }
      beams[k] = { up, tip: (ds[k - first] - extreme) / 2 + (up ? -3.3 : 3.3), segments };
    }
    first = last;
  }
  return beams;
}

function drawRhythmicNote(parent, x, y, position, bottom, rhythm, beam) {
  const { ticks, grace } = rhythm;
  const dotted = [3, 6, 12].includes(ticks);
  const base = dotted ? ticks * 2 / 3 : ticks;
  const head = base >= 16 ? HEAD : base >= 8 ? "noteheadHalf" : "noteheadBlack";
  const group = el("g", { transform: `translate(${r(x)} ${r(y)})${grace ? " scale(0.7)" : ""}` }, parent);
  glyph(head, 0, 0, group, "notehead");
  const w = GLYPHS[head].advance;
  if (dotted) el("circle", { cx: w + 0.45, cy: (position - bottom) % 2 === 0 ? -0.5 : 0, r: 0.19 }, group);
  if (base >= 16) return;
  const direction = rhythm.stem ?? (position >= bottom + 4 ? "Down" : "Up");
  const up = beam?.up ?? (direction === "Up");
  const sx = up ? w - 0.12 : 0;
  const tip = beam?.tip ?? (up ? -3.5 : 3.5);
  el("rect", { class: "stem", x: sx, y: up ? tip : 0.1, width: 0.12, height: Math.abs(tip) - 0.1 }, group);
  if (beam) {
    beam.segments.forEach(([left, right], i) => {
      const y = up ? tip + i * 0.75 : tip - 0.45 - i * 0.75;
      el("rect", { class: "beam", x: sx + left, y, width: right - left + 0.12, height: 0.45 }, group);
    });
  } else if (base <= 2) glyph(`flag${base === 1 ? "16th" : "8th"}${direction}`, sx, tip, group, "flag");
}
