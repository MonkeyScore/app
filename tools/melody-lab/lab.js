import { audio } from "../../js/audio.js";
import { KEYS, keyName, midiOf } from "../../js/music.js";
import { midiName } from "../../js/midi-range.js";
import { lineCapacity, renderStaff } from "../../js/staff.js";
import { ALGORITHMS, DEFAULT_WEIGHTS, describeTake, generateTake, legalNotes, resolveOptions } from "./generation.js";
import {
  CLARITY, ENDING_CONDITIONS, HAND_CONDITIONS, RATINGS, compareCoverage, makeBlindRound, makeEndingRound, makeHandRound,
  rateTrial, summarizeEndingRatings, summarizeHandRatings, summarizeRatings,
} from "./experiment.js";

const $ = (id) => document.getElementById(id);
const form = $("config");
const field = (name) => form.elements.namedItem(name);
const STORAGE_KEY = "monkeyscore.melodyLab.blind.v1";
const algorithms = Object.entries(ALGORITHMS);
const weightNames = {
  steps: "Stepwise motion", tone: "Tonal stability", resolution: "Tension and leap resolution",
  variety: "Pitch variety", contour: "Phrase contour", harmony: "Implied harmony", motif: "Motif development",
};
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const percent = (value) => `${(100 * value).toFixed(1)}%`;
const signed = (n) => n > 0 ? `+${n}` : String(n).replace("-", "−");
const keyLabel = (opts) => keyName(opts.fifths, opts.minor, opts.harmonic);
const rangeLabel = (opts) => opts.midiRange ? `${midiName(opts.midiRange[0])}–${midiName(opts.midiRange[1])}` : "No MIDI limit";
let view = "compare";
let currentStudy = null;
let playback = null;
let listened = false;
let storageAvailable = true;
let rounds = [];

try {
  rounds = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
  if (!Array.isArray(rounds)) rounds = [];
} catch {
  storageAvailable = false;
}

const takes = [...document.querySelectorAll(".take")].map((article) => ({
  article,
  algorithm: article.querySelector(".algorithm"),
  notation: article.querySelector(".notation"),
  stats: article.querySelector(".take-stats"),
  button: article.querySelector(".play"),
  items: [],
  nodes: [],
  current: -1,
}));

function status(id, message = "", error = false) {
  const element = $(id);
  element.textContent = message;
  element.hidden = !message;
  element.classList.toggle("error", error);
}

function readConfig() {
  if (!form.reportValidity()) return null;
  const val = (name) => field(name).value;
  const key = val("keySignature");
  const midiRange = field("fitRange").checked ? [+val("low"), +val("high")] : null;
  const leap = val("maxLeap");
  return {
    seed: +val("seed"),
    length: +val("length"),
    tempo: +val("tempo"),
    generation: {
      clef: val("clef"), keySignature: /^-?\d+$/.test(key) ? Number(key) : key,
      accidentals: val("accidentals"), ledgerLines: +val("ledgerLines"),
      maxLeap: leap === "Infinity" ? "any" : +leap, midiRange,
    },
    preferences: {
      batchSize: +val("batchSize"),
      candidates: +val("candidates"),
      weights: Object.fromEntries(Object.keys(DEFAULT_WEIGHTS).map((id) => [id, +val(id)])),
    },
  };
}

function updateRangeFields() {
  const enabled = field("fitRange").checked;
  $("midi-controls").hidden = !enabled;
  field("low").disabled = field("high").disabled = !enabled;
  const invalid = enabled && Number(field("low").value) > Number(field("high").value);
  field("high").setCustomValidity(invalid ? "The highest MIDI note must be at or above the lowest." : "");
}

function renderNotation(take) {
  const width = take.notation.clientWidth - 16;
  if (width < 30) return;
  take.notation.replaceChildren();
  take.nodes = [];
  if (!take.items.length) return;
  const staffSpace = 8.5;
  const capacity = lineCapacity(width / staffSpace, take.options);
  for (let offset = 0; offset < take.items.length; offset += capacity) {
    const row = document.createElement("div");
    take.notation.append(row);
    const items = take.items.slice(offset, offset + capacity);
    const staff = renderStaff(row, {
      ...take.options, items,
      width, staffSpace, caretStyle: "off", barEvery: take.batchSize, indexOffset: offset,
    });
    if (items[0].chordName) {
      const labels = document.createElement("div");
      labels.className = "chord-labels";
      items.forEach((item, index) => {
        if (index && !item.batchStart) return;
        const label = document.createElement("span");
        label.textContent = item.chordName;
        label.style.left = `${staff.noteX(index) * staffSpace}px`;
        labels.append(label);
      });
      row.prepend(labels);
    }
  }
  take.nodes = [...take.notation.querySelectorAll(".item")];
  take.nodes[take.current]?.classList.add("sounding");
}

function showNote(take, index) {
  take.nodes[take.current]?.classList.remove("sounding");
  take.current = index;
  take.nodes[index]?.classList.add("sounding");
}

function refreshTakes() {
  const config = readConfig();
  if (!config) return;
  stopPlayback();
  status("play-status");
  const options = resolveOptions(config.generation, config.seed);
  const hasNotes = Object.values(legalNotes(options)).some((notes) => notes.length);
  status("compare-error", hasNotes ? "" : "No playable notes. Widen the MIDI range or change the clef, key, or ledger lines.", !hasNotes);
  $("compare-description").textContent = `${keyLabel(options)} · Seed ${config.seed} · ${config.tempo} BPM`;
  for (const take of takes) {
    Object.assign(take, { options, tempo: config.tempo, batchSize: config.preferences.batchSize, items: [], current: -1 });
    try {
      if (hasNotes) take.items = generateTake(take.algorithm.value, config.length, options, config.seed, config.preferences);
    } catch (error) {
      status("compare-error", error.message, true);
    }
    take.button.disabled = !take.items.length;
    renderNotation(take);
    take.stats.replaceChildren();
    if (!take.items.length) {
      take.notation.removeAttribute("aria-label");
      continue;
    }
    const metrics = describeTake(take.items);
    const intervals = Object.values(metrics.intervals).reduce((a, b) => a + b, 0);
    const outside = options.midiRange ? take.items.filter(({ notes: [note] }) =>
      midiOf(note) < options.midiRange[0] || midiOf(note) > options.midiRange[1]).length : 0;
    const extra = outside ? `<span><strong>${outside}</strong> outside MIDI range</span>` : "";
    take.stats.innerHTML = `<span><strong>${metrics.pitches.length}</strong> distinct pitches</span>
      <span><strong>${intervals ? percent((metrics.intervals[1] ?? 0) / intervals) : "—"}</strong> steps</span>
      <span><strong>${metrics.repeats}</strong> repeats</span>${extra}`;
    take.notation.setAttribute("aria-label", `Notes: ${take.items.map(({ notes }) => midiName(midiOf(notes[0]))).join(", ")}`);
  }
}

function stopPlayback(complete = false) {
  if (!playback) return;
  const run = playback;
  playback = null;
  clearTimeout(run.timer);
  if (run.midi != null) audio.noteOff(run.midi);
  for (const midi of run.bass) audio.noteOff(midi);
  run.button.textContent = run.label;
  run.button.setAttribute("aria-label", run.playLabel);
  run.highlight(-1);
  if (complete) run.finished();
}

function play(items, tempo, button, statusId, highlight = () => {}, finished = () => {}) {
  if (playback?.button === button) {
    stopPlayback();
    status(statusId, "Playback stopped.");
    return;
  }
  if (!items.length) return;
  stopPlayback();
  status(statusId);
  const beat = 60000 / tempo;
  const start = performance.now();
  const run = { button, label: button.textContent, playLabel: button.getAttribute("aria-label") ?? button.textContent, highlight, finished, bass: [] };
  playback = run;
  button.textContent = "Stop";
  button.setAttribute("aria-label", "Stop playback");
  audio.unlock();

  function next(index) {
    if (index === items.length) {
      stopPlayback(true);
      status(statusId, "Playback finished.");
      return;
    }
    run.midi = midiOf(items[index].notes[0]);
    highlight(index);
    if (items[index].bassMidi) {
      for (const midi of run.bass) audio.noteOff(midi);
      run.bass = items[index].bassMidi;
      for (const midi of run.bass) audio.noteOn(midi, 0.48);
    }
    audio.noteOn(run.midi);
    run.timer = setTimeout(() => {
      audio.noteOff(run.midi);
      run.midi = null;
      run.timer = setTimeout(() => next(index + 1), 0.22 * beat);
    }, 0.78 * beat);
  }

  function waitForAudio() {
    if (audio.isRunning()) next(0);
    else if (performance.now() - start < 1600) run.timer = setTimeout(waitForAudio, 25);
    else {
      stopPlayback();
      status(statusId, "Audio could not start. Try playing the clip again.", true);
    }
  }
  waitForAudio();
}

const algorithmName = (id, name) => `<span class="key-color" data-series="${id}" aria-hidden="true"></span>${name}`;

function download(name, data) {
  const json = JSON.stringify(data, (_, value) => value === Infinity ? "any" : value, 2);
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderStudy(study) {
  const { options, seed, repetitions, pitches, possiblePositions } = study;
  const counts = study.algorithms;
  const algorithms = Object.entries(ALGORITHMS).filter(([id]) => counts[id]);
  const columns = counts.random.checkpoints.map(({ notes }) => `<th scope="col">${notes} notes</th>`).join("");
  const rows = algorithms.map(([id, name]) => `<tr><th scope="row">${algorithmName(id, name)}</th>${counts[id].checkpoints.map((sample) =>
    `<td>${percent(sample.pitches / pitches.length)} / ${percent(sample.positions / possiblePositions)}</td>`).join("")}
    <td>${percent(counts[id].checkpoints.at(-1).fullPitchRuns)}</td><td>${counts[id].outOfRange}</td></tr>`).join("");
  const max = Math.max(1, ...pitches.flatMap((midi) => algorithms.map(([id]) => counts[id].pitchCounts[midi])));
  const chart = pitches.map((midi) => {
    const label = midiName(midi);
    const bars = algorithms.map(([id, name]) => {
      const occurrences = counts[id].pitchCounts[midi];
      return `<span data-series="${id}" style="--height:${100 * occurrences / max}%" title="${name} · ${label} · ${occurrences} notes"></span>`;
    }).join("");
    const description = algorithms.map(([id, name]) => `${name} ${counts[id].pitchCounts[midi]}`).join(", ");
    return `<div class="pitch" role="img" aria-label="${label}, ${description}"><div class="pitch-bars">${bars}</div><span class="pitch-name">${label}</span></div>`;
  }).join("");
  $("study-result").innerHTML = `
    <section class="panel report">
      <div class="report-heading"><div><h3>Coverage per run</h3>
        <p>${keyLabel(options)} · Seed ${seed} · ${repetitions} runs per algorithm · ${rangeLabel(options)}</p></div>
        <button type="button" id="download-study">Download data</button></div>
      <div class="table-wrap"><table aria-label="Range coverage by generator">
        <thead><tr><th scope="col">Generator</th>${columns}<th scope="col">Full pitch range at 256</th><th scope="col">Outside MIDI range</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="table-note">Each pair is the average share of legal MIDI pitches / written staff positions reached in one run.
        Full range is the share of runs that reached all ${pitches.length} legal pitches. Outside range counts notes across all runs.</p>
    </section>
    <section class="panel report"><div class="report-heading"><div><h3>Visits by pitch</h3>
      <p>Total notes played at each legal MIDI pitch across all 256-note runs.</p></div></div>
      ${counts.batches ? "" : "<p>Chord batches need an in-key pitch in the selected range.</p>"}
      <div class="legend">${algorithms.map(([id, name]) => `<span>${algorithmName(id, name)}</span>`).join("")}</div>
      <div class="pitch-chart">${chart}</div></section>`;
  $("download-study").addEventListener("click", () => download(`melody-coverage-${seed}.json`, study));
  $("study-empty").hidden = true;
  $("study-result").hidden = false;
}

async function runStudy() {
  const config = readConfig();
  if (!config) return;
  const button = $("run-study");
  button.disabled = true;
  $("study-result").hidden = true;
  $("study-empty").hidden = true;
  status("study-status", "Running matched seeds…");
  try {
    currentStudy = await compareCoverage(config, config.seed, Number($("repetitions").value), async (done, total) => {
      status("study-status", `Running matched seeds… ${done} of ${total}`);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    renderStudy(currentStudy);
    status("study-status");
  } catch (error) {
    status("study-status", error.message, true);
    if (currentStudy) $("study-result").hidden = false;
    else $("study-empty").hidden = false;
  } finally {
    button.disabled = false;
  }
}

const activeRound = () => rounds.find((round) => round.trials.some((trial) => trial.rating == null));

function saveRounds() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rounds));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
}

function renderRatings() {
  const completed = rounds.filter((round) => !round.trials.some((trial) => trial.rating == null));
  const endings = completed.filter((round) => round.kind === "endings");
  const generators = completed.filter((round) => !round.kind);
  const hands = completed.filter((round) => round.kind === "hands");
  const handStats = summarizeHandRatings(hands);
  const handBox = $("hand-results");
  renderRatingReport(handBox, hands, handStats.conditions, {
    title: "Chord-change clarity", column: "Arrangement", labels: Object.entries(HAND_CONDITIONS),
    filename: "melody-two-hand-ratings.json", buttonLabel: "Download two-hand ratings", summary: handStats, ratingLabels: CLARITY,
  });
  if (hands.length) {
    const rows = Object.entries(handStats.byBatchSize).map(([size, s]) => `<tr><th scope="row">${size}</th>
      <td>${s.pairs}</td><td>${s.accompaniedHigher}</td><td>${s.tied}</td><td>${s.soloHigher}</td>
      <td>${signed(Number(s.meanDifference.toFixed(2)))}</td></tr>`).join("");
    handBox.insertAdjacentHTML("beforeend", `<h4>Matched pairs</h4><div class="table-wrap"><table><thead><tr>
      <th scope="col">Notes per batch</th><th scope="col">Pairs</th><th scope="col">Both hands clearer</th>
      <th scope="col">Ties</th><th scope="col">Solo clearer</th><th scope="col">Mean gain with bass</th>
      </tr></thead><tbody>${rows}</tbody></table></div>`);
  }
  renderRatingReport($("ending-results"), endings, summarizeEndingRatings(endings), {
    title: "Phrase completeness results",
    column: "Condition",
    labels: Object.entries(ENDING_CONDITIONS),
    filename: "melody-phrase-ratings.json",
    buttonLabel: "Download phrase ratings",
  });
  renderRatingReport($("rating-results"), generators, summarizeRatings(generators), {
    title: "Generator comparison results",
    column: "Generator",
    labels: algorithms.map(([id, name]) => [id, algorithmName(id, name)]),
    filename: "melody-blind-ratings.json",
    buttonLabel: "Download generator ratings",
  });
}

function renderRatingReport(box, completed, stats, { title, column, labels, filename, buttonLabel, summary = stats, ratingLabels }) {
  box.hidden = completed.length === 0;
  if (!completed.length) return;
  box.innerHTML = `<div class="report-heading"><div><h3>${title}</h3><p>${completed.length} completed ${completed.length === 1 ? "round" : "rounds"}</p></div>
    <button type="button">${buttonLabel}</button></div>
    <div class="table-wrap"><table aria-label="${title}"><thead><tr><th scope="col">${column}</th><th scope="col">Clips</th>
    <th scope="col">Mean</th>${RATINGS.map(({ value, label }, i) => `<th scope="col">${signed(value)} ${ratingLabels?.[i] ?? label}</th>`).join("")}</tr></thead>
    <tbody>${labels.map(([id, label]) => {
      const row = stats[id];
      const mean = row.mean === null ? "—" : (row.mean > 0 ? "+" : "") + row.mean.toFixed(2).replace("-", "−");
      return `<tr><th scope="row">${label}</th><td>${row.count}</td><td>${mean}</td>
        ${RATINGS.map(({ value }) => `<td>${row.distribution[value]}</td>`).join("")}</tr>`;
    }).join("")}</tbody></table></div>`;
  box.querySelector("button").addEventListener("click", () => download(filename, { rounds: completed, summary }));
}

function renderBlind({ advance = false, returnTo = "start-endings" } = {}) {
  const active = activeRound();
  $("settings").hidden = view === "blind" && Boolean(active);
  $("blind-intro").hidden = Boolean(active);
  $("blind-trial").hidden = !active;
  $("rating-results").hidden = true;
  $("ending-results").hidden = true;
  $("hand-results").hidden = true;
  if (!active) {
    renderRatings();
    if (advance) $(returnTo).focus();
    return;
  }
  $("rating-question").textContent = active.kind === "hands" ? "How clearly could you hear the chord changes?" : active.kind === "endings"
    ? "How complete did this phrase sound?"
    : "How musical was this clip?";
  const index = active.trials.findIndex((trial) => trial.rating == null);
  $("trial-count").textContent = `Clip ${index + 1} of ${active.trials.length}`;
  $("trial-progress").max = active.trials.length;
  $("trial-progress").value = index;
  $("rating-hint").hidden = listened;
  $("rating-buttons").querySelectorAll("button").forEach((button, index) => {
    button.disabled = !listened;
    button.querySelector("span").textContent = active.kind === "hands" ? CLARITY[index] : RATINGS[index].label;
  });
  if (advance) $("play-clip").focus();
}

function showView(next) {
  stopPlayback();
  status("play-status");
  status("blind-play-status");
  view = next;
  document.querySelectorAll("[data-view]").forEach((button) => {
    const selected = button.dataset.view === next;
    $(button.dataset.view).hidden = !selected;
    button.setAttribute("aria-pressed", String(selected));
  });
  $("settings").hidden = false;
  if (next === "blind") renderBlind();
}

for (const [label, specs] of [
  ["Random", [["random", "Any key"], ["random2", "Up to 2 sharps or flats"],
    ...Array.from({ length: 7 }, (_, i) => [`random#${i + 1}`, `Up to ${i + 1}♯`]),
    ...Array.from({ length: 7 }, (_, i) => [`randomb${i + 1}`, `Up to ${i + 1}♭`])]],
  ["Major", KEYS.map(({ fifths }) => [String(fifths), keyName(fifths)])],
  ["Natural minor", KEYS.map(({ fifths }) => [`min:${fifths}`, keyName(fifths, true)])],
  ["Harmonic minor", KEYS.map(({ fifths }) => [`hmin:${fifths}`, keyName(fifths, true, true)])],
]) {
  const group = document.createElement("optgroup");
  group.label = label;
  for (const [value, text] of specs) group.append(new Option(text, value));
  $("key").append(group);
}
$("key").value = "0";

$("weight-controls").innerHTML = Object.entries(DEFAULT_WEIGHTS).map(([id, weight]) =>
  `<label class="weight"><span>${weightNames[id]}<output id="weight-${id}">${weight.toFixed(1)}</output></span>
    <input name="${id}" type="range" min="0" max="2" step="0.1" value="${weight}" aria-label="${weightNames[id]}"></label>`).join("");

form.addEventListener("input", ({ target }) => {
  if (target.type === "range") $(`weight-${target.name}`).value = Number(target.value).toFixed(1);
  if (["fitRange", "low", "high"].includes(target.name)) updateRangeFields();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  refreshTakes();
});
$("reset-weights").addEventListener("click", () => {
  for (const [id, weight] of Object.entries(DEFAULT_WEIGHTS)) {
    field(id).value = weight;
    $(`weight-${id}`).value = weight.toFixed(1);
  }
  field("candidates").value = 4;
});
$("new-seed").addEventListener("click", () => {
  field("seed").value = newSeed();
  refreshTakes();
});

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
const resize = new ResizeObserver((entries) => {
  for (const { target, contentRect } of entries) {
    const take = takes.find((item) => item.notation === target);
    if (take.width === contentRect.width) continue;
    take.width = contentRect.width;
    renderNotation(take);
  }
});
for (const take of takes) {
  resize.observe(take.notation);
  take.algorithm.addEventListener("change", refreshTakes);
  take.button.addEventListener("click", () => play(take.items, take.tempo, take.button, "play-status", (index) => showNote(take, index)));
}
$("run-study").addEventListener("click", runStudy);

$("rating-buttons").innerHTML = RATINGS.map(({ value, label }) =>
  `<button type="button" class="rating" data-rating="${value}" disabled><strong>${signed(value)}</strong><span>${label}</span></button>`).join("");

function startBlindRound(makeRound) {
  if (activeRound()) return;
  try {
    rounds.push(makeRound(newSeed()));
    saveRounds();
    listened = false;
    status("blind-status", storageAvailable ? "" : "Local storage is unavailable. Download your completed results before closing this page.", !storageAvailable);
    renderBlind({ advance: true });
  } catch (error) {
    status("blind-status", error.message, true);
  }
}

$("start-endings").addEventListener("click", () => startBlindRound(makeEndingRound));
$("start-hands").addEventListener("click", () => {
  const config = readConfig();
  if (config) startBlindRound((seed) => makeHandRound(config, seed));
});
const startButton = (kind) => ({ hands: "start-hands", endings: "start-endings" })[kind] ?? "start-round";
$("start-round").addEventListener("click", () => {
  const config = readConfig();
  if (config) startBlindRound((seed) => makeBlindRound({ ...config, seed }, seed));
});
$("discard-round").addEventListener("click", () => {
  const round = activeRound();
  if (!round) return;
  stopPlayback();
  listened = false;
  rounds = rounds.filter((saved) => saved !== round);
  saveRounds();
  status("blind-play-status");
  status("blind-status", storageAvailable
    ? "Unfinished round discarded."
    : "Round discarded for this visit. Local storage could not be updated.", !storageAvailable);
  renderBlind({ advance: true, returnTo: startButton(round.kind) });
});
$("play-clip").addEventListener("click", () => {
  const round = activeRound();
  const trial = round?.trials.find((item) => item.rating == null);
  if (trial) play(trial.items, round.config.tempo, $("play-clip"), "blind-play-status", undefined, () => {
    listened = true;
    renderBlind();
  });
});
$("rating-buttons").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-rating]");
  const round = activeRound();
  if (!button || !round || !listened || !rateTrial(round, Number(button.dataset.rating))) return;
  listened = false;
  stopPlayback();
  status("blind-play-status");
  saveRounds();
  const message = !activeRound() ? "Round complete. Your ratings are ready below." : "";
  status("blind-status", storageAvailable ? message : "Local storage is unavailable. Download your completed results before closing this page.", !storageAvailable);
  renderBlind({ advance: true, returnTo: startButton(round.kind) });
});

updateRangeFields();
refreshTakes();
