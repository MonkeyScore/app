// Result statistics and the results screen (big stats, speed chart, missed-notes map).
import { keyName, pitchName } from "./music.js";
import { renderMissPiano } from "./piano.js";
import { pointsChart } from "./charts.js";
import { MODE_LABELS, modeValue } from "./settings.js";
import { icon } from "./icons.js";

// MonkeyType-style consistency: maps the coefficient of variation to 0..100.
const kogasa = (cv) => 100 * (1 - Math.tanh(cv + cv ** 3 / 3 + cv ** 5 / 5));

const PACE_INTERVALS = 4;

function paceSeries(start, paceStart, timed, presses) {
  // Keep simultaneous events at one x coordinate, including multiple wrong keys.
  const events = new Map();
  function eventAt(t) {
    if (!events.has(t)) events.set(t, { second: (t - start) / 1000, npm: null, errors: 0 });
    return events.get(t);
  }
  let previous = paceStart;
  const intervals = [];
  for (let i = 0; i < timed.length;) {
    const t = timed[i].t;
    const first = i++;
    while (i < timed.length && timed[i].t === t) i++;
    intervals.push({ start: previous, count: i - first });
    if (intervals.length > PACE_INTERVALS) intervals.shift();
    const elapsed = t - intervals[0].start;
    if (elapsed > 0) eventAt(t).npm = intervals.reduce((sum, part) => sum + part.count, 0) * 60000 / elapsed;
    previous = t;
  }
  for (const press of presses) if (!press.correct) eventAt(press.t).errors++;
  return [...events.values()].sort((a, b) => a.second - b.second);
}

/**
 * Compute results from a finished engine.
 * Every item is eventually played correctly, so speed counts all completed items: wrong notes
 * cost time and accuracy. An opening strike (including a chord played together) supplies
 * the reference time for the first interval between targets.
 * @template {import("./engine.js").EngineItem} Item
 * @param {import("./engine.js").TestEngine<Item>} engine
 * @param {{ peakNpm?: number }} [options]
 */
export function computeResults(engine, { peakNpm = 0 } = {}) {
  const start = engine.startTime;
  const end = engine.endTime;
  const durationMs = Math.max(0, end - start);
  const resolved = engine.results.filter((r) => r.t <= end);
  const first = resolved[0];
  // Keys within one chord window can be delivered as separate MIDI events for one gesture.
  const openingStrike = first && !first.missed && first.t - start <= engine.opts.chordWindow ? first : null;
  const paceStart = openingStrike?.t ?? start;
  const minutes = (end - paceStart) / 60000;
  const timed = resolved.filter((r) => !r.missed && r !== openingStrike);
  const presses = engine.presses.filter((p) => p.t <= end && !(p.replay && p.correct)); // replays after a rewind don't add to accuracy
  const correctPresses = presses.filter((p) => p.correct).length;

  const gaps = [];
  for (let i = 1; i < resolved.length; i++) gaps.push(resolved[i].t - resolved[i - 1].t);
  const mean = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
  const sd = gaps.length ? Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) : 0;

  const pitches = [...engine.pitchStats.entries()].map(([midi, s]) => ({ midi, ...s }));

  return {
    npm: minutes > 0 ? Math.round(timed.length / minutes) : 0,
    acc: presses.length ? Math.round((correctPresses / presses.length) * 100) : 0,
    consistency: gaps.length > 1 && mean > 0 ? Math.round(kogasa(sd / mean)) : 0,
    reactionMs: Math.round(mean),
    seconds: Math.round(durationMs / 100) / 10,
    cleanItems: resolved.filter((r) => r.clean).length,
    correctedItems: resolved.filter((r) => !r.clean && !r.missed).length,
    // attack mode
    score: resolved.filter((r) => !r.missed).length,
    missedItems: resolved.filter((r) => r.missed).length,
    peakNpm: Math.round(peakNpm),
    durationMs,
    series: paceSeries(start, paceStart, timed, presses),
    pitches,
  };
}

const testType = (cfg, fifths, minor, harmonic) => {
  const value = modeValue(cfg);
  const mode = [MODE_LABELS[cfg.mode], value].filter(Boolean).join(" ");
  const extras = [cfg.chords && "chords", ["harmony", "melodic"].includes(cfg.generation) && cfg.generation, cfg.accidentals === "chromatic" && "chromatic", cfg.memory && `memory ${cfg.memoryBatch}`, cfg.ear && (cfg.earBatch > 1 ? `ear ${cfg.earBatch}` : "ear")].filter(Boolean);
  if (cfg.flash) extras.push(`flash · ${cfg.flashDuration / 1000}s preview`);
  return [mode, `${cfg.clef === "grand" ? "grand staff" : cfg.clef} · ${keyName(fifths, minor, harmonic)}`, extras.join(" · ")].filter(Boolean);
};

const stat = (label, value, title = "") =>
  `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value">${value}</div></div>`;

/** Render the results and return the observer to disconnect when leaving the screen. */
export function renderResults(container, r, { cfg, fifths, minor = false, harmonic = false, isPb, rank = null, note = "" }) {
  const misses = r.pitches.filter((p) => p.misses).sort((a, b) => b.misses / b.attempts - a.misses / a.attempts || b.misses - a.misses);
  const crown = isPb ? ` <span class="pb">${icon("crown")}</span>` : "";
  const attack = cfg.mode === "attack";
  const type = [rank?.ranked ? `ranked · ${rank.level.id}` : "practice", ...testType(cfg, fifths, minor, harmonic)];
  const headline = attack
    ? stat(`score${crown}`, r.score, "notes (or chords) played before the run ended")
    : stat(`npm${crown}`, r.npm, "notes (or chords) played per minute");
  const modeStats = attack
    ? `${stat("speed reached", `${r.peakNpm} npm`, "how fast the notes were moving at the end")}
       ${stat("missed", r.missedItems, "notes that reached the line unplayed")}`
    : "";
  container.innerHTML = `
    ${note ? `<div class="results-note">${icon("bug")}<span>${note}</span></div>` : ""}
    <div class="results-main">
      <div class="big-stats">
        ${headline}
        ${stat("acc", `${r.acc}%`, "correct key presses out of all key presses")}
      </div>
      <div class="chart-box">
        <div class="chart-legend">
          <span title="Pace over the last ${PACE_INTERVALS} measured intervals"><i class="swatch line main"></i>recent npm</span>
          <span><i class="swatch cross"></i>wrong notes</span>
        </div>
        <div class="chart"></div>
      </div>
    </div>
    <div class="more-stats">
      ${stat("test type", type.map((part) => `<span>${part}</span>`).join(""), rank && !rank.ranked ? rank.reason : "")}
      ${modeStats}
      ${stat("notes", `${r.cleanItems}/${r.correctedItems}`, "first try / needed correction")}
      ${stat("consistency", `${r.consistency}%`, "how even your pace was")}
      ${stat("reaction", r.reactionMs ? `${(r.reactionMs / 1000).toFixed(2)}s` : "-", "average time per note (or chord)")}
      ${stat("time", `${r.seconds}s`)}
    </div>
    <div class="miss-map">
      <div class="stat-label">missed notes</div>
      <div class="miss-piano"></div>
      <div class="miss-list">${
        misses.length
          ? misses.slice(0, 8).map((p) => `<span><b>${pitchName(p.pitch)}</b> ${p.misses}/${p.attempts}</span>`).join("")
          : "<span>no missed notes</span>"
      }</div>
    </div>`;
  renderMissPiano(container.querySelector(".miss-piano"), r.pitches);
  const chart = container.querySelector(".chart");
  const observer = new ResizeObserver(() => renderChart(chart, r.series, r.durationMs / 1000));
  observer.observe(chart);
  return observer;
}

const timeLabel = (second) => `${Number(second.toFixed(3))}s`;

function renderChart(el, series, duration) {
  const height = el.clientHeight;
  const pad = { left: 36, right: 18, top: 8, bottom: 22 };
  const plotWidth = (el.clientWidth || 600) - pad.left - pad.right;
  const tickCount = Math.max(1, Math.min(10, Math.floor(plotWidth / 76)));
  const spacing = niceTimeStep(duration / tickCount);
  const xLabels = [[0, "0s"]];
  for (let t = spacing; t <= duration - spacing * 0.8; t += spacing) xLabels.push([t, timeLabel(t)]);
  if (duration > 0) xLabels.push([duration, timeLabel(duration)]);
  const onlyPacePoint = series.filter((p) => p.npm != null).length === 1;
  pointsChart(el, {
    points: series.map(({ npm, second, errors }) => ({
      x: second, y: npm, errors,
      tip: `<b>${timeLabel(second)}</b>${npm == null ? "" : `<span><i class="swatch line main"></i>recent npm ${Math.round(npm)}</span>`}${errors ? `<span><i class="swatch cross"></i>wrong notes ${errors}</span>` : ""}`,
    })),
    lines: [{ values: series.map((point) => point.npm), cls: "main" }],
    height, pad, xLabels, xMax: duration, ySteps: height - pad.top - pad.bottom < 64 ? 2 : 4,
    ariaLabel: "Recent notes per minute and wrong notes over elapsed playing time",
    hoverRadius: 4,
    mark(point, x, y) {
      const dot = onlyPacePoint && point.y != null ? `<circle class="dot main" cx="${x}" cy="${y}" r="4"/>` : "";
      const cross = point.errors ? `<path class="error-mark" d="M${x - 4} ${height - pad.bottom - 4}l8 8m0-8l-8 8"/>` : "";
      return dot + cross;
    },
  });
}

function niceTimeStep(target) {
  if (target <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(target));
  return [1, 2, 5, 10].find((step) => step * unit >= target) * unit;
}
