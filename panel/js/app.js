/* NIA Panel · arranque, inicio de sesión, menú y navegación. */
import { createStore, isSupabaseConfigured } from "./store/index.js";
import { getRubro, RUBROS, byGender } from "./rubros.js";
import { dayKey } from "./domain.js";
import { h, clear, icon, button, toast, openDialog, field, input, showErrors } from "./ui.js";
import { SUPPORT } from "./config.js";
import { DEMO_CLIENTS, demoClientId, brandFor } from "./clientes-demo.js";
import { applyBrand, assetUrl } from "./marca.js";
import * as inicio from "./views/inicio.js";
import * as pedidos from "./views/pedidos.js";
import * as productos from "./views/productos.js";
import * as caja from "./views/caja.js";
import * as clientes from "./views/clientes.js";
import * as reportes from "./views/reportes.js";
import * as ajustes from "./views/ajustes.js";
import { openOrderForm } from "./views/pedido-form.js";
import { openMovementForm } from "./views/caja.js";
import { openProductForm } from "./views/productos.js";
import { openCustomerForm } from "./views/clientes.js";

const ROUTES = {
  inicio: { view: inicio, label: "Inicio", iconName: "home" },
  pedidos: { view: pedidos, label: r => r.ordersTitle, iconName: "orders" },
  productos: { view: productos, label: r => r.itemsTitle, iconName: "box" },
  caja: { view: caja, label: "Caja", iconName: "cash" },
  clientes: { view: clientes, label: "Clientes", iconName: "users" },
  reportes: { view: reportes, label: "Reportes", iconName: "chart" },
  ajustes: { view: ajustes, label: "Ajustes", iconName: "settings" },
};
const TABLES = ["products", "customers", "orders", "cash_movements"];
const root = document.getElementById("app");

const routeLabel = (key, rubro) => {
  const label = ROUTES[key].label;
  return typeof label === "function" ? label(rubro) : label;
};

/* ---------- Arranque ---------- */

async function boot() {
  let store;
  try {
    store = await createStore();
  } catch (error) {
    console.error(error); // detalle técnico para soporte; el usuario ve un mensaje simple
    return renderFatal("No se pudo conectar con el panel. Revisa tu conexión a internet y recarga la página.");
  }

  // Demo de un negocio puntual (?demo=bluptica): entra directo con sus datos
  const clientId = store.mode === "demo" ? demoClientId() : null;
  if (clientId) {
    const current = await store.loadBusiness().catch(() => null);
    if (current?.demo_client !== clientId) await store.startDemo(DEMO_CLIENTS[clientId].rubro, clientId);
    return startApp(store);
  }

  store.auth.onRecovery(() => askNewPassword(store));
  const session = await store.auth.session().catch(() => null);
  if (!session) return store.mode === "demo" ? renderDemoWelcome(store) : renderLogin(store);
  return startApp(store);
}

function renderFatal(message, store) {
  clear(root).append(
    h("div", { class: "auth" }, h("div", { class: "auth__card" }, brand(), h("h1", {}, "Ups, algo falló"), h("p", { class: "auth__lead" }, message),
      h("div", { class: "big-actions" },
        button("Recargar", { onClick: () => location.reload() }),
        store ? button("Cerrar sesión", { variant: "line", onClick: async () => { await store.auth.signOut(); boot(); } }) : null),
      h("p", { class: "auth__help" }, "¿Sigue pasando? ",
        h("a", { href: `https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent("Hola NIA, el panel me muestra un error")}`, target: "_blank", rel: "noopener" }, "Escríbenos por WhatsApp"))))
  );
}

function brand() {
  return h("div", { class: "brand" }, h("img", { src: "../assets/img/nia-logo-96.png", alt: "", width: 40, height: 40 }),
    h("span", {}, h("b", {}, "NIA"), " Panel"));
}

/* ---------- Pantallas de entrada ---------- */

function renderLogin(store) {
  const email = input({ type: "email", autocomplete: "email", inputmode: "email", placeholder: "tucorreo@ejemplo.cl" });
  const password = input({ type: "password", autocomplete: "current-password" });
  const submit = button("Entrar", { type: "submit", size: "lg" });
  const form = h("form", { class: "form", novalidate: true },
    field("Tu correo", email, { name: "email" }),
    field("Tu contraseña", password, { name: "password" }),
    submit);

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const errors = {};
    if (!email.value.includes("@")) errors.email = "Escribe tu correo completo.";
    if (!password.value) errors.password = "Escribe tu contraseña.";
    if (!showErrors(form, errors)) return;
    submit.disabled = true;
    try {
      await store.auth.signIn(email.value, password.value);
      await startApp(store);
    } catch (error) {
      showErrors(form, { password: error.message });
      submit.disabled = false;
    }
  });

  const forgot = h("button", { type: "button", class: "link", onclick: () => askReset(store, email.value) }, "¿Olvidaste tu contraseña?");

  clear(root).append(
    h("main", { class: "auth" },
      h("div", { class: "auth__card" },
        brand(),
        h("h1", {}, "Entra a tu panel"),
        h("p", { class: "auth__lead" }, "Aquí manejas tus pedidos, tus productos y tu caja."),
        form,
        forgot,
        h("p", { class: "auth__help" }, "¿Problemas para entrar? ",
          h("a", { href: `https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent("Hola NIA, no puedo entrar a mi panel")}`, target: "_blank", rel: "noopener" }, "Escríbenos por WhatsApp")))));
  email.focus();
}

function askReset(store, prefill) {
  const email = input({ type: "email", value: prefill ?? "", autocomplete: "email" });
  const form = h("form", { class: "form", novalidate: true }, field("Tu correo", email, { name: "email" }));
  const { close } = openDialog({
    title: "Recuperar contraseña",
    subtitle: "Te enviamos un correo con un enlace para crear una nueva.",
    size: "sm",
    body: form,
    actions: [button("Enviar correo", { onClick: () => form.requestSubmit() })],
  });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!showErrors(form, email.value.includes("@") ? {} : { email: "Escribe tu correo completo." })) return;
    try {
      await store.auth.resetPassword(email.value);
      close();
      toast("Listo. Revisa tu correo (también la carpeta de spam).");
    } catch (error) {
      showErrors(form, { email: error.message });
    }
  });
}

function askNewPassword(store) {
  const pass = input({ type: "password", autocomplete: "new-password" });
  const form = h("form", { class: "form", novalidate: true }, field("Nueva contraseña", pass, { name: "password", hint: "Mínimo 8 caracteres." }));
  const { close } = openDialog({
    title: "Crea tu nueva contraseña",
    size: "sm",
    body: form,
    actions: [button("Guardar contraseña", { onClick: () => form.requestSubmit() })],
  });
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!showErrors(form, pass.value.length >= 8 ? {} : { password: "Usa al menos 8 caracteres." })) return;
    try {
      await store.auth.updatePassword(pass.value);
      close();
      toast("Contraseña actualizada.");
      await startApp(store);
    } catch (error) {
      showErrors(form, { password: error.message });
    }
  });
}

function renderDemoWelcome(store) {
  const cards = Object.values(RUBROS).map(r =>
    h("button", {
      type: "button",
      class: "rubro-card",
      onclick: async () => {
        await store.startDemo(r.id);
        await startApp(store);
      },
    }, h("span", { class: "rubro-card__emoji", "aria-hidden": "true" }, r.emoji), h("b", {}, r.label), h("small", {}, `${r.ordersTitle}, ${r.items} y caja`)));

  clear(root).append(
    h("main", { class: "auth" },
      h("div", { class: "auth__card auth__card--wide" },
        brand(),
        h("h1", {}, "Prueba el panel de tu negocio"),
        h("p", { class: "auth__lead" }, "Elige el tipo de negocio y verás el panel con datos de ejemplo. Puedes tocar todo: nada es real."),
        h("div", { class: "rubro-grid" }, cards),
        !isSupabaseConfigured()
          ? h("p", { class: "auth__help" }, "Modo demo: los datos se guardan solo en este navegador.")
          : null)));
}

/* ---------- Aplicación ---------- */

async function startApp(store) {
  clear(root).append(h("div", { class: "loading", role: "status" }, h("span", { class: "spinner" }), "Cargando tu negocio…"));

  const ctx = {
    store,
    business: null,
    rubro: null,
    data: { products: [], customers: [], orders: [], cash_movements: [] },
    get today() {
      return dayKey(new Date());
    },
    route: "inicio",
  };

  try {
    ctx.business = await store.loadBusiness();
    ctx.rubro = getRubro(ctx.business.rubro);
    applyBrand(brandFor(ctx.business));
    await refresh(ctx);
  } catch (error) {
    return renderFatal(error.message, store);
  }

  ctx.refresh = (...tables) => refresh(ctx, tables);
  ctx.rerender = () => renderRoute(ctx);
  ctx.navigate = route => {
    location.hash = `#/${route}`;
  };
  ctx.isOwner = ctx.business.role !== "staff";
  /**
   * Ejecuta un cambio, avisa el resultado y actualiza la pantalla.
   * Devuelve true si se guardó. Guardar y recargar van por separado: si lo que falla es solo la
   * recarga, el cambio sí quedó guardado y no hay que repetirlo (evita pedidos duplicados).
   */
  ctx.mutate = async (work, { success, tables = TABLES } = {}) => {
    try {
      await work();
    } catch (error) {
      toast(error.message || "No se pudo guardar. Intenta de nuevo.", { type: "error", duration: 5000 });
      renderRoute(ctx); // vuelve los controles (por ejemplo un interruptor) a su estado real
      return false;
    }
    if (success) toast(success);
    try {
      await refresh(ctx, tables);
    } catch {
      toast("Se guardó, pero no se pudo actualizar la pantalla. Recarga la página.", { type: "error", duration: 6000 });
    }
    renderRoute(ctx);
    return true;
  };
  ctx.setBusiness = business => {
    ctx.business = { ...ctx.business, ...business };
    ctx.rubro = getRubro(ctx.business.rubro);
    renderShell(ctx);
  };
  ctx.actions = {
    newOrder: preset => openOrderForm(ctx, null, preset),
    newExpense: () => openMovementForm(ctx, "gasto"),
    newIncome: () => openMovementForm(ctx, "ingreso"),
    newProduct: () => openProductForm(ctx),
    newCustomer: () => openCustomerForm(ctx),
    signOut: async () => {
      window.onhashchange = null;
      await store.auth.signOut();
      location.hash = "";
      boot();
    },
  };

  renderShell(ctx);
  window.onhashchange = () => renderRoute(ctx);
}

async function refresh(ctx, tables = TABLES) {
  const lists = await Promise.all(tables.map(t => ctx.store.list(t)));
  ctx.data = { ...ctx.data, ...Object.fromEntries(tables.map((t, i) => [t, lists[i]])) };
}

function renderShell(ctx) {
  const { business, rubro, store } = ctx;
  const nav = h("nav", { class: "side__nav", "aria-label": "Secciones" },
    Object.entries(ROUTES).map(([key, r]) =>
      h("a", { href: `#/${key}`, class: "side__link", dataset: { route: key } }, icon(r.iconName), h("span", {}, routeLabel(key, rubro)))));

  const side = h("aside", { class: "side" },
    h("div", { class: "side__brand" }, brand()),
    h("div", { class: "side__biz" }, brandFor(business)?.icon
      ? h("img", { class: "side__logo", src: assetUrl(brandFor(business).icon), alt: "" })
      : h("span", { class: "side__emoji", "aria-hidden": "true" }, rubro.emoji),
      h("div", {}, h("b", {}, business.name), h("small", {}, rubro.label))),
    h("button", { type: "button", class: "btn btn--primary btn--block side__new", onclick: () => openQuickActions(ctx) }, icon("plus", 20), h("span", {}, "Agregar")),
    nav,
    h("div", { class: "side__foot" },
      h("a", { class: "side__link", href: `https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent(`Hola NIA, necesito ayuda con el panel de ${business.name}`)}`, target: "_blank", rel: "noopener" },
        icon("whatsapp"), h("span", {}, "Ayuda de NIA")),
      h("button", { type: "button", class: "side__link", onclick: ctx.actions.signOut }, icon("logout"), h("span", {}, store.mode === "demo" ? "Salir del demo" : "Cerrar sesión"))));

  const tab = (key, label, iconName) =>
    h("a", { href: `#/${key}`, class: "tabbar__item", dataset: { route: key } }, icon(iconName), h("span", {}, label));
  const tabbar = h("nav", { class: "tabbar", "aria-label": "Menú principal" },
    tab("inicio", "Inicio", "home"),
    tab("pedidos", rubro.ordersTitle, "orders"),
    h("button", { type: "button", class: "tabbar__add", "aria-label": "Agregar", onclick: () => openQuickActions(ctx) }, icon("plus", 28)),
    tab("caja", "Caja", "cash"),
    h("button", { type: "button", class: "tabbar__item", dataset: { route: "mas" }, onclick: () => openMoreMenu(ctx) }, icon("menu"), h("span", {}, "Más")));

  const banner = store.mode === "demo"
    ? h("div", { class: "demo-banner" }, icon("spark", 18),
      h("span", {}, "Estás viendo un ", h("b", {}, "demo"), ". Los cambios se guardan solo en este navegador."),
      h("a", { href: `https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent("Hola NIA, quiero el panel para mi negocio")}`, target: "_blank", rel: "noopener" }, "Quiero el mío"))
    : null;

  clear(root).append(
    h("div", { class: "app" }, side,
      h("div", { class: "main" }, banner, h("header", { class: "top", id: "top" }), h("main", { class: "view", id: "view", tabindex: "-1" })),
      tabbar),
    h("div", { class: "toasts", id: "toasts", "aria-live": "polite" }));
  renderRoute(ctx);
}

function currentRoute() {
  const key = location.hash.replace(/^#\/?/, "");
  return Object.hasOwn(ROUTES, key) ? key : "inicio";
}

function renderRoute(ctx) {
  const key = currentRoute();
  const changed = key !== ctx.route;
  ctx.route = key;
  const page = ROUTES[key].view.render(ctx);

  document.querySelectorAll("[data-route]").forEach(a => {
    const active = a.dataset.route === key || (a.dataset.route === "mas" && !["inicio", "pedidos", "caja"].includes(key));
    a.classList.toggle("is-active", active);
    if (a.tagName === "A") a.toggleAttribute("aria-current", a.dataset.route === key);
  });

  const top = document.getElementById("top");
  clear(top).append(
    ...[
      h("div", { class: "top__text" }, h("h1", {}, page.title), page.subtitle ? h("p", {}, page.subtitle) : null),
      page.actions?.length ? h("div", { class: "top__actions" }, page.actions) : null,
    ].filter(Boolean));

  const view = document.getElementById("view");
  clear(view).append(page.body);
  document.title = `${page.title} · ${ctx.business.name} · NIA Panel`;
  if (changed) {
    window.scrollTo({ top: 0 });
    view.focus({ preventScroll: true });
  }
}

function openQuickActions(ctx) {
  const { rubro } = ctx;
  const option = (iconName, label, text, action) =>
    h("button", { type: "button", class: "quick", onclick: () => { close(); action(); } },
      h("span", { class: "quick__icon" }, icon(iconName, 24)), h("span", {}, h("b", {}, label), h("small", {}, text)));
  const { close } = openDialog({
    title: "¿Qué quieres agregar?",
    size: "sm",
    body: h("div", { class: "quick-list" },
      option("orders", rubro.newOrder, `Anota ${byGender(rubro, "un", "una")} ${rubro.order} con su ${rubro.dueShort.toLowerCase()}.`, ctx.actions.newOrder),
      option("receipt", "Venta rápida", "Alguien compró y pagó en el momento.", () => ctx.actions.newOrder({ quickSale: true })),
      option("cash", "Gasto", "Compraste insumos, pagaste la luz, etc.", ctx.actions.newExpense),
      option("box", `Nuevo ${rubro.item}`, `Agrégalo a tus ${rubro.items} con su precio.`, ctx.actions.newProduct),
      option("users", "Nuevo cliente", "Guarda su nombre y teléfono.", ctx.actions.newCustomer)),
  });
}

function openMoreMenu(ctx) {
  const link = key => h("a", { href: `#/${key}`, class: "quick", onclick: () => close() },
    h("span", { class: "quick__icon" }, icon(ROUTES[key].iconName, 24)), h("span", {}, h("b", {}, routeLabel(key, ctx.rubro))));
  const { close } = openDialog({
    title: "Más secciones",
    size: "sm",
    body: h("div", { class: "quick-list" }, link("productos"), link("clientes"), link("reportes"), link("ajustes"),
      h("button", { type: "button", class: "quick", onclick: () => { close(); ctx.actions.signOut(); } },
        h("span", { class: "quick__icon" }, icon("logout", 24)), h("span", {}, h("b", {}, ctx.store.mode === "demo" ? "Salir del demo" : "Cerrar sesión")))),
  });
}

boot();
