/* NIA · página pública de reservas. El cliente final elige servicio, día y hora, y la reserva
   aparece en el panel del negocio como "Agendada".

   - Real:  reservar/?n=<link del negocio>  → Supabase (lo activa NIA con nia_activar_reservas).
   - Demo:  reservar/?demo                  → guarda en el mismo navegador que el panel demo,
     así en una reunión se reserva desde el celular y se muestra cómo le llega al negocio. */
import { isSupabaseConfigured } from "./store/index.js";
import { createDemoSource, createRemoteSource } from "./reserva-fuentes.js";
import { getRubro } from "./rubros.js";
import { availableTimes, bookableDays, validateBooking, icsEvent, scheduleSummary, toMinutes, timeLabel, zonedParts, BUSINESS_TZ } from "./agenda.js";
import { formatCLP, whatsappNumber } from "./domain.js";
import { h, clear, icon, field, input, textarea, showErrors, formatDayLabel, downloadText } from "./ui.js";
import { SUPPORT, SUPABASE } from "./config.js";
import { demoClientId, demoQuery, brandFor } from "./clientes-demo.js";
import { applyBrand, assetUrl } from "./marca.js";

const root = document.getElementById("app");
const AFTERNOON = toMinutes("14:00");
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/* ---------- Arranque ---------- */

async function boot() {
  const params = new URLSearchParams(location.search);
  const slug = (params.get("n") ?? "").toLowerCase();
  try {
    let source;
    if (params.has("demo")) source = createDemoSource({ clientId: demoClientId() });
    else if (SLUG_RE.test(slug) && isSupabaseConfigured()) source = await createRemoteSource(SUPABASE, slug);
    else return renderNotReady();
    renderBooking(source, await source.load());
  } catch (error) {
    if (!error?.cause) console.error(error); // detalle para soporte; el público ve un mensaje simple
    renderMessage("No pudimos abrir la agenda", error?.cause ? error.message : "Recarga la página o llama al local para reservar.");
  }
}

function renderMessage(title, text, ...extra) {
  clear(root).append(h("main", { class: "book book--center" }, h("div", { class: "book__card" }, h("h1", {}, title), h("p", { class: "muted" }, text), ...extra)));
}

function renderNotReady() {
  renderMessage("No encontramos esta agenda", "Revisa que el link esté completo o pídeselo de nuevo al local.");
}

/* ---------- Formulario de reserva ---------- */

function renderBooking(source, { business, schedule, services, busy }) {
  const rubro = getRubro(business.rubro);
  applyBrand(brandFor(business));
  const isDemo = source.mode === "demo";
  let orders = busy; // solo horas ocupadas: { due_at, status }
  const now = new Date();
  const todayKey = zonedParts(now).key; // "hoy" en Chile, aunque el visitante esté en otra zona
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
      h("b", {}, formatDayLabel(d.key, todayKey)), h("small", {}, d.free === 1 ? "1 hora" : `${d.free} horas`))));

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
      ? `${service.name} · ${formatDayLabel(state.day, todayKey)} a las ${state.time}`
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
      orders = await source.busy(); // relee: alguien pudo tomar la hora mientras tanto
      const result = validateBooking(
        { service_id: state.serviceId, day: state.day, time: state.time, name: name.value, phone: phone.value, notes: notes.value },
        { schedule, orders, now: new Date(), services });
      if (!result.ok) return showProblem(result.errors);
      const booking = await source.book(result.value, { day: state.day, time: state.time, serviceId: state.serviceId });
      renderDone(business, booking, schedule, isDemo);
    } catch (error) {
      // El servidor tiene la última palabra (por ejemplo si otra persona tomó la hora recién)
      orders = await source.busy().catch(() => orders);
      showProblem({ [fieldFor(error.message)]: error.message || "No se pudo guardar la reserva. Intenta de nuevo." });
    } finally {
      delete form.dataset.saving;
      submit.disabled = false;
    }
  });

  /** Muestra los errores; si la hora ya no está libre, la deselecciona y redibuja las horas. */
  const showProblem = errors => {
    if (errors.time && state.time && !availableTimes({ schedule, day: state.day, orders, now: new Date() }).includes(state.time)) {
      state.time = null;
      renderTimes();
      renderSummary();
    }
    showErrors(form, errors);
    form.querySelector(".has-error")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  renderServices();
  renderDays();
  renderTimes();
  renderSummary();

  clear(root).append(
    isDemo ? demoBanner() : null,
    h("main", { class: "book" },
      header(business, rubro),
      services.length ? form : h("p", { class: "book__card muted" }, "Pronto podrás reservar aquí. Mientras, escríbenos por WhatsApp."),
      hoursCard(business, schedule),
      footer()));
}

/** En qué campo mostrar un error que viene del servidor. */
const fieldFor = message => (/nombre/i.test(message) ? "name" : /celular/i.test(message) ? "phone" : /comentario/i.test(message) ? "notes" : /necesitas/i.test(message) ? "service_id" : "time");

/* ---------- Confirmación ---------- */

function renderDone(business, booking, schedule, isDemo) {
  const start = new Date(booking.due_at);
  const service = booking.service ?? "Reserva";
  const when = `${LONG_DAY.format(start)} a las ${timeLabel(zonedParts(start).minutes)}`;
  const shopPhone = whatsappNumber(business.phone);
  const firstName = booking.customer_name.split(" ")[0];
  const message = `Hola, soy ${booking.customer_name}. Reservé ${service} para el ${when}.`;

  const addToCalendar = () => downloadText("reserva.ics",
    icsEvent({ title: `${service} · ${business.name}`, start, minutes: schedule.slotMinutes, location: business.address ?? business.name, uid: booking.id }),
    "text/calendar;charset=utf-8");

  clear(root).append(
    isDemo ? demoBanner() : null,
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
        isDemo ? h("a", { class: "book__peek", href: panelLink() }, icon("spark", 18), h("span", {}, "Demo: ver cómo le llega al negocio"), icon("right", 18)) : null),
      footer()));
  window.scrollTo({ top: 0 });
}

/** "jueves, 10 de diciembre" en la hora del negocio. */
const LONG_DAY = new Intl.DateTimeFormat("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: BUSINESS_TZ });

/* ---------- Piezas ---------- */

function header(business, rubro) {
  return h("header", { class: "book__head" },
    ...(brandFor(business)?.logo
      ? [h("img", { class: "book__logo", src: assetUrl(brandFor(business).logo), alt: business.name })]
      : [h("span", { class: "book__emoji", "aria-hidden": "true" }, rubro.emoji), h("p", { class: "book__biz" }, business.name)]),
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
    h("a", { href: panelLink() }, "Abrir el panel"));
}

/** Link al panel demo, del mismo negocio si es una demo personalizada. */
const panelLink = () => `../${demoQuery(demoClientId())}#/inicio`;

function footer() {
  return h("footer", { class: "book__foot" }, "Reservas con ", h("a", { href: SUPPORT.site, target: "_blank", rel: "noopener" }, SUPPORT.brand));
}

boot();
