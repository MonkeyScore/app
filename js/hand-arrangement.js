import { clefForBalance, OPTIONS, settings } from "./settings.js";

export const handLabel = { bass: "Left hand · bass", treble: "Right hand · treble", grand: "Both hands · grand staff" };
const sides = [["leftNotes", "Left hand", "bass"], ["rightNotes", "Right hand", "treble"]];

function rangeField(key, label, clef) {
  return `<fieldset data-hand="${clef}"><legend>${label} · ${clef}</legend>
    <div class="hand-count"><span>Notes played together</span><output for="${key}"></output></div>
    <input type="range" id="${key}" name="${key}" min="1" max="5" step="0.25" aria-label="${label} notes played together">
    </fieldset>`;
}

export function openHandArrangement(dialog) {
  const draft = settings.all();
  // Ten balance units correspond to five percentage points of either hand's share.
  draft.handBalance = Math.round(draft.handBalance / 10) * 10;
  dialog.innerHTML = `<form method="dialog">
    <header><h2>Hands and clef</h2><button type="button" class="text-button" data-cancel>Cancel</button></header>
    <fieldset data-balance><legend>Hand balance</legend>
      <div class="hand-count hand-shares" aria-hidden="true"><span data-left></span><span data-right></span></div>
      <input type="range" name="handBalance" min="-100" max="100" step="10" aria-label="Hand balance">
    </fieldset>
    ${sides.map(([key, label, clef]) => rangeField(key, label, clef)).join("")}
    <fieldset><legend>Bar length</legend>
      <div class="hand-count"><output for="bar-length"></output></div>
      <input type="range" id="bar-length" name="harmonyBatch" min="0" max="${OPTIONS.harmonyBatch.length - 1}" aria-label="Bar length">
    </fieldset>
    <button class="button" type="submit">Apply</button></form>`;
  const form = dialog.querySelector("form");
  form.onkeydown = (event) => event.stopPropagation();
  const control = (name) => form.elements.namedItem(name);
  function refresh() {
    const activeClef = clefForBalance(draft.handBalance);
    const barLength = control("harmonyBatch");
    barLength.value = OPTIONS.harmonyBatch.indexOf(draft.harmonyBatch);
    const positions = `${draft.harmonyBatch} positions`;
    barLength.setAttribute("aria-valuetext", positions);
    form.querySelector('output[for="bar-length"]').value = positions;
    for (const [key, , clef] of sides) {
      const group = form.querySelector(`[data-hand="${clef}"]`);
      group.disabled = activeClef !== "grand" && activeClef !== clef;
      const size = draft[key];
      const description = size === 1 ? "Single notes" : size === 5 ? "5-note chords" : `${size} on average`;
      control(key).value = size;
      control(key).setAttribute("aria-valuetext", description);
      group.querySelector("output").value = description;
    }
    const balance = form.querySelector("[data-balance]");
    control("handBalance").value = draft.handBalance;
    const right = (100 + draft.handBalance) / 2;
    balance.querySelector("[data-left]").textContent = `Left ${100 - right}%`;
    balance.querySelector("[data-right]").textContent = `${right}% Right`;
    control("handBalance").setAttribute("aria-valuetext", `Left ${100 - right}%, right ${right}%`);
  }
  form.oninput = ({ target }) => {
    if (target.name === "harmonyBatch") draft.harmonyBatch = OPTIONS.harmonyBatch[target.valueAsNumber];
    else draft[target.name] = target.valueAsNumber;
    refresh();
  };
  form.querySelector("[data-cancel]").onclick = () => dialog.close();
  form.onsubmit = () => {
    for (const key of ["leftNotes", "rightNotes", "handBalance", "harmonyBatch"]) {
      if (draft[key] !== settings.get(key)) settings.set(key, draft[key]);
    }
  };
  refresh();
  dialog.showModal();
}
