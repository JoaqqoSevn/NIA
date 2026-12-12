/* NIA Panel · tarjeta, detalle y formulario de un pedido (o reserva). */
import { byGender } from "../rubros.js";
import { h, clear, icon, button, openDialog, confirmDialog, field, input, textarea, showErrors, choiceGroup, formatWhen, toast } from "../ui.js";
import { formatCLP, parseCLP, orderTotal, itemsSummary, isPaid, isPendingPayment, isClosed, nextStatus, validateOrder, normalize, whatsappNumber, dayKey, PAYMENT_METHODS } from "../domain.js";

const methodLabel = id => PAYMENT_METHODS.find(m => m.id === id)?.label ?? "Efectivo";

export function statusPill(rubro, status) {
  return h("span", { class: `pill pill--${status}` }, rubro.status[status] ?? status);
}

function payPill(order) {
  if (isPaid(order)) return h("span", { class: "pill pill--paid" }, icon("check", 14), "Pagado");
  return isPendingPayment(order) ? h("span", { class: "pill pill--unpaid" }, "Por cobrar") : null;
}

/** Tarjeta de pedido para las listas. Un toque abre el detalle; el botón avanza el estado. */
export function orderCard(ctx, order, { compact = false } = {}) {
  const { rubro } = ctx;
  const next = nextStatus(rubro.flow, order.status);
  const late = order.due_at && !isClosed(order) && new Date(order.due_at) < new Date();

  const advance = next && !compact
    ? button(rubro.advance[order.status] ?? "Avanzar", {
      variant: "soft",
      size: "sm",
      iconName: "check",
      onClick: e => {
        e.stopPropagation();
        changeStatus(ctx, order, next);
      },
    })
    : null;

  return h("article", { class: `order${late ? " order--late" : ""}`, tabindex: "0", role: "button",
    "aria-label": `${rubro.order} número ${order.number}`,
    onclick: () => openOrderDetail(ctx, order),
    onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openOrderDetail(ctx, order); } } },
  h("div", { class: "order__head" },
    h("span", { class: "order__num" }, `#${order.number}`),
    h("b", { class: "order__who" }, order.customer_name || "Sin nombre"),
    h("span", { class: "order__total" }, formatCLP(order.total))),
  h("p", { class: "order__items" }, itemsSummary(order.items)),
  h("div", { class: "order__foot" },
    h("span", { class: `order__when${late ? " is-late" : ""}` }, icon("clock", 16), late ? `Atrasado · ${formatWhen(order.due_at, ctx.today)}` : formatWhen(order.due_at, ctx.today)),
    h("span", { class: "order__pills" }, statusPill(rubro, order.status), payPill(order), onlinePill(order)),
    advance));
}

function onlinePill(order) {
  return order.source === "online" ? h("span", { class: "pill pill--online" }, icon("spark", 14), "Reservó en línea") : null;
}

function changeStatus(ctx, order, status) {
  return ctx.mutate(() => ctx.store.update("orders", order.id, { status }), {
    success: `#${order.number}: ${ctx.rubro.status[status]}`,
    tables: ["orders"],
  });
}

/* ---------- Detalle ---------- */

export function openOrderDetail(ctx, order) {
  const { rubro } = ctx;
  const next = nextStatus(rubro.flow, order.status);
  const phone = whatsappNumber(order.customer_phone);
  const message = rubro.readyMessage
    .replace("{nombre}", () => (order.customer_name || "").split(" ")[0])
    .replace("{numero}", () => String(order.number));

  const payBox = h("div", { class: "detail__pay" });
  const renderPay = () => {
    clear(payBox);
    if (isPaid(order)) {
      payBox.append(
        h("p", {}, icon("check", 18), h("span", {}, `Pagado con ${methodLabel(order.payment_method).toLowerCase()}`)),
        button("Deshacer pago", { variant: "link", onClick: async () => {
          close();
          await ctx.mutate(() => ctx.store.update("orders", order.id, { paid_at: null, payment_method: null }), { success: "Pago deshecho.", tables: ["orders"] });
        } }));
    } else if (isPendingPayment(order)) {
      payBox.append(h("p", { class: "detail__label" }, `¿Cómo pagó? (${formatCLP(order.total)})`),
        h("div", { class: "choices" }, PAYMENT_METHODS.map(m =>
          h("button", { type: "button", class: "choice", onclick: async () => {
            close();
            await ctx.mutate(() => ctx.store.update("orders", order.id, { paid_at: new Date().toISOString(), payment_method: m.id }), {
              success: `Pago registrado en caja: ${formatCLP(order.total)}`,
              tables: ["orders"],
            });
          } }, m.label))));
    }
  };
  renderPay();

  const lines = h("ul", { class: "lines" }, (order.items ?? []).map(it =>
    h("li", {}, h("span", {}, `${it.qty} × ${it.name}`), h("span", {}, formatCLP(it.price * it.qty)))),
  h("li", { class: "lines__total" }, h("span", {}, "Total"), h("span", {}, formatCLP(order.total))));

  const body = h("div", { class: "detail" },
    h("div", { class: "detail__row" }, statusPill(rubro, order.status), payPill(order), onlinePill(order)),
    h("dl", { class: "detail__info" },
      h("div", {}, h("dt", {}, "Cliente"), h("dd", {}, order.customer_name || "Sin nombre")),
      h("div", {}, h("dt", {}, rubro.dueShort), h("dd", {}, formatWhen(order.due_at, ctx.today))),
      order.customer_phone ? h("div", {}, h("dt", {}, "Teléfono"), h("dd", {}, order.customer_phone)) : null),
    lines,
    order.notes ? h("p", { class: "detail__notes" }, h("b", {}, "Notas: "), order.notes) : null,
    payBox,
    phone ? h("a", { class: "btn btn--wa btn--block", target: "_blank", rel: "noopener",
      href: `https://wa.me/${phone}?text=${encodeURIComponent(message)}` }, icon("whatsapp", 20), h("span", {}, "Avisar por WhatsApp")) : null,
    next ? button(rubro.advance[order.status] ?? "Avanzar", { size: "lg", iconName: "check", class: "btn btn--primary btn--lg btn--block",
      onClick: async () => { close(); await changeStatus(ctx, order, next); } }) : null);

  const { close } = openDialog({
    title: `${capitalize(rubro.order)} #${order.number}`,
    subtitle: order.created_at ? `Anotado ${formatWhen(order.created_at, ctx.today).toLowerCase()}` : null,
    body,
    actions: [
      ctx.isOwner && button("Borrar", { variant: "ghost-danger", iconName: "trash", onClick: async () => {
        const ok = await confirmDialog(`Se borrará ${byGender(rubro, "el", "la")} ${rubro.order} #${order.number} y no se puede recuperar. Si solo no se hizo, mejor usa "Cancelar".`, { confirmLabel: "Sí, borrar", danger: true });
        if (!ok) return;
        close();
        await ctx.mutate(() => ctx.store.remove("orders", order.id), { success: `${capitalize(rubro.order)} ${byGender(rubro, "borrado", "borrada")}.`, tables: ["orders"] });
      } }),
      order.status !== "cancelado" && !isClosed(order)
        ? button(`Cancelar ${rubro.order}`, { variant: "ghost", onClick: async () => {
          const ok = await confirmDialog(`¿Cancelar ${byGender(rubro, "el", "la")} ${rubro.order} #${order.number}? Quedará en tu historial como ${byGender(rubro, "cancelado", "cancelada")}.`, { confirmLabel: "Sí, cancelar" });
          if (!ok) return;
          close();
          await changeStatus(ctx, order, "cancelado");
        } })
        : null,
      button("Editar", { variant: "line", iconName: "edit", onClick: () => { close(); openOrderForm(ctx, order); } }),
    ].filter(Boolean),
  });
}

const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- Formulario ---------- */

const pad = n => String(n).padStart(2, "0");
const localTime = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function nextRoundHour() {
  const d = new Date();
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return `${pad(Math.min(d.getHours(), 21))}:00`;
}

/**
 * @param {object} ctx
 * @param {object|null} order  pedido a editar, o null para uno nuevo
 * @param {{ quickSale?: boolean, customer?: object }} [preset]
 */
export function openOrderForm(ctx, order = null, preset = {}) {
  const { rubro, data } = ctx;
  const quick = Boolean(preset.quickSale) && !order;
  let lines = (order?.items ?? []).map(it => ({ ...it }));
  let payment = order?.payment_method ?? (quick ? "efectivo" : "pendiente");
  let customerId = order?.customer_id ?? preset.customer?.id ?? null;

  /* Cliente */
  const listId = "customers-list";
  const name = input({ value: order?.customer_name ?? preset.customer?.name ?? "", list: listId, placeholder: "Ej: María José", autocomplete: "off" });
  const phone = input({ value: order?.customer_phone ?? preset.customer?.phone ?? "", type: "tel", inputmode: "tel", placeholder: "9 1234 5678" });
  const datalist = h("datalist", { id: listId }, data.customers.map(c => h("option", { value: c.name })));
  const saveCustomer = h("input", { type: "checkbox", checked: true });
  const saveRow = h("label", { class: "check", hidden: true }, saveCustomer, h("span", {}, "Guardar en mis clientes"));

  const syncCustomer = () => {
    const match = data.customers.find(c => normalize(c.name) === normalize(name.value));
    customerId = match?.id ?? null;
    if (match && !phone.value) phone.value = match.phone ?? "";
    saveRow.hidden = Boolean(match) || !name.value.trim();
  };
  name.addEventListener("change", syncCustomer);
  name.addEventListener("input", syncCustomer);

  /* Productos */
  const totalEl = h("strong", { class: "sum__value" }, formatCLP(0));
  const linesEl = h("ul", { class: "picked" });
  const grid = h("div", { class: "picker__grid" });
  const search = input({ type: "search", placeholder: `Buscar ${rubro.item}…`, "aria-label": `Buscar ${rubro.item}` });

  const renderLines = () => {
    clear(linesEl);
    if (!lines.length) linesEl.append(h("li", { class: "picked__empty" }, `Toca un ${rubro.item} de la lista para agregarlo.`));
    lines.forEach((it, i) => {
      const setQty = qty => {
        lines = qty <= 0 ? lines.filter((_, j) => j !== i) : lines.map((l, j) => (j === i ? { ...l, qty: Math.min(qty, 999) } : l));
        renderLines();
      };
      linesEl.append(h("li", {},
        h("span", { class: "picked__name" }, it.name, h("small", {}, formatCLP(it.price))),
        h("span", { class: "stepper" },
          h("button", { type: "button", "aria-label": `Quitar uno de ${it.name}`, onclick: () => setQty(it.qty - 1) }, icon(it.qty === 1 ? "trash" : "minus", 18)),
          h("output", {}, String(it.qty)),
          h("button", { type: "button", "aria-label": `Agregar uno de ${it.name}`, onclick: () => setQty(it.qty + 1) }, icon("plus", 18))),
        h("b", { class: "picked__sub" }, formatCLP(it.price * it.qty))));
    });
    totalEl.textContent = formatCLP(orderTotal(lines));
  };

  const addProduct = p => {
    const found = lines.find(l => l.product_id === p.id);
    lines = found ? lines.map(l => (l === found ? { ...l, qty: l.qty + 1 } : l)) : [...lines, { product_id: p.id, name: p.name, price: p.price, qty: 1 }];
    renderLines();
  };

  const renderGrid = () => {
    clear(grid);
    const q = normalize(search.value);
    const items = data.products.filter(p => !q || normalize(p.name).includes(q) || normalize(p.category).includes(q))
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    if (!items.length) grid.append(h("p", { class: "muted" }, `No hay ${rubro.items} con ese nombre.`));
    items.forEach(p => grid.append(
      h("button", { type: "button", class: "pick", disabled: p.sold_out, onclick: () => addProduct(p) },
        h("b", {}, p.name), h("span", {}, p.sold_out ? rubro.soldOut : formatCLP(p.price)))));
  };
  search.addEventListener("input", renderGrid);

  const customName = input({ placeholder: "Ej: Vela de cumpleaños" });
  const customPrice = input({ inputmode: "numeric", placeholder: "Precio" });
  const custom = h("details", { class: "custom" },
    h("summary", {}, `Agregar algo que no está en la lista`),
    h("div", { class: "custom__row" }, customName, customPrice,
      button("Agregar", { variant: "line", size: "sm", onClick: () => {
        const price = parseCLP(customPrice.value);
        if (!customName.value.trim() || price === null) return toast("Escribe nombre y precio.", { type: "error" });
        lines = [...lines, { product_id: null, name: customName.value.trim(), price, qty: 1 }];
        customName.value = "";
        customPrice.value = "";
        renderLines();
      } })));

  /* Fecha */
  const dueDate = input({ type: "date", value: order?.due_at ? dayKey(order.due_at) : ctx.today });
  const dueTime = input({ type: "time", value: order?.due_at ? localTime(order.due_at) : nextRoundHour(), step: 300 });
  const notes = textarea({ value: order?.notes ?? "", placeholder: "Ej: escribir “Feliz cumpleaños Ana” en la torta", rows: 2 });

  const payOptions = [{ value: "pendiente", label: "Todavía no" }, ...PAYMENT_METHODS.map(m => ({ value: m.id, label: m.label }))];
  const payChoices = choiceGroup("payment", quick ? payOptions.slice(1) : payOptions, payment, v => { payment = v; });

  const form = h("form", { class: "form order-form", novalidate: true },
    h("section", { class: "form__sec" },
      h("h3", {}, h("span", { class: "step-n" }, "1"), quick ? "¿Qué compró?" : `¿Qué ${rubro.item === "servicio" ? "servicio quiere" : "pidió"}?`),
      h("div", { class: "picker" }, search, grid),
      custom,
      h("div", { class: "field", dataset: { field: "items" } }, linesEl, h("small", { class: "field__error", "aria-live": "polite" }))),
    h("section", { class: "form__sec" },
      h("h3", {}, h("span", { class: "step-n" }, "2"), quick ? "Cliente (opcional)" : "¿Para quién?"),
      h("div", { class: "form__grid" }, field("Nombre", name, { name: "customer_name" }), field("Teléfono (opcional)", phone, { name: "customer_phone" })),
      datalist, saveRow),
    quick ? null : h("section", { class: "form__sec" },
      h("h3", {}, h("span", { class: "step-n" }, "3"), `¿${rubro.dueLabel}?`),
      h("div", { class: "form__grid" }, field("Día", dueDate, { name: "due_date" }), field("Hora", dueTime, { name: "due_time" })),
      field("Notas (opcional)", notes, { name: "notes" })),
    h("section", { class: "form__sec" },
      h("h3", {}, h("span", { class: "step-n" }, quick ? "3" : "4"), "¿Ya pagó?"),
      payChoices));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const paid = payment !== "pendiente";
    const result = validateOrder({
      customer_id: customerId,
      customer_name: name.value,
      customer_phone: phone.value,
      items: lines,
      due_date: quick ? null : dueDate.value,
      due_time: dueTime.value,
      notes: quick ? null : notes.value,
      status: order?.status ?? (quick ? rubro.flow[rubro.flow.length - 1] : "nuevo"),
      payment_method: paid ? payment : null,
      paid_at: paid ? (order?.paid_at ?? new Date().toISOString()) : null,
    });
    if (!showErrors(form, result.ok ? {} : result.errors)) return;
    const value = quick ? { ...result.value, due_at: new Date().toISOString() } : result.value;

    if (form.dataset.saving) return; // evita guardar dos veces con doble toque
    form.dataset.saving = "1";
    const saved = await ctx.mutate(async () => {
      let customer_id = value.customer_id;
      if (!customer_id && value.customer_name && saveCustomer.checked && !saveRow.hidden) {
        const created = await ctx.store.create("customers", { name: value.customer_name, phone: value.customer_phone, notes: null });
        customer_id = created.id;
        customerId = created.id; // si el pedido falla y se reintenta, no se duplica el cliente
        saveRow.hidden = true;
      }
      const row = { ...value, customer_id };
      return order ? ctx.store.update("orders", order.id, row) : ctx.store.create("orders", row);
    }, {
      success: order ? "Cambios guardados." : quick ? `Venta registrada: ${formatCLP(value.total)}` : `${capitalize(rubro.order)} ${byGender(rubro, "guardado", "guardada")}.`,
      tables: ["orders", "customers"],
    });
    delete form.dataset.saving;
    if (saved) close(); // si falla, la ventana sigue abierta con lo que se escribió
  });

  const { close } = openDialog({
    title: order ? `Editar ${rubro.order} #${order.number}` : quick ? "Venta rápida" : rubro.newOrder,
    subtitle: quick ? "Para una compra que se pagó en el momento." : null,
    size: "lg",
    body: form,
    actions: [
      h("div", { class: "sum" }, h("span", {}, "Total"), totalEl),
      button(order ? "Guardar cambios" : quick ? "Registrar venta" : `Guardar ${rubro.order}`, { size: "lg", onClick: () => form.requestSubmit() }),
    ],
  });

  renderGrid();
  renderLines();
  syncCustomer();
}
