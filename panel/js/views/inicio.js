/* NIA Panel · Inicio: lo que importa hoy, en una sola mirada. */
import { byGender } from "../rubros.js";
import { h, icon, button, emptyState, formatLongDay } from "../ui.js";
import { formatCLP, ordersForToday, cashForDay, summarizeCash, isClosed, isPendingPayment, periodReport, byDueDate } from "../domain.js";
import { orderCard } from "./pedido-form.js";
import { barChart } from "../charts.js";
import { bookingPath } from "../agenda.js";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Buenos días";
  if (hour < 20) return "Buenas tardes";
  return "Buenas noches";
}

function stat(label, value, { tone = "", hint, onClick } = {}) {
  return h(onClick ? "button" : "div", { class: `stat ${tone ? `stat--${tone}` : ""}`, type: onClick ? "button" : null, onclick: onClick },
    h("span", { class: "stat__label" }, label),
    h("strong", { class: "stat__value" }, value),
    hint ? h("small", { class: "stat__hint" }, hint) : null);
}

export function render(ctx) {
  const { rubro, data, today } = ctx;
  const todays = ordersForToday(data.orders, today);
  const pending = todays.filter(o => !isClosed(o));
  const toCollect = data.orders.filter(isPendingPayment);
  const cash = summarizeCash(cashForDay(data.orders, data.cash_movements, today));
  const week = periodReport(data.orders, data.cash_movements, today, 7);
  const soldOut = data.products.filter(p => p.sold_out);

  const stats = h("div", { class: "stats" },
    stat("Vendido hoy", formatCLP(cash.ventas), { tone: "accent", hint: "Cobrado en el día", onClick: () => ctx.navigate("caja") }),
    stat(`${rubro.ordersTitle} para hoy`, String(pending.length), { hint: pending.length === 1 ? "Falta 1 por terminar" : `Faltan ${pending.length} por terminar`, onClick: () => ctx.navigate("pedidos") }),
    stat("Por cobrar", formatCLP(toCollect.reduce((s, o) => s + o.total, 0)), { hint: `${toCollect.length} sin pagar`, onClick: () => ctx.navigate("pedidos") }),
    stat("Gastos de hoy", formatCLP(cash.gastos), { hint: "Anotados en caja", onClick: () => ctx.navigate("caja") }));

  const actions = h("div", { class: "big-actions" },
    button(rubro.newOrder, { size: "lg", iconName: "plus", onClick: () => ctx.actions.newOrder() }),
    button("Venta rápida", { variant: "line", size: "lg", iconName: "receipt", onClick: () => ctx.actions.newOrder({ quickSale: true }) }),
    button("Anotar gasto", { variant: "line", size: "lg", iconName: "cash", onClick: ctx.actions.newExpense }));

  const list = todays.length
    ? h("div", { class: "order-list" }, todays.map(o => orderCard(ctx, o)))
    : emptyState({
      iconName: "orders",
      title: `No hay ${rubro.orders} para hoy`,
      text: `Cuando anotes ${byGender(rubro, "un", "una")} ${rubro.order} para hoy, aparecerá aquí en orden de hora.`,
      action: button(rubro.newOrder, { iconName: "plus", onClick: () => ctx.actions.newOrder() }),
    });

  const alerts = soldOut.length
    ? h("div", { class: "notice" }, icon("help", 20),
      h("span", {}, `Marcado como “${rubro.soldOut.toLowerCase()}”: `, h("b", {}, soldOut.map(p => p.name).join(", ")), ". Actívalo cuando vuelvas a tenerlo."),
      button("Revisar", { variant: "link", onClick: () => ctx.navigate("productos") }))
    : null;

  const body = h("div", { class: "stack" },
    stats,
    actions,
    alerts,
    onlineCard(ctx),
    h("div", { class: "split" },
      h("section", { class: "card" },
        h("div", { class: "card__head" }, h("h2", {}, `Para hoy`), h("a", { href: "#/pedidos", class: "link" }, `Ver ${byGender(rubro, "todos los", "todas las")} ${rubro.orders}`)),
        list),
      h("section", { class: "card" },
        h("div", { class: "card__head" }, h("h2", {}, "Ventas de la semana"), h("a", { href: "#/reportes", class: "link" }, "Ver reportes")),
        h("p", { class: "card__big" }, formatCLP(week.ventas), h("small", {}, " en 7 días")),
        barChart(week.perDay.map(d => ({ key: d.key, value: d.ventas })), { today, label: "Ventas por día, últimos 7 días" }),
        week.bestDay?.ventas ? h("p", { class: "muted small" }, "Tu mejor día fue ", h("b", {}, formatLongDay(new Date(`${week.bestDay.key}T12:00`))), ` con ${formatCLP(week.bestDay.ventas)}.`) : null)));

  return {
    title: `${greeting()} 👋`,
    subtitle: `${ctx.business.name} · ${capitalize(formatLongDay(new Date()))}`,
    body,
  };
}

/** Próximas reservas que llegaron solas desde la página pública (solo rubros con agenda). */
function onlineCard(ctx) {
  const { rubro, data } = ctx;
  const path = rubro.bookingCategories ? bookingPath(ctx.business, ctx.store.mode) : null;
  if (!path) return null; // sin página de reservas activa no hay nada que mostrar
  const now = new Date();
  const upcoming = data.orders
    .filter(o => o.source === "online" && !isClosed(o) && o.due_at && new Date(o.due_at) >= now)
    .sort(byDueDate);
  const link = h("a", { href: path, class: "link", target: "_blank", rel: "noopener" }, "Ver mi página de reservas");
  return h("section", { class: "card" },
    h("div", { class: "card__head" }, h("h2", {}, `Reservas por internet`), link),
    upcoming.length
      ? [h("p", { class: "muted small" }, upcoming.length === 1 ? "1 cliente reservó solo, sin llamar." : `${upcoming.length} clientes reservaron solos, sin llamar.`),
        h("div", { class: "order-list" }, upcoming.slice(0, 4).map(o => orderCard(ctx, o)))]
      : h("p", { class: "muted" }, "Cuando alguien reserve desde tu página, aparecerá aquí."));
}

const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);
