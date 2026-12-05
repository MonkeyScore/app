// Dropdown menu anchored under an element (e.g. the clef / key words above the staff).
// items: [{ label, active, run, tip, sub, icon }], with optional dividers and headings, or a function returning
// them (rebuilt after each pick, so the checkmarks follow). An item with `sub` opens a side panel on hover
// or click; sub is a list of columns: [{ title, items: [{ label, active, run }] }].
// Instead of items, { columns } shows such columns in the dropdown itself.
// A pick keeps the menu open (to change several things); it closes on outside click, Esc, scroll or resize.
import { icon } from "./icons.js";
import { hideTooltip, tipAttr } from "./tooltip.js";

let open = null; // { anchor, close }

export const isMenuOpen = () => !!open;

const itemHtml = (item, attrs, valueMenu = false) => {
  if (item.divider) return `<div class="dropdown-divider" role="separator"></div>`;
  if (item.heading) return `<div class="dropdown-col-title">${item.heading}</div>`;
  const marker = valueMenu ? "" : item.active ? icon("check") : `<span class="icon"></span>`;
  const label = item.icon ? icon(item.icon) : `<span>${item.label}</span>`;
  return `<button class="dropdown-item${item.active ? " active" : ""}${item.sub ? " has-sub" : ""}" role="menuitem" ${attrs}${tipAttr(item.tip, "right")}
    ${item.icon ? `aria-label="${item.label}"` : ""}>${marker}${label}${item.sub ? `<span class="sub-arrow">${icon("chevronRight")}</span>` : ""}</button>`;
};

const columnsHtml = (columns) =>
  columns
    .map(
      (col, c) =>
        `<div class="dropdown-col">${col.title ? `<div class="dropdown-col-title">${col.title}</div>` : ""}${col.items
          .map((item, j) => itemHtml(item, `data-c="${c}" data-j="${j}"`))
          .join("")}</div>`,
    )
    .join("");

// Match the selected label's position to the value in the toolbar, scrolling any rows above the
// viewport edge out of sight. The user can still scroll to those rows or reach them by keyboard.
function placeValueMenu(menu, anchor, anchorLabel, selected) {
  const gutter = 4;
  const label = anchorLabel.getBoundingClientRect();
  menu.style.minWidth = `${anchor.offsetWidth}px`;
  menu.style.fontSize = getComputedStyle(anchor).fontSize;
  const box = menu.getBoundingClientRect();
  const value = selected.querySelector("span").getBoundingClientRect();
  const idealLeft = label.left - (value.left - box.left);
  const idealTop = label.top - (value.top - box.top);
  const top = Math.max(gutter, idealTop);
  const scrollTop = top - idealTop;
  const height = Math.min(box.height - scrollTop, window.innerHeight - top - gutter);
  const left = Math.min(idealLeft, document.documentElement.clientWidth - box.width - gutter);
  menu.style.left = `${window.scrollX + Math.max(gutter, left)}px`;
  menu.style.top = `${window.scrollY + top}px`;
  menu.style.maxHeight = `${height}px`;
  menu.scrollTop = scrollTop;
}

export function openMenu(anchor, source, { keyboard = false, alignValue = null } = {}) {
  const wasForThis = open?.anchor === anchor;
  closeMenu();
  if (wasForThis) return; // clicking the same word again just closes it
  hideTooltip();

  const build = typeof source === "function" ? source : () => source;
  let items = build();
  const el = document.createElement("div");
  el.className = alignValue ? "dropdown dropdown-values" : "dropdown";
  el.setAttribute("role", "menu");
  const renderItems = () => {
    el.classList.toggle("dropdown-panel", !!items.columns);
    el.innerHTML = items.columns ? columnsHtml(items.columns) : items.map((item, i) => itemHtml(item, `data-i="${i}"`, !!alignValue)).join("");
  };
  renderItems();
  document.body.appendChild(el);

  const active = el.querySelector(".active");
  if (alignValue && active) {
    placeValueMenu(el, anchor, alignValue, active);
  } else {
    const box = anchor.getBoundingClientRect();
    const left = Math.min(window.scrollX + box.left, window.scrollX + document.documentElement.clientWidth - el.offsetWidth - 8);
    const below = window.innerHeight - box.bottom - 14;
    const above = box.top - 14;
    const opensAbove = el.offsetHeight > below && above > below;
    const available = Math.max(36, opensAbove ? above : below);
    el.style.maxHeight = items.columns ? `${available}px` : `min(20rem, ${available}px)`;
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${window.scrollY + (opensAbove ? box.top - el.offsetHeight - 6 : box.bottom + 6)}px`;
    if (active && el.scrollHeight > el.clientHeight) el.scrollTop = Math.max(0, active.offsetTop + active.offsetHeight - el.clientHeight);
  }

  // Side panel for an item with sub-columns.
  let panel = null;
  let panelFor = -1;
  const closePanel = () => {
    panel?.remove();
    panel = null;
    panelFor = -1;
    el.querySelectorAll(".dropdown-item.open").forEach((b) => b.classList.remove("open"));
  };
  const openPanel = (i, button) => {
    if (panelFor === i) return;
    closePanel();
    panelFor = i;
    button.classList.add("open");
    panel = document.createElement("div");
    panel.className = "dropdown dropdown-panel";
    renderPanel();
    document.body.appendChild(panel);
    const b = button.getBoundingClientRect();
    const menu = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const right = menu.right + 4;
    const x = right + panel.offsetWidth < vw - 8 ? right : Math.max(8, menu.left - 4 - panel.offsetWidth);
    const y = Math.max(8, Math.min(b.top - 6, window.innerHeight - panel.offsetHeight - 8));
    panel.style.left = `${window.scrollX + x}px`;
    panel.style.top = `${window.scrollY + y}px`;
    panel.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-c]");
      if (!btn) return;
      pick(items[panelFor].sub[Number(btn.dataset.c)].items[Number(btn.dataset.j)]);
    });
  };
  const renderPanel = () => (panel.innerHTML = columnsHtml(items[panelFor].sub));
  // Run a pick, then redraw both lists in place so the checkmarks show the new state.
  const pick = (item) => {
    item.run();
    if (open?.el !== el) return; // the pick closed the menu (or opened another)
    items = build();
    renderItems();
    if (panel && items[panelFor]?.sub) {
      el.querySelector(`[data-i="${panelFor}"]`)?.classList.add("open");
      renderPanel();
    } else closePanel();
  };

  el.addEventListener("mouseover", (e) => {
    const btn = e.target.closest("[data-i]");
    if (!btn) return;
    const i = Number(btn.dataset.i);
    if (items[i].sub) openPanel(i, btn);
    else closePanel();
  });
  el.addEventListener("click", (e) => {
    const cell = e.target.closest("[data-c]");
    if (cell && items.columns) return pick(items.columns[Number(cell.dataset.c)].items[Number(cell.dataset.j)]);
    const btn = e.target.closest("[data-i]");
    if (!btn) return;
    const i = Number(btn.dataset.i);
    if (items[i].sub) return openPanel(i, btn);
    pick(items[i]);
  });

  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopImmediatePropagation(); // don't also open the command palette
      e.preventDefault();
      if (panel) closePanel();
      else {
        closeMenu();
        if (keyboard) anchor.focus({ preventScroll: true });
      }
      return;
    }
    if (!keyboard || !el.contains(e.target)) return;
    if (e.key === "Tab") {
      closeMenu();
      anchor.focus({ preventScroll: true });
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const buttons = [...el.querySelectorAll('[role="menuitem"]')];
    const index = buttons.indexOf(document.activeElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 :
      (index + (e.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };
  const onDown = (e) => {
    if (el.contains(e.target) || panel?.contains(e.target) || anchor.contains(e.target)) return;
    closeMenu();
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", onDown, true);
  window.addEventListener("scroll", closeMenu, { once: true });
  window.addEventListener("resize", closeMenu, { once: true });

  open = {
    anchor,
    el,
    close() {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("scroll", closeMenu);
      window.removeEventListener("resize", closeMenu);
      panel?.remove();
      el.remove();
      if (anchor.hasAttribute("aria-expanded")) anchor.setAttribute("aria-expanded", "false");
    },
  };
  if (anchor.hasAttribute("aria-expanded")) anchor.setAttribute("aria-expanded", "true");
  if (keyboard) (active ?? el.querySelector('[role="menuitem"]'))?.focus({ preventScroll: true });
}

export function closeMenu() {
  open?.close();
  open = null;
}
