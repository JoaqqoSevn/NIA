/* NIA Panel · Pedidos (o Reservas): listas por día y por estado de pago. */
import { byGender } from "../rubros.js";
import { h, clear, button, input, emptyState, formatDayLabel } from "../ui.js";
import { filterOrders, ordersForToday, isClosed, isPendingPayment, dayKey } from "../domain.js";
import { orderCard } from "./pedido-form.js";

let filter = "hoy";
let query = "";

const FILTERS = rubro => [
  { id: "hoy", label: "Para hoy", count: (orders, today) => ordersForToday(orders, today).filter(o => !isClosed(o)).length },
  { id: "proximos", label: "Próximos días" },
  { id: "porcobrar", label: "Por cobrar", count: orders => orders.filter(isPendingPayment).length },
  { id: "todos", label: `${byGender(rubro, "Todos los", "Todas las")} ${rubro.orders}` },
];

export function render(ctx) {
  const { rubro, data, today } = ctx;
  const listBox = h("div", { class: "order-list" });

  const chips = h("div", { class: "chips", role: "tablist", "aria-label": "Filtrar" });
  const renderChips = () => {
    clear(chips);
    FILTERS(rubro).forEach(f => {
      const n = f.count?.(data.orders, today);
      chips.append(h("button", { type: "button", role: "tab", class: "chip", "aria-selected": String(filter === f.id),
        onclick: () => { filter = f.id; renderChips(); renderList(); } },
      f.label, n ? h("span", { class: "chip__n" }, String(n)) : null));
    });
  };

  const renderList = () => {
    clear(listBox);
    const orders = filterOrders(data.orders, filter, today, query);
    if (!orders.length) {
      listBox.append(emptyState({
        iconName: "orders",
        title: query ? "No encontramos nada" : filter === "porcobrar" ? "¡Todo cobrado!" : `No hay ${rubro.orders} aquí`,
        text: query ? "Prueba con otro nombre o número." : `Usa el botón “${rubro.newOrder}” para anotar uno.`,
      }));
      return;
    }
    // Agrupar por día para que se lea como una agenda
    let lastDay = null;
    orders.forEach(o => {
      const key = dayKey(o.due_at ?? o.created_at);
      if (filter !== "hoy" && key !== lastDay) {
        listBox.append(h("h3", { class: "day-head" }, formatDayLabel(key, today)));
        lastDay = key;
      }
      listBox.append(orderCard(ctx, o));
    });
  };

  const search = input({ type: "search", value: query, placeholder: "Buscar por nombre, número o producto", "aria-label": `Buscar ${rubro.orders}` });
  search.addEventListener("input", () => { query = search.value; renderList(); });

  renderChips();
  renderList();

  return {
    title: rubro.ordersTitle,
    subtitle: `Toca ${byGender(rubro, "un", "una")} ${rubro.order} para ver el detalle, ${byGender(rubro, "cobrarlo", "cobrarla")} o avisar por WhatsApp.`,
    actions: [button(rubro.newOrder, { iconName: "plus", onClick: () => ctx.actions.newOrder() })],
    body: h("div", { class: "stack" }, h("div", { class: "toolbar" }, chips, h("div", { class: "search" }, search)), listBox),
  };
}
