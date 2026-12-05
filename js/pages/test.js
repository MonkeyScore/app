// Test page: config bar, staff lines with caret, input handling, live counter, results.
import { ATTACK_FLASH_REASON, MODE_LABELS, OPTIONS, TEST_NUMBERS, TEST_PRESET_KEYS, formatUnavailable, formatValueKey, isFlash, modeValue, settings, testModes } from "../settings.js";
import { presentationOf, setPresentation } from "../profiles.js";
import { keyName, midiOf, pitchFromDiatonic, staffRange } from "../music.js";
import { keyMenuItems } from "../key-menu.js";
import { renderAttackStaff } from "../attack-staff.js";
import { createPagedStaff, LINE_END_MS, LINE_HOLD_MS } from "../test-staff.js";
import { groupRange, groupSize, groupStart, startsGroup } from "../test-groups.js";
import { ATTACK_LIVES, createTestRun, hintsUsed } from "../test-run.js";
import { icon } from "../icons.js";
import { input } from "../input.js";
import { keyboardInput } from "../keyboard-input.js";
import { keyLights, midiStatus, onMidiChange } from "../midi.js";
import { createPiano } from "../piano.js";
import { renderResults } from "../results.js";
import { applyLevel, LEVELS, matchingLevel, rankStatus, restoreCustom } from "../levels.js";
import { LESSONS, continueLesson, lessonAfter, loadLessonProgress } from "../lessons.js";
import { drawLessonExample, renderLessonCatalog, renderLessonInfo, renderLessonResult } from "../lesson-ui.js";
import { tipAttr } from "../tooltip.js";
import { notify } from "../notify.js";
import { audio } from "../audio.js";
import { themeNames } from "../theme.js";
import { askNumber, isPaletteOpen, openShare } from "../palette.js";
import { closeMenu, isMenuOpen, openMenu } from "../menu.js";
import { valueLabel } from "../setting-defs.js";
import { debug } from "../debug.js";
import { matchingPieces, randomPiece } from "../pieces.js";
import { addPieceResult, openPieceSearch, pieceCredit } from "../piece-ui.js";
import { handLabel, openHandArrangement } from "../hand-arrangement.js";

const STAFF_SPACE = { small: 10, medium: 14, large: 18, xl: 22 }; // px at the base font size (16px)
/** Staff space in px: grows with the page's font size, which grows on big screens (style.css). */
const staffSpaceOf = (size) => (STAFF_SPACE[size] * parseFloat(getComputedStyle(document.documentElement).fontSize)) / 16;
const quickPicks = (s, key) => [...new Set(s[TEST_NUMBERS[key].presetsKey])].sort((a, b) => a - b);
// Attack mode: speed rises by this many notes per minute, every minute; three misses end the run.
const ATTACK_RAMP_NPM_PER_MIN = 20;
// After a miss: notes spring back this many slots from the line, then speed recovers gradually.
const ATTACK_BACKOFF_SLOTS = 4;
const ATTACK_SPRING_MS = 700;
const ATTACK_RECOVER_MS = 2500;
const spring = (p) => 1 - Math.exp(-6 * p) * Math.cos(10 * p); // damped spring, overshoots then settles
// How notes are presented: read them (default), memorize them (optionally from a timed flash preview),
// or hear them. Mutually exclusive.
const PRESENTATIONS = [
  ["default", "read", "note"],
  ["memory", "memory", "eyeOff"],
  ["ear", "ear", "ear"],
];
// Short labels for the test bar on phones (the selected one keeps its full name; style.css).
const SHORT_LABEL = { memory: "memo", complete: "full", attack: "attk" };
const barLabel = (label) =>
  SHORT_LABEL[label] ? `<span class="label-full">${label}</span><span class="label-short">${SHORT_LABEL[label]}</span>` : `<span>${label}</span>`;
const MODES = [
  ["notes", "note"],
  ["time", "clock"],
  ["attack", "bolt"],
  ["zen", "mountain"],
];
const DEFAULT_OCTAVE = { treble: 4, bass: 2, grand: 3 }; // octave of the Z key per clef
// Settings that need a new test vs. ones that only change how it looks.
const RESTART_KEYS = new Set([
  "material", "pieceDifficulty", "pieceFavouritesOnly",
  "mode", "notesCount", "timeLimit", "attackSpeed", "chords", "memory", "ear", "memoryFlash", "flashDuration",
  "clef", "keySignature", "accidentals", "ledgerLines", "maxChordNotes", "maxLeap", "chordStyle", "generation", "harmonyBatch", "leftNotes", "rightNotes", "handBalance",
  "chordWindow", "ignoreOctave", "fitRange", "memoryBatch", "earBatch", "chordPower", "paceCaret", "paceCaretNpm", "keyLights", "keyLightChannel",
]);
const REDRAW_KEYS = new Set(["noteSize", "caretStyle", "smoothCaret", "fontFamily", "staffLines", "noteNames", "chordNames", "barLines"]);

// Results-screen MIDI menu: white keys (any octave) act as buttons. Changes wait for C to restart.
const MENU_LOCKOUT_MS = 1000; // ignore trailing notes from the exercise
const cycle = (list, value) => list[(list.indexOf(value) + 1) % list.length];
const onOff = (v) => (v ? "on" : "off");
const MIDI_MENU = [
  { pc: 0, name: "C", label: () => "restart", run: () => restart() },
  { pc: 2, name: "D", label: (s) => `chords ${onOff(s.chords)}`, run: (s) => settings.set("chords", !s.chords) },
  { pc: 4, name: "E", label: (s) => `memory ${onOff(s.memory)}`, run: (s) => setPresentation(s.memory ? "default" : "memory") },
  { pc: 5, name: "F", label: (s) => `ear ${onOff(s.ear)}`, run: (s) => setPresentation(s.ear ? "default" : "ear") },
  { pc: 7, name: "G", label: (s) => `format: ${MODE_LABELS[s.mode]}`, run: (s) => settings.set("mode", cycle(testModes(s), s.mode)) },
  {
    pc: 9,
    name: "A",
    label: (s) => formatValueKey(s) ? `${s.mode === "attack" ? "speed" : "length"}: ${modeValue(s)}` : "length: -",
    run: (s) => {
      const key = formatValueKey(s);
      if (key) settings.set(key, cycle(quickPicks(s, key), s[key]));
    },
  },
  { pc: 11, name: "B", label: (s) => `clef: ${s.clef === "grand" ? "grand staff" : s.clef}`, run: (s) => settings.set("clef", cycle(["treble", "bass", "grand"], s.clef)) },
];

let root, els, view, piano, resizeObserver, cleanups;
/** @type {import("../test-run.js").TestRun | null} */
let test = null;
let resultChartObserver;
let resultsShownAt = 0;
let menuChange = false; // a settings change made from the MIDI menu keeps the results screen up
let activeLesson = null;
const COMPACT_PIANO = matchMedia("(max-width: 540px)");
const SHORT_SCREEN = matchMedia("(max-height: 500px)");
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");

export function mount(container, { lessons = false } = {}) {
  activeLesson = lessons ? continueLesson(loadLessonProgress()) : null;
  root = document.createElement("div");
  root.className = "test-page";
  root.innerHTML = `
    <div class="practice-controls"${lessons ? " hidden" : ""}><div class="config-bar" role="group" aria-label="Practice configuration">
      <div class="config-section" data-section="presentation" role="group" aria-label="Presentation"></div>
      <div class="config-section" data-section="options" role="group" aria-label="Practice options"></div>
    </div>
    <div class="flash-drawer" inert><div><div class="flash-controls" role="group" aria-label="Memory flash settings"></div></div></div></div>
    <div class="lesson-options" role="group" aria-label="Lesson options" hidden>
      <button class="meta-pick" data-lesson-action="browse" aria-haspopup="dialog"${tipAttr("Browse lessons")}><span></span>${icon("chevron")}</button>
      <button class="lesson-icon-button" data-lesson-action="info" aria-haspopup="dialog" aria-label="Lesson info"${tipAttr("Lesson info")}>${icon("info")}</button>
    </div>
    <div class="test-area">
      <div class="test-top"><div class="test-counter"></div><div class="test-meta"></div></div>
      <div class="staff-wrap" tabindex="-1"></div>
      <div class="input-hint"></div>
    </div>
    <div class="results" hidden></div>
    <section class="lesson-panel lesson-result" aria-labelledby="lesson-result-title" hidden></section>
    <div class="midi-menu" hidden></div>
    <div class="piano-wrap">
      <div class="lesson-piano-nav" hidden>
        <button class="button" data-lesson-action="octave-down">Octave down</button>
        <span></span>
        <button class="button" data-lesson-action="octave-up">Octave up</button>
      </div>
      <div class="piano-keys"></div>
    </div>
    <button class="restart-button" aria-label="restart test">${icon("restart")}</button>
    <dialog class="lesson-info" aria-labelledby="lesson-info-title"></dialog>
    <dialog class="lesson-catalog" aria-labelledby="lesson-catalog-title"></dialog>
    <dialog class="piece-search" aria-labelledby="piece-search-title"></dialog>
    <dialog class="hand-dialog" aria-label="Hands and clef"></dialog>`;
  container.appendChild(root);
  els = {
    config: root.querySelector(".config-bar"),
    drawer: root.querySelector(".flash-drawer"),
    flash: root.querySelector(".flash-controls"),
    configPresentation: root.querySelector('[data-section="presentation"]'),
    configMode: root.querySelector('[data-section="options"]'),
    area: root.querySelector(".test-area"),
    counter: root.querySelector(".test-counter"),
    meta: root.querySelector(".test-meta"),
    staff: root.querySelector(".staff-wrap"),
    hint: root.querySelector(".input-hint"),
    results: root.querySelector(".results"),
    lessonOptions: root.querySelector(".lesson-options"),
    lessonInfo: root.querySelector(".lesson-info"),
    lessonResult: root.querySelector(".lesson-result"),
    lessonCatalog: root.querySelector(".lesson-catalog"),
    pieceSearch: root.querySelector(".piece-search"),
    handDialog: root.querySelector(".hand-dialog"),
    menu: root.querySelector(".midi-menu"),
    piano: root.querySelector(".piano-wrap"),
    pianoKeys: root.querySelector(".piano-keys"),
    pianoNav: root.querySelector(".lesson-piano-nav"),
    restart: root.querySelector(".restart-button"),
  };

  els.config.parentElement.addEventListener("click", onConfigClick);
  els.config.addEventListener("scroll", layoutConfigBar);
  els.meta.addEventListener("click", onMetaClick);
  root.addEventListener("click", onLessonClick);
  for (const dialog of [els.lessonInfo, els.lessonCatalog, els.pieceSearch]) {
    dialog.addEventListener("keydown", (e) => e.stopPropagation());
  }
  els.restart.addEventListener("click", (e) => {
    e.currentTarget.blur();
    restart();
  });
  document.addEventListener("keydown", onKeyDown);
  window.addEventListener("monkeyscore:restart", restart);
  document.addEventListener("pointermove", exitFocusMode);
  resizeObserver = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (target === els.staff) draw();
      else if (target === els.lessonInfo) drawLessonInfo();
      else layoutConfigBar();
    }
  });
  resizeObserver.observe(els.staff);
  resizeObserver.observe(els.config);
  resizeObserver.observe(els.flash);
  resizeObserver.observe(els.configPresentation); // (their widths change as groups grow in or collapse)
  resizeObserver.observe(els.configMode);
  resizeObserver.observe(els.lessonInfo);

  keyboardInput.setOctave(DEFAULT_OCTAVE[settings.get("clef")]);
  keyboardInput.attach();
  const onScreenHeight = () => draw();
  const onPianoWidth = () => { if (test?.lesson) renderPiano(); };
  SHORT_SCREEN.addEventListener("change", onScreenHeight);
  COMPACT_PIANO.addEventListener("change", onPianoWidth);
  cleanups = [
    () => SHORT_SCREEN.removeEventListener("change", onScreenHeight),
    () => COMPACT_PIANO.removeEventListener("change", onPianoWidth),
    () => keyboardInput.detach(),
    input.subscribe(onInput),
    onMidiChange(() => {
      renderHint();
      renderMidiMenu();
    }),
    keyboardInput.onOctaveChange((octave) => {
      notify(`keyboard: z = C${octave}`, { duration: 1500 });
      renderHint();
      if (test?.lesson && COMPACT_PIANO.matches) renderPiano();
      else piano?.setLabels(pianoLabels());
    }),
    settings.subscribe(onSetting),
    debug.subscribe((on) => {
      if (!on) stopAutoplay();
      renderHint();
    }),
    () => stopAutoplay(),
  ];

  if (!lessons) renderConfig();
  renderPiano();
  restart();
}

export function unmount() {
  keyLights.clear();
  closeMenu();
  disposeRun();
  exitFocusMode();
  document.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("monkeyscore:restart", restart);
  document.removeEventListener("pointermove", exitFocusMode);
  resizeObserver.disconnect();
  resultChartObserver?.disconnect();
  cleanups.forEach((fn) => fn());
  piano?.destroy();
  piano = null;
  test = null;
  root.remove();
}

function onSetting(key) {
  if (key === "onScreenKeyboard") return renderPiano();
  if (key === "keyLabels") return piano?.setLabels(pianoLabels());
  if (key === "pianoNoteNames") return piano?.setNoteNames(settings.get("pianoNoteNames"));
  if (activeLesson) {
    if (key === "generation") return restart();
    if (REDRAW_KEYS.has(key)) {
      drawLessonInfo();
      draw();
    }
    return;
  }
  if (settings.get("material") === "generated") {
    if (key === "clef") keyboardInput.setOctave(DEFAULT_OCTAVE[settings.get("clef")]);
    if (key === "clef" || key === "ledgerLines") renderPiano();
  }
  if (RESTART_KEYS.has(key)) {
    renderConfig();
    if (menuChange) renderMidiMenu();
    else scheduleRestart();
  } else if (TEST_PRESET_KEYS.includes(key)) renderConfig();
  else if (REDRAW_KEYS.has(key)) draw();
}

// Several settings often change together (e.g. memory off + ear on): restart once, after the last.
let restartQueuedFor = null;
function scheduleRestart() {
  if (restartQueuedFor === root) return;
  const queuedPage = root;
  restartQueuedFor = queuedPage;
  queueMicrotask(() => {
    if (restartQueuedFor === queuedPage) restartQueuedFor = null;
    if (queuedPage.isConnected) startTest(test?.piece);
  });
}

const showingResults = () => !els.results.hidden || !els.lessonResult.hidden;
const practiceDialogOpen = () => els.lessonInfo.open || els.lessonCatalog.open || els.pieceSearch.open || els.handDialog.open;

function onKeyDown(e) {
  if (isMenuOpen() || isPaletteOpen() || practiceDialogOpen()) return;
  if (test?.lesson && (e.key === "Tab" || e.code === "Space" || e.target.closest("button"))) return;
  if (e.target.closest("button, a, select") && (e.key === "Tab" || e.code === "Space" || e.key === "Enter")) return;
  if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
    e.preventDefault();
    restart();
  } else if (e.code === "Space" && !e.repeat && !showingResults() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
    e.preventDefault();
    playCurrent();
  } else if (e.key === "Enter" && e.shiftKey && test?.engine?.state === "running" && test.cfg.mode === "zen") {
    e.preventDefault();
    finish(performance.now());
  } else if (debug.on && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
    // Debug cheat keys (none of these are note keys on the computer keyboard).
    const byCode = { Backslash: toggleAutoplay, Quote: toggleEarTempoTest }[e.code];
    const action = byCode ?? { Enter: () => cheat(true), Backspace: () => cheat(false) }[e.key];
    if (action && !e.repeat) {
      e.preventDefault();
      action();
    }
  }
}

// ---- lessons ----

function openLessonCatalog(anchor) {
  closeMenu();
  anchor.focus({ preventScroll: true });
  renderLessonCatalog(els.lessonCatalog, activeLesson);
  els.lessonCatalog.showModal();
}

function selectLesson(lesson) {
  closeMenu();
  if (els.lessonCatalog.open) els.lessonCatalog.close();
  activeLesson = lesson;
  restart();
  els.staff.focus({ preventScroll: true });
}

function drawLessonInfo() {
  if (els.lessonInfo.open) drawLessonExample(els.lessonInfo, test.lesson, staffSpaceOf(settings.get("noteSize")));
}

function onLessonClick(e) {
  const button = e.target.closest("[data-lesson-action], [data-lesson-pick]");
  if (!button) return;
  if (button.dataset.lessonPick) return selectLesson(LESSONS.find((lesson) => lesson.id === button.dataset.lessonPick));
  switch (button.dataset.lessonAction) {
    case "browse": return openLessonCatalog(button);
    case "close": return els.lessonCatalog.close();
    case "info":
      button.focus({ preventScroll: true });
      renderLessonInfo(els.lessonInfo, test.lesson);
      els.lessonInfo.showModal();
      drawLessonInfo();
      return;
    case "close-info": return els.lessonInfo.close();
    case "retry":
      restart();
      els.staff.focus({ preventScroll: true });
      return;
    case "octave-down": return keyboardInput.setOctave(lessonPianoOctave(test.lesson) - 1);
    case "octave-up": return keyboardInput.setOctave(lessonPianoOctave(test.lesson) + 1);
  }
}

// ---- debug cheats ----

const AUTOPLAY_MS = 700;
const AUTOPLAY_WRONG_RATE = 0.15;
let autoplayTimer = null;

/** Play the current note or chord (right) or a note that isn't in it (wrong), as if from MIDI. */
function cheat(right) {
  const engine = test?.engine;
  const item = engine?.items[engine.index];
  if (!item || engine.state === "done" || showingResults()) return;
  const targets = item.notes.map(midiOf);
  let wrong = targets[0] + 1;
  while (targets.includes(wrong)) wrong++;
  const midis = right ? targets : [wrong];
  for (const m of midis) input.noteOn(m, "debug");
  setTimeout(() => midis.forEach((m) => input.noteOff(m, "debug")), 120);
}

/** Autoplay: right notes every AUTOPLAY_MS, with the odd wrong one, until the test ends. */
function toggleAutoplay() {
  if (autoplayTimer) return stopAutoplay();
  autoplayTimer = setInterval(() => {
    if (showingResults() || !test?.engine || test.engine.state === "done") return stopAutoplay();
    cheat(Math.random() >= AUTOPLAY_WRONG_RATE);
  }, AUTOPLAY_MS);
  renderHint();
}

function stopAutoplay() {
  clearInterval(autoplayTimer);
  autoplayTimer = null;
  if (root) renderHint();
}

// ---- config bar ----



function numberLabel(key, value) {
  if (key === "timeLimit" || key === "flashDuration") return `${value / (TEST_NUMBERS[key].units ?? 1)}s`;
  if (key === "attackSpeed") return `${value} npm`;
  return String(value);
}

function renderConfig() {
  const s = settings.all();
  const button = (key, value, label, iconName, active, unavailable = "") =>
    `<button class="text-button${active ? " active" : ""}" data-key="${key}" data-value='${JSON.stringify(value)}'
      aria-pressed="${active}"${unavailable ? ' aria-disabled="true"' : ""} aria-label="${label}"${tipAttr(unavailable || label)}>${icon(iconName)}${barLabel(label)}</button>`;
  const numberPick = (key) => {
    const label = numberLabel(key, s[key]);
    const { title } = TEST_NUMBERS[key];
    return {
      id: key,
      html: `<button class="text-button active config-pick" data-action="number-pick" data-setting="${key}"
        aria-haspopup="menu" aria-expanded="false" aria-label="${title}: ${label}"${tipAttr(title)}><span>${label}</span>${icon("chevron")}</button>`,
    };
  };
  const current = presentationOf(s);
  const presentationButton = (value, label, iconName, active) =>
    `<button class="text-button${active ? " active" : ""}" data-action="presentation" data-value="${value}" aria-pressed="${active}" aria-label="${label}">${icon(iconName)}${barLabel(label)}</button>`;
  const presentationGroups = [
    {
      id: "presentation",
      html: PRESENTATIONS.map(([p, label, ic]) => presentationButton(p, label, ic, current === p)).join(""),
    },
  ];
  // How many notes at a time: memorized (memory) or heard in a row (ear).
  const flashGroups = [];
  if (current === "memory") {
    const flash = isFlash(s);
    const flashUnavailable = s.material !== "pieces" && s.mode === "attack";
    presentationGroups.push(numberPick("memoryBatch"));
    flashGroups.push({
      id: "memoryFlash",
      html: `<button class="text-button${flash ? " active" : ""}" role="switch" aria-label="flash" aria-checked="${flash}" data-key="memoryFlash" data-value="${!flash}"
        ${flashUnavailable ? 'aria-disabled="true"' : ""}${tipAttr(flashUnavailable ? ATTACK_FLASH_REASON : "flash preview")}>${icon("bolt")}<span>flash</span></button>`,
    });
    if (flash) flashGroups.push(numberPick("flashDuration"));
  } else if (current === "ear") {
    presentationGroups.push(numberPick("earBatch"));
  }
  const optionGroups = [];
  if (s.material === "pieces") {
    optionGroups.push({
      id: "piece-options",
      html: `<button class="text-button active" data-action="piece-difficulty" aria-haspopup="menu" aria-label="Difficulty: ${s.pieceDifficulty}"${tipAttr("Piece difficulty")}>${s.pieceDifficulty === "all" ? "all levels" : s.pieceDifficulty}${icon("chevron")}</button>
        <button class="text-button piece-heart" data-key="pieceFavouritesOnly" data-value="${!s.pieceFavouritesOnly}" aria-label="Favourites only" aria-pressed="${s.pieceFavouritesOnly}"${tipAttr("Favourites only")}>${icon("heart")}</button>
        <button class="text-button" data-action="piece-search" aria-label="Search pieces" aria-haspopup="dialog"${tipAttr("Search pieces")}>${icon("search")}</button>`,
    });
  } else {
    optionGroups.push({
      id: "modes",
      html: MODES.map(([mode, ic]) => button("mode", mode, MODE_LABELS[mode], ic, s.mode === mode, formatUnavailable(mode, s))).join(""),
    });
    const valueKey = formatValueKey(s);
    if (valueKey) optionGroups.push(numberPick(valueKey));
  }
  const animate = els.configPresentation.childElementCount > 0 && !REDUCED_MOTION.matches;
  syncGroups(els.configPresentation, presentationGroups, animate);
  syncGroups(els.configMode, optionGroups, animate);
  if (current === "memory") syncGroups(els.flash, flashGroups, false);
  els.drawer.inert = current !== "memory";
  els.drawer.classList.toggle("open", current === "memory");
  layoutConfigBar();
}

function layoutConfigBar() {
  const { config } = els;
  config.classList.remove("tight");
  if (SHORT_SCREEN.matches && config.scrollWidth > config.clientWidth + 1) config.classList.add("tight");
  const memory = config.querySelector('[data-value="memory"]');
  if (memory) {
    const left = memory.getBoundingClientRect().left - config.getBoundingClientRect().left;
    els.drawer.style.paddingLeft = `${Math.max(0, Math.min(left, config.clientWidth - els.flash.offsetWidth))}px`;
  }
  const sections = [...config.children];
  const bounds = sections.map((section) => section.getBoundingClientRect());
  for (let i = 1; i < sections.length; i++) {
    sections[i].classList.toggle("new-row", bounds[i].top >= bounds[i - 1].bottom - 0.5);
  }
}

const GROUP_MOTION = { duration: 260, easing: "cubic-bezier(0.3, 0, 0.2, 1)" };
const COLLAPSED_GROUP = { width: "0px", opacity: "0" };
const groupFrame = (el) => ({ width: `${el.getBoundingClientRect().width}px`, opacity: getComputedStyle(el).opacity });

/**
 * Each section supplies its current groups. Animate changes to their width and opacity so any
 * option added to or removed from a presentation follows the same transition.
 */
function syncGroups(container, groups, animate) {
  const live = new Map();
  const leaving = new Map();
  for (const el of container.children) (el.dataset.leaving ? leaving : live).set(el.dataset.group, el);
  const wanted = new Set(groups.map((g) => g.id));

  // Collapse groups that are no longer wanted (removed when done, or after a timeout as a fallback).
  for (const [id, el] of live) {
    if (wanted.has(id)) continue;
    if (!animate) {
      el.remove();
      continue;
    }
    const from = groupFrame(el);
    el.groupAnimation?.cancel();
    el.dataset.leaving = "1";
    el.inert = true;
    const collapse = el.animate([from, COLLAPSED_GROUP], { ...GROUP_MOTION, fill: "forwards" });
    el.groupAnimation = collapse;
    const remove = () => { if (el.groupAnimation === collapse) el.remove(); };
    collapse.finished.then(remove).catch(() => {});
    setTimeout(remove, GROUP_MOTION.duration + 100);
  }

  let prev = null;
  groups.forEach((g) => {
    const html = g.html;
    let el = live.get(g.id) ?? leaving.get(g.id);
    const returning = leaving.has(g.id);
    const changed = el?.dataset.html !== html;
    const from = animate && (changed || returning) ? (el ? groupFrame(el) : COLLAPSED_GROUP) : null;
    if (!el) {
      el = document.createElement("div");
      el.className = "group";
      el.dataset.group = g.id;
    }
    if (changed || returning) {
      el.groupAnimation?.cancel();
      el.groupAnimation = null;
    }
    if (returning) {
      el.inert = false;
      delete el.dataset.leaving;
    }
    if (changed) {
      el.innerHTML = html;
      el.dataset.html = html;
    }
    // Place after the previous group, leaving collapsing groups where they are.
    let after = prev ? prev.nextElementSibling : container.firstElementChild;
    while (after && after !== el && after.dataset.leaving) after = after.nextElementSibling;
    if (after !== el) container.insertBefore(el, after);
    if (from) {
      const to = groupFrame(el);
      if (from.width !== to.width || from.opacity !== to.opacity) el.groupAnimation = el.animate([from, to], GROUP_MOTION);
    }
    prev = el;
  });
}

/** Edit the current value and its quick picks in the same prompt. */
async function askTestNumber(key) {
  const { title, min, max, units = 1, step = 1, presetsKey } = TEST_NUMBERS[key];
  const r = await askNumber({
    title,
    value: settings.get(key) / units,
    min: min / units,
    max: max / units,
    step: step / units,
    decimals: Math.log10(units),
    presets: settings.get(presetsKey).map((v) => v / units),
  });
  if (!r) return;
  const presets = r.presets.map((v) => Math.round(v * units));
  const saved = settings.get(presetsKey);
  if (presets.some((v, i) => v !== saved[i])) settings.set(presetsKey, presets);
  settings.set(key, Math.round(r.value * units));
}

function openNumberPick(anchor) {
  const key = anchor.dataset.setting;
  const s = settings.all();
  const selected = s[key];
  const choices = [...new Set([...quickPicks(s, key), selected])].sort((a, b) => a - b);
  const restoreFocus = () => els.config.parentElement.querySelector(`[data-setting="${key}"]`)?.focus({ preventScroll: true });
  openMenu(anchor, [
    ...choices.map((value) => ({
      label: numberLabel(key, value),
      active: selected === value,
      run: () => {
        closeMenu();
        settings.set(key, value);
        restoreFocus();
      },
    })),
    { icon: "wrench", label: "Custom value and quick picks", tip: "Custom value and quick picks", run: async () => {
      closeMenu();
      await askTestNumber(key);
      restoreFocus();
    } },
  ], { keyboard: true, alignValue: anchor.querySelector("span") });
}

function onConfigClick(e) {
  const btn = e.target.closest("button");
  if (!btn || btn.disabled || btn.closest("[data-leaving]")) return;
  if (btn.getAttribute("aria-disabled") === "true") return notify(btn.dataset.tip);
  if (btn.dataset.action === "number-pick") return openNumberPick(btn);
  btn.blur();
  if (btn.dataset.action === "piece-difficulty") {
    return openMenu(btn, () => OPTIONS.pieceDifficulty.map((v) => ({
      label: v === "all" ? "all difficulties" : v, active: settings.get("pieceDifficulty") === v,
      run: () => { closeMenu(); settings.set("pieceDifficulty", v); },
    })));
  }
  if (btn.dataset.action === "piece-search") {
    closeMenu();
    return openPieceSearch(els.pieceSearch, btn, settings.all(), (piece) => {
      startTest(piece);
      els.staff.focus({ preventScroll: true });
    });
  }
  if (btn.dataset.key) settings.set(btn.dataset.key, JSON.parse(btn.dataset.value));
  else if (btn.dataset.action === "presentation") setPresentation(btn.dataset.value);
}

// ---- on-screen piano and input hint ----

function pianoRange(clef, ledgerLines) {
  const staves = clef === "grand" ? ["treble", "bass"] : [clef];
  const ds = staves.flatMap((s) => staffRange(s, ledgerLines));
  return [midiOf(pitchFromDiatonic(Math.min(...ds))) - 1, midiOf(pitchFromDiatonic(Math.max(...ds))) + 1];
}

const pianoLabels = () => (settings.get("keyLabels") ? keyboardInput.labels() : null);
const octaveOf = (midi) => Math.floor(midi / 12) - 1;
const lastPianoOctave = ({ low, high }) => Math.max(octaveOf(low), octaveOf(high) - 1);
const lessonPianoOctave = (run) => Math.max(octaveOf(run.low), Math.min(lastPianoOctave(run), keyboardInput.octave));

function renderPiano() {
  piano?.destroy();
  piano = null;
  const s = settings.all();
  const lesson = test?.lesson;
  els.piano.hidden = !s.onScreenKeyboard || showingResults();
  els.pianoNav.hidden = true;
  if (!s.onScreenKeyboard) return;

  let low, high;
  if (lesson) {
    const compact = COMPACT_PIANO.matches && lastPianoOctave(lesson) > octaveOf(lesson.low);
    const octave = compact ? lessonPianoOctave(lesson) : octaveOf(lesson.low);
    low = (octave + 1) * 12;
    high = Math.max(low + 12, lesson.high + 1);
    if (compact) {
      high = Math.min(high, low + 23);
      els.pianoNav.hidden = false;
      els.pianoNav.querySelector("span").textContent = `C${octave} and up`;
      els.pianoNav.querySelector('[data-lesson-action="octave-down"]').disabled = octave <= octaveOf(lesson.low);
      els.pianoNav.querySelector('[data-lesson-action="octave-up"]').disabled = octave >= lastPianoOctave(lesson);
    }
  } else if (test?.piece) {
    const pitches = test.piece.bars.flat().map((event) => event.midi);
    low = Math.min(...pitches);
    high = Math.max(...pitches);
  } else {
    [low, high] = pianoRange(s.clef, s.ledgerLines);
  }
  piano = createPiano(els.pianoKeys, {
    low,
    high,
    interactive: true,
    onDown: (midi) => input.noteOn(midi, "screen"),
    onUp: (midi) => input.noteOff(midi, "screen"),
  });
  piano.setLabels(pianoLabels());
  piano.setNoteNames(s.pianoNoteNames);
}

function renderHint() {
  const { status, devices } = midiStatus();
  const parts = [];
  if (status === "ready" && devices.length) parts.push(`${icon("plug")}<span>midi: ${devices.join(", ")}</span>`);
  parts.push(`${icon("keyboard")}<span><kbd>z</kbd> = C${keyboardInput.octave} · <kbd>↑</kbd> <kbd>↓</kbd> octave</span>`);
  if (test?.cfg.ear) parts.push(`<button class="text-button replay-button">${icon("ear")}<span><kbd>space</kbd> or pedal to replay</span></button>`);
  if (test?.cfg.mode === "zen") parts.push(`<span><kbd>shift</kbd> + <kbd>enter</kbd> to finish</span>`);
  if (debug.on)
    parts.push(
      `<span class="debug-hint">${icon("bug")}<span>debug: <kbd>enter</kbd> right · <kbd>backspace</kbd> wrong · <kbd>\\</kbd> autoplay ${autoplayTimer ? "on" : "off"}${
        test?.cfg.ear ? ` · <kbd>'</kbd> ear tempo test ${earTempoTest ? "on" : "off"}` : ""
      }</span></span>`,
    );
  if (debug.on && earTempoTest && test?.cfg.ear)
    parts.push(
      `<span class="debug-hint">${icon("ear")}<span>${earTempoSummary()}</span>${
        earTempoLog.length ? `<button class="text-button ear-log-copy">${icon("copy")}<span>copy log</span></button>` : ""
      }</span>`,
    );
  els.hint.innerHTML = parts.map((p) => `<span class="hint-part">${p}</span>`).join("");
  els.hint.querySelector(".ear-log-copy")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.blur();
    try {
      await navigator.clipboard.writeText(earTempoText());
      notify("ear tempo log copied", { duration: 1500 });
    } catch {
      console.log(earTempoText());
      notify("couldn't copy: the log is in the console", { type: "error" });
    }
  });
  els.hint.querySelector(".replay-button")?.addEventListener("click", (e) => {
    e.currentTarget.blur();
    playCurrent();
  });
}

// ---- sound: ear mode and replay ----

/** Stop a sequence being played (and one about to start): the player has started answering. */
function stopEarPlayback() {
  test.timers.cancel("ear-start");
  test.earSequence.clear();
}

/**
 * Ear mode keeps time like a musician counting in 4/4. The beat is your own tempo: the typical time
 * between notes you find in a row (recent ones, the lower median so one long think doesn't count; kept
 * for the page view, so a new test starts at your tempo). Groups play at that beat, and the next group
 * starts on a bar line counted from the start of the last playback, at least about a beat after your
 * last note: answer right away and it comes on the next bar, leave a rest and it waits for the one after.
 */
const EAR_BEAT_DEFAULT_MS = 650;
const EAR_BEAT_MIN_MS = 350;
const EAR_BEAT_MAX_MS = 1500;
const EAR_BAR_BEATS = 4;
const EAR_MIN_REST_BEATS = 0.5; // (not a whole beat: a slightly late last note shouldn't cost a bar)
const earGaps = []; // ms between notes found in a row, this page view

/** The player's typical time between notes found in a row (ms), or 0 before there's any. */
function earTypicalGap() {
  const gaps = earGaps.slice(-8).sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : 0; // (the lower middle one)
}

/** One beat (ms): your tempo, or a default until you've played a few notes. */
const earBeat = () => {
  const gap = earTypicalGap();
  return gap ? Math.min(EAR_BEAT_MAX_MS, Math.max(EAR_BEAT_MIN_MS, gap)) : EAR_BEAT_DEFAULT_MS;
};

/** Ms from now (your last note) to the next bar line after the last playback started. */
function earNextDelay() {
  const beat = earBeat();
  const now = performance.now();
  if (!test.earPlayStart) return beat;
  const meter = test.piece?.meter;
  const bar = (meter ? meter[0] * 4 / meter[1] : EAR_BAR_BEATS) * beat;
  const bars = Math.max(1, Math.ceil((now + EAR_MIN_REST_BEATS * beat - test.earPlayStart) / bar));
  return test.earPlayStart + bars * bar - now;
}

/**
 * Debug "ear tempo test": the next group doesn't play by itself; you ask for it (space / pedal / replay)
 * when you're ready, and each wait is logged next to what the automatic pause (earNextDelay) would have
 * been, with your beat and when you started answering. Lasts for this page view.
 */
let earTempoTest = false;
const earTempoLog = []; // { batch, beat, answer, group, wait, auto } in ms

function toggleEarTempoTest() {
  earTempoTest = !earTempoTest;
  if (test) test.earTempoPending = null;
  notify(`ear tempo test ${earTempoTest ? "on: space, pedal or replay plays the next group" : "off"}`, { duration: 2500 });
  renderHint();
}

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2 : 0;
};
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

const beats = (ms, beat) => `${(ms / beat).toFixed(1)} beats`;

function earTempoSummary() {
  if (!earTempoLog.length) return "ask for each next group when you're ready";
  const last = earTempoLog.at(-1);
  const inBeats = (key) => median(earTempoLog.map((e) => e[key] / e.beat)).toFixed(1);
  return `last: you ${secs(last.wait)} (${beats(last.wait, last.beat)}), auto ${secs(last.auto)} (${beats(last.auto, last.beat)}) · ${
    earTempoLog.length
  } waits: you ${inBeats("wait")} beats, auto ${inBeats("auto")} beats`;
}

/** One logged wait as a line of plain text. */
function earTempoLine(i) {
  const { batch, beat, answer, group, wait, auto } = earTempoLog[i];
  return `ear tempo #${i + 1}: batch ${batch} | beat ${secs(beat)} | answered ${answer === null ? "-" : `${secs(answer)} (${beats(answer, beat)})`} after playback | group took ${
    group ? `${secs(group)} (${beats(group, beat)})` : "-"
  } | waited ${secs(wait)} (${beats(wait, beat)}) | auto ${secs(auto)} (${beats(auto, beat)})`;
}

/** The whole log as plain text (one line per wait, then per batch size and overall), for the copy button. */
const earTempoText = () => {
  const batches = [...new Set(earTempoLog.map((e) => e.batch))].sort((a, b) => a - b);
  const perBatch = batches.map((b) => {
    const waits = earTempoLog.filter((e) => e.batch === b);
    const inBeats = (key) => median(waits.map((e) => e[key] / e.beat)).toFixed(1);
    return `batch ${b}: ${waits.length} waits | you ${inBeats("wait")} beats | auto ${inBeats("auto")} beats`;
  });
  return [...earTempoLog.map((_, i) => earTempoLine(i)), ...perBatch, earTempoSummary()].join("\n");
};

/** A group was finished: wait for the player to ask for the next one (tempo test). */
function holdEarForTest() {
  const done = performance.now();
  test.earTempoPending = {
    index: test.engine.index,
    done,
    auto: earNextDelay(),
    beat: earBeat(),
    batch: test.cfg.earBatch,
    answer: test.answerAfter ?? null, // last playback's last note to your first note
    group: test.groupStart ? done - test.groupStart : 0, // first to last note of the group just played
  };
}

/** The player asked for the next group: log how long they waited. */
function logEarWait() {
  const p = test.earTempoPending;
  test.earTempoPending = null;
  if (!p || p.index !== test.engine.index) return;
  const { index, done, ...rest } = p;
  const entry = { ...rest, wait: Math.round(performance.now() - done), auto: Math.round(p.auto), beat: Math.round(p.beat), group: Math.round(p.group) };
  earTempoLog.push(entry);
  console.log(earTempoLine(earTempoLog.length - 1)); // plain text, to copy from the console
  renderHint();
}

/** Play items [a, b) one after another, each for a moment; each note pulses on the staff as it sounds. */
function playSequence(a, b) {
  stopEarPlayback();
  audio.unlock();
  const { items } = test.engine;
  const beat = earBeat();
  test.earPlayStart = performance.now(); // (the bar the next group counts from)
  let offset = 0;
  for (let i = a; i < b; i++) {
    const rhythm = items[i].rhythm;
    const tick = beat / 4;
    const duration = rhythm ? (rhythm.grace ? 0.5 : rhythm.soundingTicks ?? rhythm.ticks) * tick * 0.94 / 1000 : 0.9;
    test.earPlayEnd = test.earPlayStart + offset;
    test.earSequence.timeout(i, () => {
      audio.play(items[i].notes.map(midiOf), duration);
      view?.pulse(i);
    }, offset);
    offset += rhythm ? (rhythm.grace ? 0.5 : (rhythm.advance ?? rhythm.ticks) + (rhythm.restAfter ?? 0)) * tick : beat;
  }
}

/**
 * Space, the replay button or the sustain pedal: in ear mode, replay the whole batch being heard;
 * otherwise play the current note or chord.
 */
function playCurrent() {
  if (test?.cfg.flash || test?.lesson) return false;
  const engine = test?.engine;
  const item = engine?.items[engine.index];
  if (!item || engine.state === "done") return false;
  if (test.cfg.ear && (test.cfg.earBatch > 1 || test.piece)) {
    if (test.earTempoPending) logEarWait();
    playSequence(...groupRange(engine.index, test.cfg, engine.items.length));
    return true;
  }
  audio.unlock();
  view?.pulse(engine.index);
  return audio.play(item.notes.map(midiOf));
}

/**
 * Ear mode: after a short pause, play the next batch ("batch", only when the current note starts one)
 * or just the current note ("current", e.g. after a miss in attack mode).
 */
function scheduleEarPlay(delay, what = "batch") {
  if (!test?.cfg.ear) return;
  test.timers.cancel("ear-start");
  const engine = test.engine;
  if (what === "batch" && !startsGroup(engine.index, test.cfg)) return; // mid-batch: keep going from memory
  test.timers.timeout("ear-start", () => {
    if (what === "current") {
      if (engine.items[engine.index]) playSequence(engine.index, engine.index + 1);
    } else playCurrent();
  }, delay);
}

// ---- memory flash ----

// Each batch shows for flashDuration (test.flashPreview), then hides until it's played. Between batches
// input waits (test.flashPause) while the finished batch holds ("advance"), fades out ("fade-out") and the
// caret goes back ("return"), then the next batch fades in ("enter"); "retry" waits out a wrong note's
// shake before the batch shows again. The clock stops while input waits.
const FLASH_CARET_MS = 140; // allow the staff's 120 ms caret transition to finish
const FLASH_FADE_MS = 400; // matches the staff's note opacity transition
const FLASH_RETRY_MS = 450; // the staff's error flash and shake

/** @param {import("../test-run.js").FlashPhase | null} phase */
function setFlashPause(phase) {
  test.flashPause = phase;
  if (phase) test.engine.pause(performance.now());
  else test.engine.resume(performance.now());
}

// Start the timer after the batch has had a frame to paint.
function flashBatch(fadeIn = false) {
  test.timers.cancel("flash");
  test.timers.cancel("flash-frame");
  setFlashPause(fadeIn ? "enter" : null);
  test.flashPreview = true;
  draw();
  test.timers.frame("flash-frame", () => {
    test.timers.frame("flash-frame", () => {
      setFlashPause(null);
      if (fadeIn) els.staff.querySelector("svg.staff")?.classList.remove("flash-faded");
      test.timers.timeout("flash", hideFlashNotes, test.cfg.flashDuration + (fadeIn ? FLASH_FADE_MS : 0));
    });
  });
}

function advanceFlashBatch() {
  setFlashPause("advance");
  test.timers.timeout("flash", () => {
    setFlashPause("fade-out");
    els.staff.querySelector("svg.staff")?.classList.add("flash-faded");
    test.timers.timeout("flash", () => {
      if (test.engine.state === "done") return showResults();
      setFlashPause("return");
      view?.resetFlashCaret();
      test.timers.timeout("flash", () => flashBatch(true), FLASH_CARET_MS);
    }, FLASH_FADE_MS);
  }, LINE_HOLD_MS);
}

function hideFlashNotes() {
  test.timers.cancel("flash-frame");
  test.timers.cancel("flash");
  test.flashPreview = false;
  els.staff.querySelector("svg.staff")?.classList.add("flash-answer");
}

// ---- key lights ----

/** Light the current note's keys ("current"), or only after a wrong note on it ("mistake"). */
function updateLights() {
  const engine = test?.engine;
  const mode = test?.cfg.keyLights;
  const item = engine?.items[engine.index];
  const show = item && !test.cfg.flash && engine.state !== "done" && !showingResults() && (mode === "current" || (mode === "mistake" && test.lightIndex === engine.index));
  if (!show) return keyLights.clear();
  if (keyLights.show(item.notes.map(midiOf))) test.hinted ||= mode === "mistake";
}

// ---- pace caret ----

/** Move the pace caret: the first note starts the clock (and is free), then `pace` notes per minute. */
function paceFrame() {
  const { engine, pace } = test;
  if (!pace || engine.state !== "running") return;
  view?.setGhost?.(1 + (engine.elapsed(performance.now()) / 60000) * pace);
  test.timers.frame("pace", paceFrame);
}

// ---- attack mode ----

/**
 * One animation frame: advance the track at the current speed (which rises over time) and charge a
 * life for each note that reaches the hit line unplayed. Positions are in staff spaces: item k's
 * notehead is at x0 + k * slot - distance on screen.
 */
function attackFrame(now) {
  const { attack: a, engine } = test;
  if (!a || engine.state !== "running" || !view?.attack) return;
  const dt = Math.min(0.1, (now - a.last) / 1000); // cap, so a background tab doesn't skip ahead
  a.last = now;
  a.npm = a.startNpm + ATTACK_RAMP_NPM_PER_MIN * ((performance.now() - engine.startTime) / 60000);
  a.peak = Math.max(a.peak, a.npm);
  const { x0, hitX, slot } = view.attack;
  const r = a.recover;

  if (r?.phase === "spring") {
    // After a miss: the notes spring back to the right...
    const p = Math.min(1, (now - r.start) / ATTACK_SPRING_MS);
    a.distance = r.from + (r.to - r.from) * spring(p);
    if (p >= 1) a.recover = { phase: "ramp", start: now };
  } else {
    // ...then start again slowly and speed back up to the current npm.
    const factor = r ? Math.min(1, ((now - r.start) / ATTACK_RECOVER_MS) ** 2) : 1;
    if (r && factor >= 1) a.recover = null;
    a.distance += (a.npm / 60) * slot * dt * factor;
    if (x0 + engine.index * slot - a.distance <= hitX && !onAttackMiss(now)) return;
  }
  view.scroll();
  renderCounter();
  test.timers.frame("attack", attackFrame);
}

/**
 * The current note reached the line: lose a life, mark it missed (it still has to be played) and
 * spring the notes back. Returns false when that was the last life.
 */
function onAttackMiss(now) {
  const { attack: a, engine } = test;
  const { x0, hitX, slot } = view.attack;
  const index = engine.index;
  engine.miss(performance.now());
  a.lives--;
  if (settings.get("errorSound")) audio.error();
  els.counter.classList.remove("lost");
  void els.counter.offsetWidth;
  els.counter.classList.add("lost");
  if (a.lives <= 0) {
    finish(performance.now());
    return false;
  }
  view.markMissed(index);
  if (test.cfg.memory) view.reveal(index); // a missed note must be played, so it can't stay hidden
  a.recover = { phase: "spring", start: now, from: a.distance, to: x0 + index * slot - (hitX + ATTACK_BACKOFF_SLOTS * slot) };
  scheduleEarPlay(200, "current");
  return true;
}

function disposeRun() {
  test?.dispose();
  view?.dispose?.();
  view = null;
}

function restart() {
  const s = settings.all();
  const changedTest = test && ((s.material !== "pieces" && (s.mode !== test.cfg.mode || modeValue(s) !== modeValue(test.cfg))) ||
    presentationOf(s) !== presentationOf(test.cfg));
  startTest(changedTest ? test.piece : null);
}

function startTest(selectedPiece = null) {
  if (els.lessonInfo.open) els.lessonInfo.close();
  if (els.pieceSearch.open) els.pieceSearch.close();
  const previousPiece = test?.piece;
  const wasPieces = test?.cfg.material === "pieces";
  resultChartObserver?.disconnect();
  resultChartObserver = null;
  disposeRun();
  exitFocusMode();
  const hadLesson = !!test?.lesson;
  if (hadLesson || activeLesson) stopAutoplay();
  if (settings.get("randomTheme")) {
    const names = themeNames().filter((n) => n !== settings.get("theme"));
    settings.set("theme", names[Math.floor(Math.random() * names.length)]);
  }
  const s = settings.all();
  let piece = null;
  if (!activeLesson && s.material === "pieces") {
    piece = selectedPiece && matchingPieces(s).includes(selectedPiece) ? selectedPiece : randomPiece(s, previousPiece?.id);
  }
  test = createTestRun(s, activeLesson, piece);
  const { cfg, lesson } = test;
  if (!test.attack) {
    view = createPagedStaff(els.staff, test, () => {
      const s = settings.all();
      const compactLesson = lesson && (cfg.clef === "grand" || COMPACT_PIANO.matches);
      return { settings: s, staffSpace: staffSpaceOf(s.noteSize), rowCount: cfg.flash || SHORT_SCREEN.matches || compactLesson ? 1 : s.staffLines };
    });
  }

  els.results.hidden = true;
  els.lessonResult.hidden = true;
  els.menu.hidden = true;
  els.area.hidden = false;
  els.lessonOptions.hidden = !lesson;
  els.restart.hidden = false;
  els.piano.hidden = !cfg.onScreenKeyboard;
  root.classList.toggle("lesson-active", !!lesson);
  if (lesson) keyboardInput.setOctave(octaveOf(lesson.low));
  else if (piece) keyboardInput.setOctave(octaveOf(Math.min(...piece.bars.flat().map((event) => event.midi))));
  else if (hadLesson || wasPieces) keyboardInput.setOctave(DEFAULT_OCTAVE[cfg.clef]);
  if (lesson || hadLesson || wasPieces || piece) renderPiano();
  renderMeta();
  root.classList.remove("running");
  renderCounter();
  renderHint();
  if (!test.engine.items.length) {
    els.staff.replaceChildren();
    els.piano.hidden = true;
    draw();
    updateLights();
    return;
  }
  if (cfg.flash) flashBatch();
  else draw();
  updateLights();
  scheduleEarPlay(500);
}

/** Tooltip of the "range" pick (max leap and ledger lines): the current values. */
const rangeTip = (cfg) => `range: leaps up to ${cfg.maxLeap === "any" ? "any size" : `${cfg.maxLeap === 7 ? "an" : "a"} ${valueLabel("maxLeap", cfg.maxLeap)}`}, ${cfg.ledgerLines || "no"} ledger line${cfg.ledgerLines === 1 ? "" : "s"}`;

/** Line above the staff: level, clef, key, chords, leaps and ledger lines, each a dropdown that changes the settings. */
function renderMeta() {
  const { cfg, fifths, minor, harmonic } = test;
  if (cfg.material === "pieces") {
    const p = test.piece;
    els.meta.innerHTML = p ? `<span class="piece-meta"><strong>${p.title}</strong> · ${p.composer}
      <small>${p.passage} · ${p.difficulty} · ${pieceCredit(p)}</small></span>` : "";
    return;
  }
  if (test.lesson) {
    els.lessonOptions.querySelector("span").textContent = test.lesson.lesson.title;
    els.meta.innerHTML = `<span class="lesson-detail">${keyName(fifths)}</span>`;
    return;
  }
  const clef = cfg.clef === "grand" ? "grand staff" : cfg.clef;
  const key = `${keyName(fifths, minor, harmonic)}${String(cfg.keySignature).startsWith("random") ? " (random)" : ""}${cfg.accidentals === "chromatic" ? ", chromatic" : ""}`;
  const rank = rankStatus(cfg, { hints: hintsUsed(test) });
  const levelLabel = rank.level ? rank.level.id : "custom";
  const picks = [
    {
      pick: "level",
      cls: rank.ranked ? "ranked" : "",
      tip: rank.ranked ? `ranked: ${rank.level.text}` : rank.level ? `practice: ${rank.reason}` : "practice: custom settings",
      html: `${rank.ranked ? icon("crown") : ""}${levelLabel}`,
    },
    cfg.generation === "harmony" ? { pick: "hands", html: handLabel[cfg.clef], tip: "Hands, clef and note balance" } : { pick: "clef", html: clef },
    { pick: "keySignature", html: key },
    ...(cfg.generation === "harmony" ? [] : [{ pick: "chords", html: cfg.chords ? "chords" : "single" }]),
    { pick: "range", tip: rangeTip(cfg), html: "range" },
  ];
  // Update the buttons in place when they're already there, so an open dropdown keeps its anchor.
  const existing = [...els.meta.querySelectorAll("[data-pick]")];
  if (existing.length === picks.length && existing.every((b, i) => b.dataset.pick === picks[i].pick)) {
    picks.forEach((p, i) => {
      const b = existing[i];
      b.className = `meta-pick${p.cls ? ` ${p.cls}` : ""}`;
      if (p.tip) b.dataset.tip = p.tip;
      if (b.innerHTML !== p.html) b.innerHTML = p.html;
    });
    return;
  }
  els.meta.innerHTML =
    picks.map((p) => `<button class="meta-pick${p.cls ? ` ${p.cls}` : ""}" data-pick="${p.pick}"${tipAttr(p.tip)}>${p.html}</button>`).join(" · ") +
    ` · <button class="meta-pick meta-share" data-action="share" aria-label="share settings"${tipAttr("share settings")}>${icon("share")}</button>`;
}

function onMetaClick(e) {
  if (e.target.closest('[data-action="share"]')) return openShare();
  const btn = e.target.closest("[data-pick]");
  if (!btn) return;
  const key = btn.dataset.pick;
  if (key === "hands") return openHandArrangement(els.handDialog);
  if (key === "level") {
    return openMenu(btn, () => {
      const current = matchingLevel(settings.all())?.id;
      return [
        { heading: "Ranked" },
        ...LEVELS.map((l) => ({ label: l.id, tip: l.text, active: current === l.id, run: () => applyLevel(l.id) })),
        { divider: true },
        { label: "custom", tip: "your own settings (practice)", active: !current, run: restoreCustom },
      ];
    });
  }
  if (key === "keySignature") {
    // the key, then diatonic / chromatic
    return openMenu(btn, () => [
      ...keyMenuItems(settings.get("keySignature"), (spec) => settings.set("keySignature", spec)),
      { divider: true },
      ...OPTIONS.accidentals.map((v) => ({ label: v, tip: v === "diatonic" ? "only notes in the key" : "also sharps, flats and naturals outside the key", active: settings.get("accidentals") === v, run: () => settings.set("accidentals", v) })),
    ]);
  }
  if (key === "range") {
    const column = (title, k, label) => ({ title, items: OPTIONS[k].map((v) => ({ label: label(v), active: settings.get(k) === v, run: () => settings.set(k, v) })) });
    return openMenu(btn, () => ({
      columns: [column("max leap", "maxLeap", (v) => valueLabel("maxLeap", v)), column("ledger lines", "ledgerLines", (v) => (v === 0 ? "none" : String(v)))],
    }));
  }
  if (key === "chords") {
    // Chord density, style and size are available in a side panel; any pick turns chords on.
    const pick = (k, v) => () => {
      settings.set(k, v);
      settings.set("chords", true);
    };
    return openMenu(btn, () => {
      const s = settings.all();
      const column = (title, k) => ({ title, items: OPTIONS[k].map((v) => ({ label: valueLabel(k, v), active: s.chords && s[k] === v, run: pick(k, v) })) });
      return [
        { label: "single notes", active: !s.chords, run: () => settings.set("chords", false) },
        { label: "chords", active: s.chords, sub: [column("density", "chordPower"), column("style", "chordStyle"), column("max notes", "maxChordNotes")] },
      ];
    });
  }
  openMenu(btn, () => OPTIONS[key].map((v) => ({ label: valueLabel(key, v), active: settings.get(key) === v, run: () => settings.set(key, v) })));
}

const EAR_REVEAL_AFTER = 3; // wrong notes before ear mode shows the note
const EAR_WRONG_DELAY_MS = 1100; // least pause after a wrong note before the group plays again
const EAR_ATTACK_NEXT_MS = 750; // attack mode: pause after a right note before the next one plays

/** @param {import("../input.js").PianoInputEvent} ev */
function onInput(ev) {
  if (ev.type === "control") {
    if (ev.name === "pedal" && !showingResults() && !practiceDialogOpen()) playCurrent();
    return;
  }
  if (ev.type === "off") {
    piano?.setPressed(ev.midi, false);
    return;
  }
  if (practiceDialogOpen()) return;
  piano?.setPressed(ev.midi, true);
  if (isPaletteOpen()) return;
  if (showingResults()) return onMenuNote(ev);
  const engine = test?.engine;
  if (!engine || engine.state === "done" || test.flashPause) return;
  if (test.flashPreview) hideFlashNotes();
  if (ev.source === "debug") test.cheated = true;

  const before = engine.index;
  const out = engine.noteOn(ev.midi, ev.source, ev.time, input.isHeld);
  if (!out) return;
  if (test.cfg.ear && !test.attack) stopEarPlayback(); // playing over the playback: stop it
  if (out.started) onStart();
  piano?.flash(ev.midi, out.correct ? "correct" : "error");
  if (!out.correct) onWrong(before);
  if (out.resolved) {
    if (engine.state === "done") test.complete();
    if (test.cfg.ear && !test.attack) {
      test.revealed.add(before); // found by ear: stays visible after a rewind
      // tempo: time since the previous note found in the same group
      const now = performance.now();
      if (!startsGroup(before, test.cfg) && test.lastFound) earGaps.push(now - test.lastFound);
      else {
        // first note of a group (for the tempo test's log)
        test.groupStart = now;
        test.answerAfter = test.earPlayEnd ? Math.max(0, now - test.earPlayEnd) : null;
      }
      test.lastFound = now;
    }
    view?.update(before);
    if (test.cfg.flash && (engine.state === "done" || startsGroup(engine.index, test.cfg))) {
      advanceFlashBatch();
      renderCounter();
      return;
    }
    updateLights();
    if (test.cfg.ear && engine.state !== "done") {
      if (earTempoTest && debug.on && !test.attack && startsGroup(engine.index, test.cfg)) holdEarForTest();
      else scheduleEarPlay(test.attack ? EAR_ATTACK_NEXT_MS : earNextDelay());
    }
  }
  renderCounter();
  // The result is saved at completion. Leave time for the last note's animation before showing it.
  if (engine.state === "done") test.timers.timeout("results", showResults, LINE_END_MS);
}

/**
 * Wrong note: shake the note. Memory and ear mode then go back to the start of the group, which has
 * to be played again in full: memory shows the group again until its first note is played; ear mode
 * replays the group, keeping the notes found so far visible (and reveals a note after a few wrong tries).
 * Attack mode can't go back (the notes keep coming), so a hidden note is just revealed.
 */
function onWrong(index) {
  const { cfg, engine } = test;
  if (settings.get("errorSound")) audio.error();
  view?.shakeItem(index);
  if (test.cfg.keyLights === "mistake") {
    test.lightIndex = index;
    updateLights();
  }
  const start = groupStart(index, groupSize(cfg));
  const rewindGroup = () => {
    if (start >= engine.index) return;
    const from = engine.index;
    engine.rewind(start);
    view?.rewind(from);
  };
  if (cfg.flash) {
    setFlashPause("retry");
    test.timers.timeout("flash", () => {
      engine.rewind(start);
      flashBatch();
      renderCounter();
    }, FLASH_RETRY_MS);
  } else if (cfg.ear) {
    const wrongs = (test.wrongs.get(index) ?? 0) + 1;
    test.wrongs.set(index, wrongs);
    if (wrongs >= EAR_REVEAL_AFTER) view?.reveal(index);
    if (test.attack) return scheduleEarPlay(EAR_WRONG_DELAY_MS, "current");
    rewindGroup();
    test.lastFound = 0;
    scheduleEarPlay(Math.max(EAR_WRONG_DELAY_MS, 2 * earBeat()));
  } else if (cfg.memory) {
    if (test.attack) return view?.reveal(index);
    rewindGroup();
  }
}

function onStart() {
  root.classList.add("running");
  if (!test.lesson) document.body.classList.add("focus-mode");
  view?.setBlink(false);
  if (test.attack) {
    test.attack.last = performance.now();
    test.timers.frame("attack", attackFrame);
  }
  if (test.pace) test.timers.frame("pace", paceFrame);
  test.timers.interval("counter", () => {
    if (test.cfg.mode === "time" && test.engine.elapsed(performance.now()) >= test.cfg.timeLimit * 1000) {
      finish(test.engine.startTime + test.cfg.timeLimit * 1000);
    } else renderCounter();
  }, 100);
}

function finish(at) {
  test.engine.finish(at);
  showResults();
}

function showResults() {
  const summary = test.complete();
  if (!summary || showingResults()) return;
  keyLights.clear();
  stopAutoplay();
  test.stopTimers();
  view?.dispose?.();
  exitFocusMode();
  root.classList.remove("running");
  const { cfg, fifths, minor, harmonic } = test;
  if (test.lesson) {
    const { clean, saved } = summary;
    els.area.hidden = true;
    els.piano.hidden = true;
    els.restart.hidden = true;
    els.lessonResult.hidden = false;
    renderLessonResult(els.lessonResult, test.lesson, clean, saved);
    els.lessonResult.querySelector("h1").focus({ preventScroll: true });
    resultsShownAt = performance.now();
    renderMidiMenu();
    return;
  }
  const { results, rank, isPb } = summary;
  debug.logPace(test.engine, results);
  els.area.hidden = true;
  els.piano.hidden = true;
  els.results.hidden = false;
  resultChartObserver = renderResults(els.results, results, { cfg, fifths, minor, harmonic, isPb, rank, note: test.cheated ? "debug run: not saved to stats" : "" });
  if (test.piece) addPieceResult(els.results, test.piece);
  resultsShownAt = performance.now();
  renderMidiMenu();
}

// ---- results-screen MIDI menu ----

function midiMenuEntries() {
  if (test?.piece) return MIDI_MENU.filter((entry) => [0, 4, 5].includes(entry.pc));
  if (!test?.lesson && test?.cfg.generation === "harmony") return MIDI_MENU.filter((entry) => entry.pc !== 2);
  if (!test?.lesson) return MIDI_MENU;
  const entries = [{ pc: 0, name: "C", label: () => "retry lesson", run: () => restart() }];
  const next = lessonAfter(test.lesson.lesson);
  if (next) entries.push({ pc: 7, name: "G", label: () => "next lesson", run: () => selectLesson(next) });
  return entries;
}

function renderMidiMenu() {
  const connected = midiStatus().devices.length > 0;
  els.menu.hidden = !showingResults() || !connected;
  if (els.menu.hidden) return;
  const s = settings.all();
  els.menu.innerHTML = `
    <div class="midi-menu-title">${icon("plug")}<span>midi controls · play any octave</span></div>
    <div class="midi-menu-keys">${midiMenuEntries().map(
      (m) => `<span class="midi-menu-key" data-pc="${m.pc}"><kbd>${m.name}</kbd><span>${m.label(s)}</span></span>`,
    ).join("")}</div>`;
}

/** @param {import("../input.js").NoteInputEvent} ev */
function onMenuNote(ev) {
  if (ev.source !== "midi" || performance.now() - resultsShownAt < MENU_LOCKOUT_MS) return;
  const entry = midiMenuEntries().find((m) => m.pc === ((ev.midi % 12) + 12) % 12);
  if (!entry) return;
  if (test.lesson || entry.pc === 0) return entry.run();
  menuChange = true;
  try {
    entry.run(settings.all());
  } finally {
    menuChange = false;
  }
  const key = els.menu.querySelector(`[data-pc="${entry.pc}"]`);
  key?.classList.remove("hit");
  void key?.offsetWidth;
  key?.classList.add("hit");
}

function renderCounter() {
  const engine = test?.engine;
  if (test?.attack && engine.state !== "done") {
    // Lives, notes cleared, current speed. Rebuilt only when it changes (this runs every frame).
    const a = test.attack;
    const cleared = engine.results.filter((r) => !r.missed).length;
    const hearts = Array.from({ length: ATTACK_LIVES }, (_, i) => `<span class="life${i < a.lives ? "" : " lost"}">${icon("heart")}</span>`).join("");
    const html = `<span class="lives">${hearts}</span><span>${cleared}</span><span class="speed">${Math.round(a.npm)} npm</span>`;
    if (els.counter.dataset.html !== html) {
      els.counter.innerHTML = html;
      els.counter.dataset.html = html;
    }
    return;
  }
  els.counter.dataset.html = "";
  if (!engine || (engine.state !== "running" && !test.lesson)) return void (els.counter.textContent = "");
  const { mode, timeLimit } = test.cfg;
  const main =
    mode === "notes" ? `${engine.index}/${engine.items.length}` : mode === "time" ? Math.max(0, Math.ceil(timeLimit - engine.elapsed(performance.now()) / 1000)) : engine.index;
  const html = `<span>${main}</span>${test.pace ? `<span class="speed">pace ${Math.round(test.pace)} npm</span>` : ""}`;
  if (els.counter.dataset.html !== html) {
    els.counter.innerHTML = html;
    els.counter.dataset.html = html;
  }
}

function exitFocusMode() {
  document.body.classList.remove("focus-mode");
}

function draw() {
  if (!test) return;
  if (!test.engine.items.length) {
    if (!els.staff.querySelector("[role=status]")) {
      const message = document.createElement("p");
      message.className = "test-range-empty";
      message.setAttribute("role", "status");
      // TODO: In Harmony mode, distinguish an empty note pool from playable notes that share no triad (e.g. B3/C4 in C major).
      message.textContent = test.cfg.material === "pieces"
        ? "No favourites at this difficulty. Choose another difficulty or turn off the heart filter. Save a piece with the heart on its results screen."
        : "No notes fit this key, clef, and MIDI range. Try another clef, more ledger lines, or turn off fit notes to keyboard.";
      els.staff.style.minHeight = "";
      els.staff.replaceChildren(message);
    }
    return;
  }
  if (!test.attack) return view.draw();
  if (!els.staff.clientWidth) return;
  const s = settings.all();
  els.staff.style.minHeight = "";
  // Start the scroll within the viewport even when it resized before the first note.
  if (test.engine.state === "idle") test.attack.distance = null;
  view = renderAttackStaff(els.staff, test, s, staffSpaceOf(s.noteSize));
}
