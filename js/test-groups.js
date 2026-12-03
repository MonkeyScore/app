export const groupSize = (cfg) => (cfg.ear ? cfg.earBatch : cfg.memory ? cfg.memoryBatch : 1);
export const groupStart = (index, size) => index - (index % size);
export const startsGroup = (index, cfg) => index === groupStart(index, groupSize(cfg));

export function groupRange(index, cfg, count) {
  const size = groupSize(cfg);
  const start = groupStart(index, size);
  return [start, Math.min(start + size, count)];
}

/** Notes tests round to the nearest whole group, with at least one group. */
export const wholeGroups = (count, size) => Math.max(size, Math.round(count / size) * size);

export const dividerEvery = (settings, cfg) =>
  settings.barLines && (cfg.ear || cfg.memory ? groupSize(cfg) : cfg.generation === "harmony" ? cfg.harmonyBatch : settings.barLines);

/** Ear shows the first note of each group. Memory hides the rest once the group starts. */
export function applyGroupVisibility(handle, start, count, { cfg, engine, revealed }) {
  if (cfg.flash || (!cfg.ear && !cfg.memory)) return;
  const size = groupSize(cfg);
  for (let offset = 0; offset < count; offset++) {
    const index = start + offset;
    if (engine.states[index] !== "pending") continue;
    const first = groupStart(index, size);
    const hide = cfg.ear ? index !== first : engine.index > first;
    handle.setHidden(offset, hide && !revealed.has(index));
  }
}
