// Graphiques SVG fins et légers (aucune dépendance).
import { esc } from "./util.js";

// Anneau de progression.
export function ring(percent, { size = 112, stroke = 9, label = null, sub = "" } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return `<div class="ring" style="width:${size}px;height:${size}px" role="img" aria-label="${p} %">
    <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--card-2)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--accent)" stroke-width="${stroke}" stroke-linecap="round"
        stroke-dasharray="${(c * p) / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})" class="ring-arc"${p ? "" : ' opacity="0"'}/>
    </svg>
    <div class="ring-label"><b>${label ?? p + "%"}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div>
  </div>`;
}

// Barres verticales. items: [{ label, value, display?, highlight? }]
export function bars(items, { max = null, height = 120, unit = "" } = {}) {
  const m = max ?? Math.max(1, ...items.map(i => i.value));
  return `<div class="bars" style="--h:${height}px" role="img" aria-label="${esc(items.map(i => `${i.label} : ${i.display ?? i.value + unit}`).join(", "))}">
    ${items.map(i => `<div class="bar-col${i.highlight ? " hl" : ""}">
      <span class="bar-val">${i.value > 0 ? esc(i.display ?? i.value + unit) : ""}</span>
      <div class="bar-track"><i style="height:${Math.max(i.value > 0 ? 3 : 0, (i.value / m) * 100)}%"></i></div>
      <span class="bar-lbl">${esc(i.label)}</span></div>`).join("")}
  </div>`;
}

// Barre horizontale simple.
export const hbar = (percent, color = "var(--accent)") =>
  `<div class="bar"><i style="width:${Math.max(0, Math.min(100, percent))}%;background:${color}"></i></div>`;
