/* NIA Panel · Ajustes: datos del negocio, contraseña y ayuda de NIA. */
import { h, icon, button, input, field, showErrors, choiceGroup, confirmDialog, toast } from "../ui.js";
import { validateBusiness } from "../domain.js";
import { RUBROS, getRubro } from "../rubros.js";
import { DEFAULT_SCHEDULE, scheduleSummary, bookingPath } from "../agenda.js";
import { SUPPORT } from "../config.js";

export function render(ctx) {
  const { business, store } = ctx;
  const isOwner = business.role !== "staff";
  let rubro = business.rubro;

  const name = input({ value: business.name ?? "", disabled: !isOwner });
  const phone = input({ value: business.phone ?? "", type: "tel", disabled: !isOwner });
  const address = input({ value: business.address ?? "", disabled: !isOwner });
  const bizForm = h("form", { class: "form", novalidate: true },
    field("Nombre del negocio", name, { name: "name" }),
    h("div", { class: "form__grid" }, field("Teléfono", phone, { name: "phone" }), field("Dirección", address, { name: "address" })),
    h("div", { class: "field" }, h("span", { class: "field__label" }, "Tipo de negocio"),
      h("small", { class: "field__hint" }, "Cambia las palabras del panel (pedidos o reservas, productos o servicios)."),
      isOwner
        ? choiceGroup("rubro", Object.values(RUBROS).map(r => ({ value: r.id, label: `${r.emoji} ${r.label}` })), rubro, v => { rubro = v; })
        : h("p", {}, RUBROS[rubro]?.label)),
    isOwner ? button("Guardar cambios", { type: "submit" }) : h("p", { class: "muted small" }, "Solo el dueño del negocio puede cambiar estos datos."));

  bizForm.addEventListener("submit", async e => {
    e.preventDefault();
    const result = validateBusiness({ name: name.value, phone: phone.value, address: address.value, rubro });
    if (!showErrors(bizForm, result.ok ? {} : result.errors)) return;
    try {
      const saved = await store.updateBusiness(result.value);
      ctx.setBusiness(saved);
      toast("Datos del negocio guardados.");
    } catch (error) {
      toast(error.message, { type: "error" });
    }
  });

  const account = store.mode === "demo" ? demoCard(ctx) : passwordCard(ctx);

  const support = h("section", { class: "card card--ink" },
    h("h2", {}, "¿Necesitas ayuda?"),
    h("p", {}, `El equipo de ${SUPPORT.brand} te ayuda a usar el panel, cargar tus productos o hacer cambios en tu página.`),
    h("a", { class: "btn btn--wa", href: `https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent(`Hola NIA, necesito ayuda con el panel de ${business.name}`)}`, target: "_blank", rel: "noopener" },
      icon("whatsapp", 20), h("span", {}, "Escribir a NIA por WhatsApp")));

  return {
    title: "Ajustes",
    subtitle: "Los datos de tu negocio y tu cuenta.",
    body: h("div", { class: "split split--settings" },
      h("section", { class: "card" }, h("div", { class: "card__head" }, h("h2", {}, "Tu negocio")), bizForm),
      h("div", { class: "stack" }, bookingCard(ctx), account, support)),
  };
}

/** Link a la página pública de reservas y el horario que se ofrece (solo rubros con agenda). */
function bookingCard(ctx) {
  if (!getRubro(ctx.business.rubro).bookingCategories) return null;
  const path = bookingPath(ctx.business, ctx.store.mode);
  if (!path) return bookingOffer(ctx); // todavía no la tiene: se la ofrecemos
  const url = new URL(path, location.href).href;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copiado. Pégalo en tu Instagram o WhatsApp.");
    } catch {
      toast("No se pudo copiar. Mantén presionado el link para copiarlo.", { type: "error" });
    }
  };
  return h("section", { class: "card" },
    h("div", { class: "card__head" }, h("h2", {}, "Tu página de reservas")),
    h("p", { class: "muted" }, "Tus clientes eligen el día y la hora solos. Las reservas llegan a este panel."),
    h("a", { class: "link", href: url, target: "_blank", rel: "noopener" }, url),
    h("dl", { class: "hours" }, scheduleSummary(ctx.business.schedule ?? DEFAULT_SCHEDULE).map(r => h("div", {}, h("dt", {}, r.day), h("dd", {}, r.text)))),
    h("p", { class: "muted small" }, "¿Cambiar el horario? Escríbenos y lo dejamos listo."),
    h("div", { class: "choices" },
      button("Copiar link", { variant: "line", onClick: copy }),
      h("a", { class: "btn btn--primary", href: url, target: "_blank", rel: "noopener" }, "Abrir mi página")));
}

/** Para negocios con agenda que aún no activan su página de reservas. */
function bookingOffer(ctx) {
  const text = `Hola NIA, quiero activar la página de reservas para ${ctx.business.name}`;
  return h("section", { class: "card" },
    h("div", { class: "card__head" }, h("h2", {}, "Página de reservas")),
    h("p", { class: "muted" }, "Tus clientes eligen el día y la hora desde el celular, sin llamarte, y la reserva llega sola a este panel."),
    h("a", { class: "btn btn--wa", href: `https://wa.me/${SUPPORT.whatsapp}?text=${encodeURIComponent(text)}`, target: "_blank", rel: "noopener" },
      icon("whatsapp", 20), h("span", {}, "Quiero activarla")));
}

function passwordCard(ctx) {
  const pass = input({ type: "password", autocomplete: "new-password" });
  const repeat = input({ type: "password", autocomplete: "new-password" });
  const form = h("form", { class: "form", novalidate: true },
    field("Nueva contraseña", pass, { name: "password", hint: "Mínimo 8 caracteres." }),
    field("Repítela", repeat, { name: "repeat" }),
    button("Cambiar contraseña", { type: "submit", variant: "line" }));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const errors = {};
    if (pass.value.length < 8) errors.password = "Usa al menos 8 caracteres.";
    else if (pass.value !== repeat.value) errors.repeat = "Las dos contraseñas no son iguales.";
    if (!showErrors(form, errors)) return;
    try {
      await ctx.store.auth.updatePassword(pass.value);
      form.reset();
      toast("Contraseña cambiada.");
    } catch (error) {
      showErrors(form, { password: error.message });
    }
  });
  return h("section", { class: "card" }, h("div", { class: "card__head" }, h("h2", {}, "Tu contraseña")), form);
}

function demoCard(ctx) {
  return h("section", { class: "card" },
    h("div", { class: "card__head" }, h("h2", {}, "Datos de ejemplo")),
    h("p", { class: "muted" }, "Vuelve a empezar con datos nuevos, del mismo tipo de negocio o de otro."),
    h("div", { class: "choices" }, Object.values(RUBROS).map(r =>
      button(`${r.emoji} ${r.label}`, { variant: "line", onClick: async () => {
        const ok = await confirmDialog("Se borrarán los cambios que hiciste en el demo.", { title: "¿Reiniciar el demo?", confirmLabel: "Sí, reiniciar" });
        if (!ok) return;
        await ctx.store.startDemo(r.id);
        location.hash = "#/inicio";
        location.reload();
      } }))));
}
