/* NIA Panel · Caja: lo que entró y salió cada día, y cuánto debería haber en efectivo. */
import { h, icon, button, input, field, showErrors, openDialog, confirmDialog, choiceGroup, emptyState, formatDayLabel, formatTime } from "../ui.js";
import { formatCLP, cashForDay, summarizeCash, validateMovement, addDays, PAYMENT_METHODS } from "../domain.js";
import { openOrderDetail } from "./pedido-form.js";

let selectedDay = null;

export function render(ctx) {
  const { data, today } = ctx;
  const day = selectedDay && selectedDay <= today ? selectedDay : today;
  const entries = cashForDay(data.orders, data.cash_movements, day);
  const s = summarizeCash(entries);

  const go = delta => () => {
    selectedDay = addDays(day, delta);
    ctx.rerender();
  };

  const nav = h("div", { class: "daynav" },
    h("button", { type: "button", class: "icon-btn", "aria-label": "Día anterior", onclick: go(-1) }, icon("left")),
    h("label", { class: "daynav__label" }, h("b", {}, formatDayLabel(day, today)),
      h("input", { type: "date", class: "daynav__date", value: day, max: today, "aria-label": "Elegir día",
        onchange: e => { if (e.target.value) { selectedDay = e.target.value; ctx.rerender(); } } })),
    h("button", { type: "button", class: "icon-btn", "aria-label": "Día siguiente", disabled: day >= today, onclick: go(1) }, icon("right")),
    day !== today ? button("Volver a hoy", { variant: "link", onClick: () => { selectedDay = null; ctx.rerender(); } }) : null);

  const summary = h("div", { class: "stats stats--3" },
    h("div", { class: "stat stat--good" }, h("span", { class: "stat__label" }, "Entró"), h("strong", { class: "stat__value" }, formatCLP(s.ingresos)), h("small", { class: "stat__hint" }, `${formatCLP(s.ventas)} en ventas`)),
    h("div", { class: "stat stat--bad" }, h("span", { class: "stat__label" }, "Salió"), h("strong", { class: "stat__value" }, formatCLP(s.gastos)), h("small", { class: "stat__hint" }, "Gastos anotados")),
    h("div", { class: `stat ${s.balance >= 0 ? "stat--accent" : "stat--bad"}` }, h("span", { class: "stat__label" }, "Quedó"), h("strong", { class: "stat__value" }, formatCLP(s.balance)), h("small", { class: "stat__hint" }, "Entró menos salió")));

  const methods = h("section", { class: "card" },
    h("div", { class: "card__head" }, h("h2", {}, "Cuadre de caja"), h("span", { class: "help-tip" }, icon("help", 16), "Compara esto con lo que cuentas al cerrar")),
    h("ul", { class: "methods" }, PAYMENT_METHODS.map(m =>
      h("li", { class: m.id === "efectivo" ? "is-main" : "" },
        h("span", {}, m.id === "efectivo" ? "Efectivo en la caja" : m.label),
        h("b", {}, formatCLP(s.byMethod[m.id] ?? 0))))));

  const list = entries.length
    ? h("ul", { class: "moves" }, entries.map(e => moveRow(ctx, e)))
    : emptyState({ iconName: "cash", title: "Sin movimientos este día", text: "Las ventas cobradas aparecen solas. Los gastos los anotas tú con el botón de arriba." });

  return {
    title: "Caja",
    subtitle: "Las ventas cobradas se anotan solas. Tú solo anotas los gastos y otros ingresos.",
    actions: [
      button("Anotar gasto", { iconName: "minus", onClick: () => openMovementForm(ctx, "gasto", day) }),
      button("Otro ingreso", { variant: "line", iconName: "plus", onClick: () => openMovementForm(ctx, "ingreso", day) }),
    ],
    body: h("div", { class: "stack" }, nav, summary,
      h("div", { class: "split split--wide" },
        h("section", { class: "card" }, h("div", { class: "card__head" }, h("h2", {}, "Movimientos")), list),
        methods)),
  };
}

function moveRow(ctx, e) {
  const isOut = e.kind === "gasto";
  const method = PAYMENT_METHODS.find(m => m.id === e.method)?.label ?? "";
  const open = () => {
    if (e.source === "pedido") {
      const order = ctx.data.orders.find(o => o.id === e.order_id);
      if (order) openOrderDetail(ctx, order);
      return;
    }
    removeMovement(ctx, e);
  };
  return h("li", { class: `move move--${e.kind}` },
    h("span", { class: "move__icon" }, icon(isOut ? "minus" : e.source === "pedido" ? "receipt" : "plus", 18)),
    h("span", { class: "move__text" }, h("b", {}, e.concept), h("small", {}, [e.at ? formatTime(e.at) : null, method].filter(Boolean).join(" · "))),
    h("b", { class: "move__amount" }, `${isOut ? "−" : "+"}${formatCLP(e.amount)}`),
    e.source === "pedido" || ctx.isOwner
      ? h("button", { type: "button", class: "icon-btn", "aria-label": e.source === "pedido" ? "Ver pedido" : `Borrar ${e.concept}`, onclick: open },
        icon(e.source === "pedido" ? "right" : "trash", 18))
      : null);
}

async function removeMovement(ctx, e) {
  const ok = await confirmDialog(`¿Borrar "${e.concept}" por ${formatCLP(e.amount)}?`, { confirmLabel: "Sí, borrar", danger: true });
  if (!ok) return;
  await ctx.mutate(() => ctx.store.remove("cash_movements", e.id), { success: "Movimiento borrado.", tables: ["cash_movements"] });
}

const SUGGESTIONS = {
  gasto: ["Insumos", "Arriendo", "Luz", "Agua", "Gas", "Sueldos", "Transporte"],
  ingreso: ["Aporte de caja", "Venta por fuera", "Propina"],
};

export function openMovementForm(ctx, kind = "gasto", day = ctx.today) {
  let method = "efectivo";
  const amount = input({ inputmode: "numeric", placeholder: "Ej: 15000" });
  const concept = input({ placeholder: kind === "gasto" ? "Ej: harina y huevos" : "Ej: aporte para sencillo" });
  const date = input({ type: "date", value: day, max: ctx.today });
  const chips = h("div", { class: "chips chips--sm" }, SUGGESTIONS[kind].map(s =>
    h("button", { type: "button", class: "chip", onclick: () => { concept.value = s; concept.focus(); } }, s)));

  const form = h("form", { class: "form", novalidate: true },
    field("Monto", amount, { name: "amount", hint: "Solo números, sin puntos." }),
    field(kind === "gasto" ? "¿En qué se gastó?" : "¿De dónde viene?", concept, { name: "concept" }),
    chips,
    h("div", { class: "field" }, h("span", { class: "field__label" }, "¿Cómo se pagó?"),
      choiceGroup("method", PAYMENT_METHODS.map(m => ({ value: m.id, label: m.label })), method, v => { method = v; })),
    field("Día", date, { name: "happened_on" }));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const result = validateMovement({ kind, amount: amount.value, concept: concept.value, method, happened_on: date.value });
    if (!showErrors(form, result.ok ? {} : result.errors)) return;
    if (form.dataset.saving) return; // evita guardar dos veces con doble toque
    form.dataset.saving = "1";
    const saved = await ctx.mutate(() => ctx.store.create("cash_movements", result.value), {
      success: kind === "gasto" ? `Gasto anotado: ${formatCLP(result.value.amount)}` : `Ingreso anotado: ${formatCLP(result.value.amount)}`,
      tables: ["cash_movements"],
    });
    delete form.dataset.saving;
    if (saved) close(); // si falla, la ventana sigue abierta con lo que se escribió
  });

  const { close } = openDialog({
    title: kind === "gasto" ? "Anotar un gasto" : "Anotar otro ingreso",
    subtitle: kind === "gasto" ? "Todo lo que sale de la caja: compras, cuentas, sueldos." : "Plata que entra y no es una venta del panel.",
    size: "sm",
    body: form,
    actions: [button(kind === "gasto" ? "Guardar gasto" : "Guardar ingreso", { size: "lg", onClick: () => form.requestSubmit() })],
  });
  amount.focus();
}
