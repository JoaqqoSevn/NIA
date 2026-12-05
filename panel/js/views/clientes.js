/* NIA Panel · Clientes: quién te compra, cuánto y cuándo fue la última vez. */
import { h, clear, icon, button, input, textarea, field, showErrors, openDialog, confirmDialog, emptyState, formatDayLabel } from "../ui.js";
import { formatCLP, customerStats, validateCustomer, normalize, whatsappNumber, dayKey } from "../domain.js";
import { orderCard } from "./pedido-form.js";

let query = "";
let sort = "recientes";

export function render(ctx) {
  const { data } = ctx;
  const rows = data.customers.map(c => ({ customer: c, stats: customerStats(c, data.orders) }));
  const listBox = h("div", { class: "customers" });

  const renderList = () => {
    clear(listBox);
    const q = normalize(query);
    const sorted = rows
      .filter(r => !q || normalize(r.customer.name).includes(q) || String(r.customer.phone ?? "").includes(q))
      .sort(sort === "top"
        ? (a, b) => b.stats.gastado - a.stats.gastado
        : (a, b) => String(b.stats.ultimo ?? "").localeCompare(String(a.stats.ultimo ?? "")));
    if (!data.customers.length) {
      listBox.append(emptyState({
        iconName: "users",
        title: "Todavía no tienes clientes guardados",
        text: "Se guardan solos cuando anotas un pedido con un nombre nuevo, o puedes agregarlos aquí.",
        action: button("Agregar cliente", { iconName: "plus", onClick: () => openCustomerForm(ctx) }),
      }));
      return;
    }
    if (!sorted.length) listBox.append(h("p", { class: "muted" }, "No encontramos a nadie con ese nombre."));
    sorted.forEach(r => listBox.append(customerRow(ctx, r)));
  };

  const search = input({ type: "search", value: query, placeholder: "Buscar por nombre o teléfono", "aria-label": "Buscar cliente" });
  search.addEventListener("input", () => { query = search.value; renderList(); });
  const sortChips = h("div", { class: "chips" }, [["recientes", "Más recientes"], ["top", "Los que más compran"]].map(([id, label]) =>
    h("button", { type: "button", class: "chip", "aria-pressed": String(sort === id), onclick: () => { sort = id; ctx.rerender(); } }, label)));

  renderList();
  return {
    title: "Clientes",
    subtitle: `${data.customers.length} clientes guardados. Toca uno para ver su historial.`,
    actions: [button("Nuevo cliente", { iconName: "plus", onClick: () => openCustomerForm(ctx) })],
    body: h("div", { class: "stack" }, h("div", { class: "toolbar" }, sortChips, h("div", { class: "search" }, search)), listBox),
  };
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
}

function customerRow(ctx, { customer, stats }) {
  const wa = whatsappNumber(customer.phone);
  return h("article", { class: "customer", tabindex: "0", role: "button", onclick: () => openCustomerDetail(ctx, customer),
    onkeydown: e => { if (e.key === "Enter") openCustomerDetail(ctx, customer); } },
  h("span", { class: "avatar", "aria-hidden": "true" }, initials(customer.name)),
  h("div", { class: "customer__text" }, h("b", {}, customer.name),
    h("small", {}, stats.pedidos ? `${stats.pedidos} ${stats.pedidos === 1 ? ctx.rubro.order : ctx.rubro.orders} · último ${formatDayLabel(dayKey(stats.ultimo), ctx.today).toLowerCase()}` : `Sin ${ctx.rubro.orders} todavía`)),
  h("b", { class: "customer__total" }, formatCLP(stats.gastado)),
  wa ? h("a", { class: "icon-btn icon-btn--wa", href: `https://wa.me/${wa}`, target: "_blank", rel: "noopener", "aria-label": `WhatsApp a ${customer.name}`, onclick: e => e.stopPropagation() }, icon("whatsapp", 20)) : null);
}

function openCustomerDetail(ctx, customer) {
  const orders = ctx.data.orders
    .filter(o => o.customer_id === customer.id)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 20);
  const stats = customerStats(customer, ctx.data.orders);
  const { close } = openDialog({
    title: customer.name,
    subtitle: customer.phone ?? "Sin teléfono",
    body: h("div", { class: "stack" },
      h("div", { class: "stats stats--3 stats--mini" },
        h("div", { class: "stat" }, h("span", { class: "stat__label" }, ctx.rubro.ordersTitle), h("strong", { class: "stat__value" }, String(stats.pedidos))),
        h("div", { class: "stat" }, h("span", { class: "stat__label" }, "Ha pagado"), h("strong", { class: "stat__value" }, formatCLP(stats.gastado))),
        h("div", { class: "stat" }, h("span", { class: "stat__label" }, "Promedio"), h("strong", { class: "stat__value" }, formatCLP(stats.pedidos ? stats.gastado / stats.pedidos : 0)))),
      customer.notes ? h("p", { class: "detail__notes" }, h("b", {}, "Notas: "), customer.notes) : null,
      orders.length ? h("div", { class: "order-list" }, orders.map(o => orderCard(ctx, o, { compact: true }))) : h("p", { class: "muted" }, `Aún no tiene ${ctx.rubro.orders}.`)),
    actions: [
      button("Editar", { variant: "line", iconName: "edit", onClick: () => { close(); openCustomerForm(ctx, customer); } }),
      button(ctx.rubro.newOrder, { iconName: "plus", onClick: () => { close(); ctx.actions.newOrder({ customer }); } }),
    ],
  });
}

export function openCustomerForm(ctx, customer = null) {
  const name = input({ value: customer?.name ?? "", autocomplete: "off" });
  const phone = input({ value: customer?.phone ?? "", type: "tel", inputmode: "tel", placeholder: "9 1234 5678" });
  const notes = textarea({ value: customer?.notes ?? "", rows: 2, placeholder: "Ej: alérgica al maní, prefiere retirar en la tarde" });
  const form = h("form", { class: "form", novalidate: true },
    field("Nombre", name, { name: "name" }),
    field("Teléfono", phone, { name: "phone", hint: "Con su número puedes escribirle por WhatsApp con un toque." }),
    field("Notas", notes, { name: "notes" }));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const result = validateCustomer({ name: name.value, phone: phone.value, notes: notes.value });
    if (!showErrors(form, result.ok ? {} : result.errors)) return;
    if (form.dataset.saving) return; // evita guardar dos veces con doble toque
    form.dataset.saving = "1";
    const saved = await ctx.mutate(
      () => (customer ? ctx.store.update("customers", customer.id, result.value) : ctx.store.create("customers", result.value)),
      { success: customer ? "Cambios guardados." : `${result.value.name} agregado a tus clientes.`, tables: ["customers"] });
    delete form.dataset.saving;
    if (saved) close(); // si falla, la ventana sigue abierta con lo que se escribió
  });

  const { close } = openDialog({
    title: customer ? "Editar cliente" : "Nuevo cliente",
    size: "sm",
    body: form,
    actions: [
      customer && ctx.isOwner ? button("Borrar", { variant: "ghost-danger", iconName: "trash", onClick: async () => {
        const ok = await confirmDialog(`Se borrará a ${customer.name} de tus clientes. Sus ${ctx.rubro.orders} se mantienen.`, { confirmLabel: "Sí, borrar", danger: true });
        if (!ok) return;
        close();
        await ctx.mutate(() => ctx.store.remove("customers", customer.id), { success: "Cliente borrado.", tables: ["customers", "orders"] });
      } }) : null,
      button(customer ? "Guardar cambios" : "Guardar cliente", { size: "lg", onClick: () => form.requestSubmit() }),
    ].filter(Boolean),
  });
  name.focus();
}
