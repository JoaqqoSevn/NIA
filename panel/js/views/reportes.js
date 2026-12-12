/* NIA Panel · Reportes: cómo le fue al negocio, explicado en palabras simples. */
import { byGender } from "../rubros.js";
import { h, button, icon, downloadText, formatLongDay } from "../ui.js";
import { formatCLP, periodReport, toCSV, dayKey, addDays, PAYMENT_METHODS } from "../domain.js";
import { barChart, hbars } from "../charts.js";

let days = 7;
const PERIODS = [[7, "7 días"], [30, "30 días"], [90, "3 meses"]];

export function render(ctx) {
  const { data, today, rubro } = ctx;
  const r = periodReport(data.orders, data.cash_movements, today, days);
  const prev = periodReport(data.orders, data.cash_movements, addDays(r.keys[0], -1), days);
  const change = prev.ventas ? Math.round(((r.ventas - prev.ventas) / prev.ventas) * 100) : null;

  const periods = h("div", { class: "chips", role: "tablist", "aria-label": "Periodo" }, PERIODS.map(([n, label]) =>
    h("button", { type: "button", role: "tab", class: "chip", "aria-selected": String(days === n), onclick: () => { days = n; ctx.rerender(); } }, label)));

  const kpi = (label, value, hint, tone = "") =>
    h("div", { class: `stat ${tone ? `stat--${tone}` : ""}` }, h("span", { class: "stat__label" }, label), h("strong", { class: "stat__value" }, value), hint ? h("small", { class: "stat__hint" }, hint) : null);

  const trend = change === null ? "Sin datos del periodo anterior" : change >= 0 ? `▲ ${change}% vs. periodo anterior` : `▼ ${Math.abs(change)}% vs. periodo anterior`;

  const insights = [
    r.bestDay?.ventas ? ["spark", h("span", {}, "Tu mejor día fue el ", h("b", {}, formatLongDay(new Date(`${r.bestDay.key}T12:00`))), ` con ${formatCLP(r.bestDay.ventas)} en ventas.`)] : null,
    r.topProducts[0] ? ["box", h("span", {}, "Lo que más dinero te dejó: ", h("b", {}, r.topProducts[0].name), ` (${r.topProducts[0].qty} vendidos).`)] : null,
    r.gastos > r.ingresos ? ["help", h("span", {}, "Ojo: en este periodo ", h("b", {}, "gastaste más de lo que entró"), ". Revisa tus gastos en Caja.")] : null,
    r.ticketPromedio ? ["receipt", h("span", {}, `Cada ${rubro.order} te deja en promedio `, h("b", {}, formatCLP(r.ticketPromedio)), ".")] : null,
  ].filter(Boolean);

  const exportCSV = () => {
    const from = r.keys[0];
    const rows = data.orders.filter(o => o.paid_at && dayKey(o.paid_at) >= from && o.status !== "cancelado");
    const csv = toCSV(rows, [
      { label: "N°", value: o => o.number },
      { label: "Fecha de pago", value: o => dayKey(o.paid_at) },
      { label: "Cliente", value: o => o.customer_name ?? "" },
      { label: "Detalle", value: o => (o.items ?? []).map(it => `${it.qty} x ${it.name}`).join(", ") },
      { label: "Medio de pago", value: o => PAYMENT_METHODS.find(m => m.id === o.payment_method)?.label ?? "" },
      { label: "Total", value: o => o.total },
    ]);
    downloadText(`ventas-${from}-a-${today}.csv`, csv);
  };

  return {
    title: "Reportes",
    subtitle: "Cómo le fue a tu negocio. Los montos cuentan lo que se cobró.",
    actions: [button("Descargar ventas (Excel)", { variant: "line", iconName: "download", onClick: exportCSV })],
    body: h("div", { class: "stack" },
      periods,
      h("div", { class: "stats" },
        kpi("Ventas", formatCLP(r.ventas), trend, "accent"),
        kpi("Gastos", formatCLP(r.gastos), "Anotados en caja"),
        kpi("Ganancia", formatCLP(r.ganancia), "Todo lo que entró menos gastos", r.ganancia >= 0 ? "good" : "bad"),
        kpi(`${rubro.ordersTitle} ${byGender(rubro, "cobrados", "cobradas")}`, String(r.pedidos), `Promedio ${formatCLP(r.ticketPromedio)}`)),
      insights.length ? h("section", { class: "card insights" }, h("h2", {}, "En simple"),
        h("ul", {}, insights.map(([i, text]) => h("li", {}, icon(i, 20), text)))) : null,
      h("section", { class: "card" }, h("div", { class: "card__head" }, h("h2", {}, "Ventas por día")),
        barChart(r.perDay.map(d => ({ key: d.key, value: d.ventas })), { today, label: `Ventas por día, últimos ${days} días`, width: 1100, height: 280 })),
      h("div", { class: "split" },
        h("section", { class: "card" }, h("div", { class: "card__head" }, h("h2", {}, `Lo más vendido`)),
          r.topProducts.length ? hbars(r.topProducts.map(p => ({ label: `${p.name} · ${p.qty}`, value: p.total }))) : h("p", { class: "muted" }, "Aún no hay ventas en este periodo.")),
        h("section", { class: "card" }, h("div", { class: "card__head" }, h("h2", {}, "Cómo te pagan")),
          hbars(r.byMethod.map(m => ({ label: m.label, value: m.total })))))),
  };
}

