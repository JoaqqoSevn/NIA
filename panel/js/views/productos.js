/* NIA Panel · Productos o servicios: precios, categorías y "agotado" con un toque. */
import { byGender } from "../rubros.js";
import { h, clear, icon, button, input, textarea, field, showErrors, openDialog, confirmDialog, emptyState } from "../ui.js";
import { formatCLP, validateProduct, normalize } from "../domain.js";

let category = "todas";
let query = "";

export function render(ctx) {
  const { rubro, data } = ctx;
  const categories = [...new Set(data.products.map(p => p.category))].sort((a, b) => a.localeCompare(b));
  if (category !== "todas" && !categories.includes(category)) category = "todas";

  const grid = h("div", { class: "products" });
  const chips = h("div", { class: "chips" });

  const renderChips = () => {
    clear(chips);
    ["todas", ...categories].forEach(c => chips.append(
      h("button", { type: "button", class: "chip", "aria-pressed": String(category === c), onclick: () => { category = c; renderChips(); renderGrid(); } },
        c === "todas" ? "Todas" : c)));
  };

  const renderGrid = () => {
    clear(grid);
    const q = normalize(query);
    const items = data.products
      .filter(p => category === "todas" || p.category === category)
      .filter(p => !q || normalize(p.name).includes(q))
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

    if (!data.products.length) {
      grid.append(emptyState({
        iconName: "box",
        title: `Todavía no tienes ${rubro.items}`,
        text: `Agrega tu primer ${rubro.item} con su precio. Después podrás usarlo en cada ${rubro.order}.`,
        action: button(`Agregar ${rubro.item}`, { iconName: "plus", onClick: () => openProductForm(ctx) }),
      }));
      return;
    }
    if (!items.length) {
      grid.append(h("p", { class: "muted" }, "No hay resultados con ese nombre."));
      return;
    }
    items.forEach(p => grid.append(productCard(ctx, p)));
  };

  const search = input({ type: "search", value: query, placeholder: `Buscar ${rubro.item}`, "aria-label": `Buscar ${rubro.item}` });
  search.addEventListener("input", () => { query = search.value; renderGrid(); });

  renderChips();
  renderGrid();

  const soldOut = data.products.filter(p => p.sold_out).length;
  return {
    title: rubro.itemsTitle,
    subtitle: `${data.products.length} ${rubro.items}${soldOut ? ` · ${soldOut} ${rubro.soldOut.toLowerCase()}` : ""}. Usa el interruptor para marcar lo que no tienes hoy.`,
    actions: [button(`Nuevo ${rubro.item}`, { iconName: "plus", onClick: () => openProductForm(ctx) })],
    body: h("div", { class: "stack" }, h("div", { class: "toolbar" }, chips, h("div", { class: "search" }, search)), grid),
  };
}

function productCard(ctx, p) {
  const toggle = h("label", { class: "switch" },
    h("input", { type: "checkbox", role: "switch", checked: !p.sold_out, onchange: e =>
      ctx.mutate(() => ctx.store.update("products", p.id, { sold_out: !e.target.checked }), {
        success: e.target.checked ? `${p.name}: disponible` : `${p.name}: ${ctx.rubro.soldOut.toLowerCase()}`,
        tables: ["products"],
      }) }),
    h("span", { class: "switch__ui", "aria-hidden": "true" }),
    h("span", { class: "switch__text" }, p.sold_out ? ctx.rubro.soldOut : "Disponible"));

  return h("article", { class: `product${p.sold_out ? " is-out" : ""}` },
    h("div", { class: "product__top" }, h("span", { class: "product__cat" }, p.category),
      h("button", { type: "button", class: "icon-btn", "aria-label": `Editar ${p.name}`, onclick: () => openProductForm(ctx, p) }, icon("edit", 18))),
    h("h3", { class: "product__name" }, p.name),
    p.description ? h("p", { class: "product__desc" }, p.description) : null,
    h("div", { class: "product__foot" }, h("strong", { class: "product__price" }, formatCLP(p.price)), toggle));
}

export function openProductForm(ctx, product = null) {
  const { rubro, data } = ctx;
  const existing = [...new Set([...rubro.categories, ...data.products.map(p => p.category)])];

  const name = input({ value: product?.name ?? "", placeholder: rubro.id === "barberia" ? "Ej: Corte + barba" : "Ej: Torta tres leches" });
  const price = input({ value: product ? String(product.price) : "", inputmode: "numeric", placeholder: "Ej: 12990" });
  const cat = input({ value: product?.category ?? (category !== "todas" ? category : existing[0]), list: "cat-list" });
  const desc = textarea({ value: product?.description ?? "", rows: 2, placeholder: "Opcional. Ej: para 15 personas, sin gluten…" });
  const pricePreview = h("small", { class: "field__hint" });
  const updatePreview = () => {
    const v = validateProduct({ name: "x", price: price.value }).value?.price;
    pricePreview.textContent = v !== undefined ? `Se verá así: ${formatCLP(v)}` : "Solo números, sin puntos ni signo $.";
  };
  price.addEventListener("input", updatePreview);
  updatePreview();

  const form = h("form", { class: "form", novalidate: true },
    field("Nombre", name, { name: "name" }),
    h("div", { class: "form__grid" },
      h("div", {}, field("Precio", price, { name: "price" }), pricePreview),
      field("Categoría", cat, { name: "category", hint: "Elige una o escribe una nueva." })),
    h("datalist", { id: "cat-list" }, existing.map(c => h("option", { value: c }))),
    field("Descripción", desc, { name: "description" }));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const result = validateProduct({ name: name.value, price: price.value, category: cat.value, description: desc.value, sold_out: product?.sold_out });
    if (!showErrors(form, result.ok ? {} : result.errors)) return;
    if (form.dataset.saving) return; // evita guardar dos veces con doble toque
    form.dataset.saving = "1";
    const saved = await ctx.mutate(
      () => (product ? ctx.store.update("products", product.id, result.value) : ctx.store.create("products", result.value)),
      { success: product ? "Cambios guardados." : `${result.value.name} agregado.`, tables: ["products"] });
    delete form.dataset.saving;
    if (saved) close(); // si falla, la ventana sigue abierta con lo que se escribió
  });

  const { close } = openDialog({
    title: product ? `Editar ${rubro.item}` : `Nuevo ${rubro.item}`,
    body: form,
    actions: [
      product && ctx.isOwner ? button("Borrar", { variant: "ghost-danger", iconName: "trash", onClick: async () => {
        const ok = await confirmDialog(`Se borrará "${product.name}". ${byGender(rubro, "Los", "Las")} ${rubro.orders} ${byGender(rubro, "antiguos", "antiguas")} lo seguirán mostrando. Si solo no lo tienes hoy, mejor márcalo como "${rubro.soldOut.toLowerCase()}".`, { confirmLabel: "Sí, borrar", danger: true });
        if (!ok) return;
        close();
        await ctx.mutate(() => ctx.store.remove("products", product.id), { success: "Borrado.", tables: ["products"] });
      } }) : null,
      button(product ? "Guardar cambios" : `Agregar ${rubro.item}`, { size: "lg", onClick: () => form.requestSubmit() }),
    ].filter(Boolean),
  });
  name.focus();
}
