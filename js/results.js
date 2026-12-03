// Result statistics and the results screen (big stats, speed chart, missed-notes map).
import { keyName, pitchName } from "./music.js";
import { renderMissPiano } from "./piano.js";
import { pointsChart } from "./charts.js";
import { modeValue } from "./settings.js";
import { icon } from "./icons.js";

// MonkeyType-style consistency: maps the coefficient of variation to 0..100.
const kogasa = (cv) => 100 * (1 - Math.tanh(cv + cv ** 3 / 3 + cv ** 5 / 5));

/**
 * Compute results from a finished engine.
 * Every item is eventually played correctly, so speed counts all completed items: wrong notes
 * cost time (and accuracy) rather than being skipped. The first item starts the clock, so it is
 * excluded from speed (it took no measurable time).
 * @template {import("./engine.js").EngineItem} Item
 * @param {import("./engine.js").TestEngine<Item>} engine
 * @param {Pick<import("./settings.js").Settings, "mode" | "timeLimit">} cfg
 * @param {{ peakNpm?: number }} [options]
 */
export function computeResults(engine, cfg, { peakNpm = 0 } = {}) {
  const start = engine.startTime;
  const end = cfg.mode === "time" ? start + cfg.timeLimit * 1000 : engine.endTime;
  const durationMs = Math.max(1, end - start);
  const minutes = durationMs / 60000;
  const resolved = engine.results.filter((r) => r.t <= end);
  const timed = resolved.slice(1).filter((r) => !r.missed); // attack: missed notes aren't speed
  const presses = engine.presses.filter((p) => p.t <= end && !(p.replay && p.correct)); // replays after a rewind don't add to accuracy
  const correctPresses = presses.filter((p) => p.correct).length;

  const gaps = [];
  for (let i = 1; i < resolved.length; i++) gaps.push(resolved[i].t - resolved[i - 1].t);
  const mean = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
  const sd = gaps.length ? Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length) : 0;

  const series = [];
  const seconds = Math.max(1, Math.ceil(durationMs / 1000));
  for (let s = 1; s <= seconds; s++) {
    const tEnd = start + Math.min(s * 1000, durationMs);
    const elapsed = (tEnd - start) / 60000;
    const upTo = timed.filter((r) => r.t <= tEnd);
    series.push({
      second: s,
      npm: upTo.length / elapsed,
      errors: presses.filter((p) => !p.correct && p.t > tEnd - 1000 && p.t <= tEnd).length,
    });
  }

  const pitches = [...engine.pitchStats.entries()].map(([midi, s]) => ({ midi, ...s }));

  return {
    npm: Math.round(timed.length / minutes),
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
    series,
    pitches,
  };
}

const testType = (cfg, fifths, minor, harmonic) => {
  const value = modeValue(cfg);
  const mode = value ? `${cfg.mode} ${value}` : cfg.mode;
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
    ? stat(`score${crown}`, r.score, "notes (or chords) played before running out of lives")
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
          <span><i class="swatch line main"></i>npm</span>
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
  const observer = new ResizeObserver(() => renderChart(chart, r.series));
  observer.observe(chart);
  return observer;
}

function renderChart(el, series) {
  const height = el.clientHeight;
  const pad = { left: 36, right: 18, top: 8, bottom: 22 };
  const plotWidth = (el.clientWidth || 600) - pad.left - pad.right;
  const tickCount = Math.max(1, Math.min(series.length, 10, Math.floor(plotWidth / 40)));
  const xLabels = Array.from({ length: tickCount }, (_, i) => {
    const index = Math.round(((i + 1) * series.length) / tickCount) - 1;
    return [index, series[index].second];
  });
  pointsChart(el, {
    points: series.map(({ npm, second, errors }) => ({
      y: npm, errors,
      tip: `<b>${second}s</b><span><i class="swatch line main"></i>npm ${Math.round(npm)}</span><span><i class="swatch cross"></i>wrong notes ${errors}</span>`,
    })),
    lines: [{ values: series.map((point) => point.npm), cls: "main" }],
    height, pad, xLabels, ySteps: height - pad.top - pad.bottom < 64 ? 2 : 4,
    ariaLabel: "notes per minute over time",
    hoverRadius: 4,
    mark({ errors }, x, y) {
      const dot = series.length === 1 ? `<circle class="dot main" cx="${x}" cy="${y}" r="4"/>` : "";
      const cross = errors ? `<path class="error-mark" d="M${x - 4} ${y - 4}l8 8m0-8l-8 8"/>` : "";
      return dot + cross;
    },
  });
}
