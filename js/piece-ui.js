import { icon } from "./icons.js";
import { favouritePieces, matchingPieces, toggleFavourite } from "./pieces.js";
import { tipAttr } from "./tooltip.js";

export function openPieceSearch(dialog, anchor, cfg, select) {
  anchor.focus({ preventScroll: true });
  const filters = [cfg.pieceDifficulty !== "all" && cfg.pieceDifficulty, cfg.pieceFavouritesOnly && "favourites"].filter(Boolean);
  dialog.innerHTML = `
    <header class="lesson-catalog-header"><h2 id="piece-search-title">Choose a piece${filters.length ? `<small>${filters.join(" · ")}</small>` : ""}</h2>
      <button class="button" type="button" aria-label="Close search">${icon("close")}</button></header>
    <input class="piece-query" type="search" aria-label="Search by title or composer" placeholder="Search by title or composer" autofocus>
    <div class="piece-list"></div>`;
  const query = dialog.querySelector("input");
  const list = dialog.querySelector(".piece-list");
  function render() {
    const matches = matchingPieces(cfg, query.value);
    list.innerHTML = matches.map((p) => `
      <button class="piece-row" data-piece="${p.id}"><span>${p.title}<small>${p.composer}</small></span>
        <small>${p.difficulty}</small></button>`).join("") ||
      `<p role="status">${query.value ? "No pieces match this search." : "No favourites at this difficulty."}</p>`;
  }
  dialog.querySelector("header button").onclick = () => dialog.close();
  query.oninput = render;
  query.onkeydown = (event) => {
    if (event.key === "Enter") list.querySelector("button")?.click();
    if (event.key === "ArrowDown") {
      event.preventDefault();
      list.querySelector("button")?.focus();
    }
  };
  list.onclick = (event) => {
    const id = event.target.closest("[data-piece]")?.dataset.piece;
    const piece = matchingPieces(cfg).find((p) => p.id === id);
    if (!piece) return;
    dialog.close();
    select(piece);
  };
  render();
  dialog.showModal();
  query.focus();
}

export function pieceCredit(piece) {
  return `<a class="piece-source" href="https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=${piece.edition}" target="_blank" rel="noopener noreferrer"${tipAttr(`Public-domain edition by ${piece.editor}`)}>Mutopia score</a>`;
}

export function addPieceResult(container, piece) {
  const row = document.createElement("div");
  row.className = "piece-result";
  row.innerHTML = `<div><strong>${piece.title}</strong><small>${piece.composer} · ${piece.difficulty}</small></div>
    <button class="text-button piece-heart" aria-label="Favourite piece">${icon("heart")}</button>`;
  const heart = row.querySelector("button");
  const update = (saved) => {
    heart.setAttribute("aria-pressed", String(saved));
    heart.dataset.tip = saved ? "Remove from favourites" : "Add to favourites";
  };
  update(favouritePieces().has(piece.id));
  heart.onclick = () => update(toggleFavourite(piece.id));
  container.prepend(row);
}
