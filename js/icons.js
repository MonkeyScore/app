// Inline SVG icons (24x24, stroked with currentColor) plus icons built from music glyphs.
import { GLYPHS } from "./data/glyphs.js";

const stroked = (body) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

function glyphIcon(name) {
  const [x0, y0, x1, y1] = GLYPHS[name].bbox;
  const size = Math.max(x1 - x0, y1 - y0) + 0.4;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  return `<svg class="icon" viewBox="${cx - size / 2} ${cy - size / 2} ${size} ${size}" fill="currentColor" aria-hidden="true"><path d="${GLYPHS[name].d}"/></svg>`;
}

const ICONS = {
  logo: () =>
    // Stems and beam are one polygon (no seams); stem bottoms end inside the noteheads.
    `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.95 3.6 20.45 1.6 20.45 15.6 18.75 15.6 18.75 4.67 9.65 6.13 9.65 17.6 7.95 17.6Z"/><ellipse cx="6.6" cy="18" rx="3.4" ry="2.5" transform="rotate(-20 6.6 18)"/><ellipse cx="17.4" cy="16" rx="3.4" ry="2.5" transform="rotate(-20 17.4 16)"/></svg>`,
  piano: () =>
    stroked(
      `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 19v-5M15 19v-5"/><rect x="7.6" y="5" width="2.8" height="8.5" rx=".5" fill="currentColor" stroke="none"/><rect x="13.6" y="5" width="2.8" height="8.5" rx=".5" fill="currentColor" stroke="none"/>`,
    ),
  gear: () =>
    stroked(
      `<circle cx="12" cy="12" r="8.4" stroke-width="3.2" stroke-dasharray="3.2 3.4" stroke-linecap="butt"/><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2.2"/>`,
    ),
  restart: () => stroked(`<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>`),
  info: () => stroked(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>`),
  close: () => stroked(`<path d="m6 6 12 12M18 6 6 18"/>`),
  note: () => stroked(`<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>`),
  clock: () => stroked(`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
  bolt: () => stroked(`<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>`),
  mountain: () => stroked(`<path d="m3 20 6-10 4 6 3-4 5 8z"/>`),
  chords: () =>
    `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="12" cy="5.5" rx="4.2" ry="2.8" transform="rotate(-20 12 5.5)"/><ellipse cx="12" cy="12" rx="4.2" ry="2.8" transform="rotate(-20 12 12)"/><ellipse cx="12" cy="18.5" rx="4.2" ry="2.8" transform="rotate(-20 12 18.5)"/></svg>`,
  eye: () => stroked(`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`),
  eyeOff: () => stroked(`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="m4 4 16 16"/>`),
  ear: () =>
    stroked(`<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>`),
  key: () => stroked(`<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14.5 8.5l2 2"/>`),
  lines: () => stroked(`<path d="M3 5h18M3 9.5h18M3 14h18M3 18.5h18"/>`),
  book: () => stroked(`<path d="M12 6c-2-2-5-2.5-9-2v14c4-.5 7 0 9 2 2-2 5-2.5 9-2V4c-4-.5-7 0-9 2zm0 0v14"/>`),
  size: () => stroked(`<path d="m3 20 5-14 5 14M5 15h6M15 20l3-8 3 8M16 17.5h4"/>`),
  caret: () => stroked(`<path d="M12 4v16M9 4h6M9 20h6"/>`),
  wave: () => stroked(`<path d="M2 14c2.5-5 5-5 7 0s4.5 5 7 0 4-4 6-2"/>`),
  font: () => stroked(`<path d="M4 7V4h16v3M9 20h6M12 4v16"/>`),
  palette: () =>
    stroked(
      `<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/>`,
    ),
  warning: () => stroked(`<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17v.01"/>`),
  search: () => stroked(`<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>`),
  chevron: () => stroked(`<path d="m6 9 6 6 6-6"/>`),
  chevronRight: () => stroked(`<path d="m9 6 6 6-6 6"/>`),
  share: () => stroked(`<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.9 7.6-3.8M8.2 13.1l7.6 3.8"/>`),
  copy: () => stroked(`<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>`),
  user: () => stroked(`<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>`),
  arrowUp: () => stroked(`<path d="M12 19V5M5 12l7-7 7 7"/>`),
  code: () => stroked(`<path d="m8 6-6 6 6 6M16 6l6 6-6 6"/>`),
  check: () => stroked(`<path d="m5 12 5 5 9-10"/>`),
  volume: () => stroked(`<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>`),
  bug: () =>
    stroked(`<rect x="7" y="7" width="10" height="13" rx="5"/><path d="M9 7a3 3 0 0 1 6 0M3 13h4M17 13h4M4 8l3 2M20 8l-3 2M4 19l3-2M20 19l-3-2M12 11v9"/>`),
  bulb: () => stroked(`<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3z"/>`),
  minus: () => stroked(`<path d="M5 12h14"/>`),
  plus: () => stroked(`<path d="M12 5v14M5 12h14"/>`),
  wrench: () => stroked(`<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.1 2.1 0 0 1-3-3z"/><path d="M14.7 6.3 17 4l3 3-2.3 2.3"/>`),
  chart: () => stroked(`<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`),
  filter: () => stroked(`<path d="M3 5h18l-7 8v6l-4 2v-8z"/>`),
  download: () => stroked(`<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>`),
  heart: () =>
    `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.5s-8.5-5.1-8.5-11A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.9c0 5.9-8.5 11-8.5 11z"/></svg>`,
  crown: () => stroked(`<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>`),
  keyboard: () =>
    stroked(`<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8"/>`),
  plug: () => stroked(`<path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5"/>`),
  timer: () => stroked(`<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M10 2h4"/>`),
  octave: () => stroked(`<path d="M8 4v16M8 4 4 8M8 4l4 4M16 20V4M16 20l-4-4M16 20l4-4"/>`),
  clef: () => glyphIcon("gClef"),
  sharp: () => glyphIcon("accidentalSharp"),
};

export const icon = (name) => ICONS[name]?.() ?? "";
