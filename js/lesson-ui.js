import { icon } from "./icons.js";
import { LESSON_LENGTH, LESSON_SECTIONS, LESSONS, lessonAfter, lessonStars, loadLessonProgress } from "./lessons.js";
import { keyName, pitchName } from "./music.js";
import { fitStaffSpace, renderStaff, slotWidth } from "./staff.js";

export const lessonNumber = (lesson) => LESSONS.indexOf(lesson) + 1;

function starsHtml(stars) {
  return `<span class="lesson-stars" role="img" aria-label="${stars} of 3 stars"><span>${"★".repeat(stars)}</span>${"☆".repeat(3 - stars)}</span>`;
}

export function renderLessonCatalog(dialog, current) {
  const saved = loadLessonProgress();
  dialog.innerHTML = `
    <header class="lesson-catalog-header">
      <h2 id="lesson-catalog-title">Lessons</h2>
      <button class="button" data-lesson-action="close" autofocus>Close</button>
    </header>
    <div class="lesson-catalog-list">
      ${LESSON_SECTIONS.map(({ title, lessons }) => `
        <section class="lesson-catalog-section">
          <h3>${title}</h3>
          ${lessons.map((lesson) => `
            <button class="lesson-row" data-lesson-pick="${lesson.id}"${lesson === current ? ' aria-current="true"' : ""}>
              <span class="lesson-row-number">${lessonNumber(lesson)}.</span>
              <span>${lesson.title}</span>
              ${saved[lesson.id] ? starsHtml(lessonStars(saved[lesson.id].bestClean)) : '<span class="lesson-unplayed" role="img" aria-label="Not started">–</span>'}
            </button>`).join("")}
        </section>`).join("")}
    </div>`;
}

export function renderLessonIntro(container, { lesson, intro, example, cfg }) {
  const description = example.map(({ staff, notes }) => `${staff} ${notes.map(pitchName).join(" and ")}`).join(", ");
  container.innerHTML = `
    <div class="lesson-heading">
      <span class="lesson-position">Lesson ${lessonNumber(lesson)} of ${LESSONS.length}</span>
      <h1 id="lesson-intro-title" tabindex="-1">${lesson.title}</h1>
      <p>${intro}</p>
    </div>
    <div class="lesson-example" role="img" aria-label="Example. ${description}"></div>
    <div class="lesson-actions">
      <button class="button active" data-lesson-action="start">Start lesson ${icon("chevronRight")}</button>
      <span class="lesson-detail">${keyName(cfg.keySignature)} · ${LESSON_LENGTH} prompts · no timer</span>
    </div>`;
}

export function drawLessonExample(container, run, staffSpace) {
  const holder = container.querySelector(".lesson-example");
  if (!holder?.clientWidth) return;
  const { example: items, cfg } = run;
  holder.style.maxWidth = `${(9 + items.length * slotWidth(cfg.chords, true)) * staffSpace}px`;
  const width = holder.clientWidth;
  const layout = { ...cfg, fifths: cfg.keySignature, noteNames: true };
  renderStaff(holder, { ...layout, items, width, staffSpace: fitStaffSpace(width, staffSpace, items.length, layout), caretStyle: "line" });
}

export function renderLessonResult(container, run, clean, saved) {
  const { lesson } = run;
  const next = lessonAfter(lesson);
  const stars = lessonStars(clean);
  const best = saved ? lessonStars(saved.bestClean) : null;
  const nextThreshold = [12, 14, 16][stars];
  container.innerHTML = `
    <div class="lesson-heading">
      <span class="lesson-position">Lesson ${lessonNumber(lesson)} of ${LESSONS.length} · complete</span>
      <h1 id="lesson-result-title" tabindex="-1">${lesson.title}</h1>
    </div>
    <div class="lesson-rating">
      ${starsHtml(stars)}
      <strong>${clean} of ${LESSON_LENGTH} clean · ${stars} ${stars === 1 ? "star" : "stars"}</strong>
      <p>${!saved ? "Debug run. Progress isn’t saved." : stars < 3 ? `${nextThreshold - clean} more clean ${nextThreshold - clean === 1 ? "prompt" : "prompts"} for ${stars + 1} ${stars === 0 ? "star" : "stars"}.` : "Every prompt played correctly on the first try."}</p>
      ${best > stars ? `<p>Your best is ${best} ${best === 1 ? "star" : "stars"}.</p>` : ""}
    </div>
    <div class="lesson-actions">
      <button class="button${stars === 0 || !next ? " active" : ""}" data-lesson-action="retry">${icon("restart")} Retry</button>
      ${next ? `<button class="button${stars > 0 ? " active" : ""}" data-lesson-pick="${next.id}">Next lesson ${icon("chevronRight")}</button>` : '<button class="button" data-lesson-action="browse">Browse lessons</button>'}
    </div>`;
}
