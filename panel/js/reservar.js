/* NIA · página pública de reservas. El cliente final elige servicio, día y hora, y la reserva
   aparece en el panel del negocio como "Agendada".

   Por ahora funciona en modo demo (?demo): guarda en el mismo navegador que el panel demo,
   así en una reunión se reserva desde el celular y se muestra cómo le llega al negocio. */
import { createLocalStore } from "./store/local.js";
import { wantsDemo } from "./store/index.js";
import { getRubro } from "./rubros.js";
import {
  DEFAULT_SCHEDULE, availableTimes, bookableDays, bookingServices, validateBooking,
  findCustomerByPhone, icsEvent, scheduleSummary, toMinutes,
} from "./agenda.js";
import { formatCLP, dayKey, whatsappNumber } from "./domain.js";
import { h, clear, icon, field, input, textarea, showErrors, formatDayLabel, formatLongDay, downloadText } from "./ui.js";
import { SUPPORT } from "./config.js";

const root = document.getElementById("app");
const DEMO_RUBRO = "optica";
const AFTERNOON = toMinutes("14:00");

/* ---------- Arranque ---------- */

async function boot() {
  if (!wantsDemo()) return renderNotReady();
  const store = createLocalStore();
  try {
    let business = await store.loadBusiness().catch(() => null);
    if (!business || !getRubro(business.rubro).bookingCategories) {
      await store.startDemo(DEMO_RUBRO);
      business = await store.loadBusiness();
    }
    renderBooking(store, business);
  } catch (error) {
    console.error(error); // detalle para soporte; el público ve un mensaje simple
    renderMessage("No pudimos abrir la agenda", "Recarga la página o llámanos para reservar.");
  }
}

function renderMessage(title, text, ...extra) {
  clear(root).append(h("main", { class: "book book--center" }, h("div", { class: "book__card" }, h("h1", {}, title), h("p", { class: "muted" }, text), ...extra)));
}

function renderNotReady() {
  renderMessage("Agenda en preparación", "Esta página de reservas todavía no está activa.",
    h("a", { class: "btn btn--primary", href: "?demo" }, "Ver el demo"));
}

/* ---------- Formulario de reserva ---------- */

async function renderBooking(store, business) {
  const rubro = getRubro(business.rubro);
  const schedule = business.schedule ?? DEFAULT_SCHEDULE;
  const [products, initialOrders] = await Promise.all([store.list("products"), store.list("orders")]);
  const services = bookingServices(products, rubro);
  let orders = initialOrders;
  const now = new Date();
  const days = bookableDays({ schedule, orders, now });
  const state = { serviceId: services[0]?.id ?? null, day: days[0]?.key ?? null, time: null };

  const serviceBox = h("div", { class: "book__services", role: "radiogroup", "aria-label": "Servicio" });
  const dayBox = h("div", { class: "book__days", role: "radiogroup", "aria-label": "Día" });
  const timeBox = h("div", { class: "book__times" });
  const summary = h("p", { class: "book__summary", "aria-live": "polite" });

  const radio = (selected, onPick, ...children) =>
    h("button", { type: "button", role: "radio", class: "book__opt", "aria-checked": String(selected), onclick: onPick }, ...children);

  const renderServices = () => clear(serviceBox).append(...services.map(s =>
    radio(s.id === state.serviceId, () => { state.serviceId = s.id; renderServices(); renderSummary(); },
      h("b", {}, s.name), h("small", {}, s.price ? formatCLP(s.price) : "Sin costo"))));

  const renderDays = () => clear(dayBox).append(...days.map(d =>
    radio(d.key === state.day, () => { state.day = d.key; state.time = null; renderDays(); renderTimes(); renderSummary(); },
      h("b", {}, formatDayLabel(d.key, dayKey(now))), h("small", {}, d.free === 1 ? "1 hora" : `${d.free} horas`))));

  const renderTimes = () => {
    clear(timeBox);
    const times = state.day ? availableTimes({ schedule, day: state.day, orders, now: new Date() }) : [];
    if (!times.length) return timeBox.append(h("p", { class: "muted" }, "No quedan horas este día. Prueba con otro."));
    const group = (label, list) => list.length
      ? h("div", { class: "book__tgroup" }, h("span", { class: "book__tlabel" }, label),
        h("div", { class: "book__tgrid", role: "radiogroup", "aria-label": label }, list.map(t =>
          radio(t === state.time, () => { state.time = t; renderTimes(); renderSummary(); }, t))))
      : null;
    timeBox.append(...[
      group("Mañana", times.filter(t => toMinutes(t) < AFTERNOON)),
      group("Tarde", times.filter(t => toMinutes(t) >= AFTERNOON)),
    ].filter(Boolean));
  };

  const renderSummary = () => {
    const service = services.find(s => s.id === state.serviceId);
    summary.textContent = service && state.day && state.time
      ? `${service.name} · ${formatDayLabel(state.day, dayKey(now))} a las ${state.time}`
      : "Elige el día y la hora";
  };

  const name = input({ autocomplete: "name", placeholder: "Ej: Rosa Muñoz" });
  const phone = input({ type: "tel", autocomplete: "tel", inputmode: "tel", placeholder: "9 1234 5678" });
  const notes = textarea({ rows: 2, placeholder: "Ej: uso lentes de contacto, vengo con mi hijo" });
  const submit = h("button", { type: "submit", class: "btn btn--primary btn--lg book__submit" }, icon("check", 20), h("span", {}, "Confirmar reserva"));

  const pickError = name => h("div", { class: "field", dataset: { field: name } }, h("small", { class: "field__error", "aria-live": "polite" }));
  const step = (n, title, ...children) => h("section", { class: "book__step" }, h("h2", {}, h("span", { class: "step-n" }, String(n)), title), ...children);

  const form = h("form", { class: "book__form", novalidate: true },
    step(1, rubro.id === "optica" ? "¿Qué necesitas?" : "¿Qué servicio quieres?", serviceBox, pickError("service_id")),
    step(2, "¿Qué día?", days.length ? dayBox : h("p", { class: "muted" }, "Por ahora no quedan horas. Escríbenos y te buscamos una.")),
    step(3, "¿A qué hora?", timeBox, pickError("time")),
    step(4, "Tus datos",
      field("Tu nombre", name, { name: "name" }),
      field("Tu celular", phone, { name: "phone", hint: "Para confirmarte la hora por WhatsApp." }),
      field("Comentario (opcional)", notes, { name: "notes" })),
    h("div", { class: "book__bar" }, summary, submit));

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (form.dataset.saving) return; // evita reservas dobles con doble toque
    form.dataset.saving = "1";
    submit.disabled = true;
    try {
      const fresh = await store.list("orders"); // relee: alguien pudo tomar la hora mientras tanto
      const result = validateBooking(
        { service_id: state.serviceId, day: state.day, time: state.time, name: name.value, phone: phone.value, notes: notes.value },
        { schedule, orders: fresh, now: new Date(), services });
      if (!result.ok) {
        if (result.errors.time && state.time) { state.time = null; orders = fresh; renderTimes(); renderSummary(); }
        showErrors(form, result.errors);
        form.querySelector(".has-error")?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      const booking = await saveBooking(store, result.value);
      renderDone(business, booking, schedule);
    } catch (error) {
      showErrors(form, { time: error.message || "No se pudo guardar la reserva. Intenta de nuevo." });
    } finally {
      delete form.dataset.saving;
      submit.disabled = false;
    }
  });

  renderServices();
  renderDays();
  renderTimes();
  renderSummary();

  clear(root).append(
    demoBanner(),
    h("main", { class: "book" },
      header(business, rubro),
      services.length ? form : h("p", { class: "book__card muted" }, "Pronto podrás reservar aquí. Mientras, escríbenos por WhatsApp."),
      hoursCard(business, schedule),
      footer()));
}

/** Guarda la reserva y la asocia al cliente (lo crea si su celular no está en la lista). */
async function saveBooking(store, booking) {
  const customers = await store.list("customers");
  const existing = findCustomerByPhone(customers, booking.customer_phone);
  const customer = existing ?? await store.create("customers", { name: booking.customer_name, phone: booking.customer_phone, notes: null });
  return store.create("orders", { ...booking, customer_id: customer.id });
}

/* ---------- Confirmación ---------- */

function renderDone(business, booking, schedule) {
  const start = new Date(booking.due_at);
  const service = booking.items[0]?.name ?? "Reserva";
  const when = `${formatLongDay(start)} a las ${timeOf(start)}`;
  const shopPhone = whatsappNumber(business.phone);
  const firstName = booking.customer_name.split(" ")[0];
  const message = `Hola, soy ${booking.customer_name}. Reservé ${service} para el ${when}.`;

  const addToCalendar = () => downloadText("reserva.ics",
    icsEvent({ title: `${service} · ${business.name}`, start, minutes: schedule.slotMinutes, location: business.address ?? business.name, uid: booking.id }),
    "text/calendar;charset=utf-8");

  clear(root).append(
    demoBanner(),
    h("main", { class: "book book--center" },
      h("div", { class: "book__card book__done" },
        h("span", { class: "book__ok" }, icon("check", 34)),
        h("h1", {}, `¡Listo, ${firstName}!`),
        h("p", { class: "book__when" }, "Te esperamos el ", h("b", {}, when)),
        h("dl", { class: "book__facts" },
          h("div", {}, h("dt", {}, "Servicio"), h("dd", {}, service)),
          h("div", {}, h("dt", {}, "Dónde"), h("dd", {}, business.address || business.name))),
        h("div", { class: "book__actions" },
          h("button", { type: "button", class: "btn btn--line btn--block", onclick: addToCalendar }, icon("clock", 20), h("span", {}, "Agregar a mi calendario")),
          shopPhone ? h("a", { class: "btn btn--wa btn--block", target: "_blank", rel: "noopener", href: `https://wa.me/${shopPhone}?text=${encodeURIComponent(message)}` },
            icon("whatsapp", 20), h("span", {}, "Escribir al local por WhatsApp")) : null,
          h("button", { type: "button", class: "btn btn--ghost btn--block", onclick: () => location.reload() }, "Hacer otra reserva")),
        h("a", { class: "book__peek", href: "../?demo#/inicio" }, icon("spark", 18), h("span", {}, "Demo: ver cómo le llega al negocio"), icon("right", 18))),
      footer()));
  window.scrollTo({ top: 0 });
}

const timeOf = d => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/* ---------- Piezas ---------- */

function header(business, rubro) {
  return h("header", { class: "book__head" },
    h("span", { class: "book__emoji", "aria-hidden": "true" }, rubro.emoji),
    h("p", { class: "book__biz" }, business.name),
    h("h1", {}, "Reserva tu hora"),
    h("p", { class: "muted" }, "En menos de un minuto, sin llamar."),
    business.address ? h("p", { class: "book__addr" }, business.address) : null);
}

function hoursCard(business, schedule) {
  const phone = whatsappNumber(business.phone);
  return h("section", { class: "book__card book__hours" },
    h("h2", {}, "Horario de atención"),
    h("dl", {}, scheduleSummary(schedule).map(r => h("div", {}, h("dt", {}, r.day), h("dd", {}, r.text)))),
    phone ? h("a", { class: "link", href: `https://wa.me/${phone}`, target: "_blank", rel: "noopener" }, "¿Dudas? Escríbenos por WhatsApp") : null);
}

function demoBanner() {
  return h("div", { class: "book__demo" }, icon("spark", 18),
    h("span", {}, h("b", {}, "Demo. "), "Así verán tus clientes tu página. Las reservas llegan al panel de este mismo navegador."),
    h("a", { href: "../?demo#/inicio" }, "Abrir el panel"));
}

function footer() {
  return h("footer", { class: "book__foot" }, "Reservas con ", h("a", { href: SUPPORT.site, target: "_blank", rel: "noopener" }, SUPPORT.brand));
}

boot();
