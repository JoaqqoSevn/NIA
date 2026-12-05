/* NIA Panel · gráfico de barras simple (una sola serie, SVG accesible, con tooltip y vista de tabla). */
import { h } from "./ui.js";
import { formatCLP, parseDayKey } from "./domain.js";

const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

const SHORT = new Intl.DateTimeFormat("es-CL", { weekday: "short" });
const DAY_MONTH = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short" });

function niceMax(value) {
  if (value <= 0) return 10000;
  const pow = 10 ** Math.floor(Math.log10(value));
  const steps = [1, 2, 2.5, 5, 10];
  return steps.map(s => s * pow).find(s => s >= value) ?? 10 * pow;
}

const compact = n => (n >= 1_000_000 ? `$${(n / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: 1 })}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`);

/**
 * @param {{ key: string, value: number }[]} points  un punto por día
 * @param {{ today?: string, label: string, width?: number, height?: number }} options
 *   width/height: tamaño interno; más ancho = letras proporcionalmente más chicas en tarjetas anchas.
 */
export function barChart(points, { today, label, width = 640, height = 220 }) {
  const W = width;
  const H = height;
  const pad = { top: 16, right: 8, bottom: 30, left: 48 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
  const max = niceMax(Math.max(...points.map(p => p.value)));
  const band = innerW / points.length;
  const barW = Math.min(24, band * 0.6);
  const dense = points.length > 14;
  const fmtDay = key => (dense ? DAY_MONTH : SHORT).format(parseDayKey(key)).replace(".", "");

  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart", role: "img", "aria-label": label });

  for (let i = 0; i <= 4; i += 1) {
    const v = (max / 4) * i;
    const y = pad.top + innerH - (v / max) * innerH;
    root.append(svg("line", { x1: pad.left, x2: W - pad.right, y1: y, y2: y, class: i === 0 ? "chart__base" : "chart__grid" }));
    const t = svg("text", { x: pad.left - 8, y: y + 4, class: "chart__tick", "text-anchor": "end" });
    t.textContent = compact(v);
    root.append(t);
  }

  const tip = h("div", { class: "chart-tip", hidden: true });
  const wrap = h("div", { class: "chart-wrap" }, root, tip);

  points.forEach((p, i) => {
    const cx = pad.left + band * i + band / 2;
    const hgt = Math.max(p.value > 0 ? 3 : 0, (p.value / max) * innerH);
    const x = cx - barW / 2;
    const y = pad.top + innerH - hgt;
    const r = Math.min(4, hgt);
    const isToday = p.key === today;
    // barra con extremo redondeado arriba y base recta
    const d = hgt > 0
      ? `M${x},${y + hgt} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${y + hgt} Z`
      : "";
    if (d) root.append(svg("path", { d, class: `chart__bar${isToday ? " is-today" : ""}` }));

    if (!dense || i % Math.ceil(points.length / 10) === 0 || i === points.length - 1) {
      const t = svg("text", { x: cx, y: H - 10, class: `chart__day${isToday ? " is-today" : ""}`, "text-anchor": "middle" });
      t.textContent = isToday ? "Hoy" : fmtDay(p.key);
      root.append(t);
    }

    const hit = svg("rect", { x: pad.left + band * i, y: pad.top, width: band, height: innerH, class: "chart__hit", tabindex: "0" });
    const show = () => {
      tip.hidden = false;
      tip.replaceChildren(h("b", {}, formatCLP(p.value)), h("span", {}, isToday ? "Hoy" : DAY_MONTH.format(parseDayKey(p.key))));
      tip.style.left = `${(cx / W) * 100}%`;
      tip.style.top = `${(y / H) * 100}%`;
    };
    hit.addEventListener("mouseenter", show);
    hit.addEventListener("focus", show);
    hit.addEventListener("mouseleave", () => { tip.hidden = true; });
    hit.addEventListener("blur", () => { tip.hidden = true; });
    root.append(hit);
  });

  const table = h("details", { class: "chart-table" },
    h("summary", {}, "Ver como tabla"),
    h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "Día"), h("th", {}, "Monto"))),
      h("tbody", {}, points.map(p => h("tr", {}, h("td", {}, p.key === today ? "Hoy" : DAY_MONTH.format(parseDayKey(p.key))), h("td", {}, formatCLP(p.value)))))));

  return h("div", { class: "chart-box" }, wrap, table);
}

/** Barras horizontales con etiqueta y monto (medios de pago, productos más vendidos). */
export function hbars(rows, { valueLabel = r => formatCLP(r.value) } = {}) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return h("ul", { class: "hbars" }, rows.map(r =>
    h("li", {},
      h("div", { class: "hbars__text" }, h("span", {}, r.label), h("b", {}, valueLabel(r))),
      h("div", { class: "hbars__track" }, h("div", { class: "hbars__fill", style: { width: `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%` } })))));
}
