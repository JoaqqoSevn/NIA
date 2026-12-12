/* NIA Panel · agenda: horarios de atención, horas libres y validación de reservas en línea.
   Funciones puras, sin DOM ni red: las usa la página pública de reservas y se pueden probar.

   Todo se calcula en la hora del negocio (Chile), no en la del visitante: alguien que reserva
   desde otro país o con VPN ve las mismas horas que el servidor (supabase/schema.sql). */
import { addDays, dayKey, parseDayKey, whatsappNumber, LIMITS } from "./domain.js";
import { demoQuery } from "./clientes-demo.js";

/**
 * Horario por defecto. `hours` va por día de la semana (0 = domingo … 6 = sábado),
 * con uno o más tramos ["desde", "hasta"] en hora local del negocio.
 */
export const DEFAULT_SCHEDULE = Object.freeze({
  slotMinutes: 30,
  minNoticeMinutes: 60,
  daysAhead: 14,
  hours: Object.freeze({
    0: [],
    1: [["10:00", "13:30"], ["15:00", "19:00"]],
    2: [["10:00", "13:30"], ["15:00", "19:00"]],
    3: [["10:00", "13:30"], ["15:00", "19:00"]],
    4: [["10:00", "13:30"], ["15:00", "19:00"]],
    5: [["10:00", "13:30"], ["15:00", "19:00"]],
    6: [["10:00", "14:00"]],
  }),
});

/** Zona horaria de los negocios. La base de datos usa la misma (c_tz en nia_reservar). */
export const BUSINESS_TZ = "America/Santiago";

const PARTS_FMT = new Map();
const partsFormatter = tz => {
  if (!PARTS_FMT.has(tz)) {
    PARTS_FMT.set(tz, new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }));
  }
  return PARTS_FMT.get(tz);
};

/** Día ("2026-12-09") y minutos desde la medianoche de un instante, en la zona del negocio. */
export function zonedParts(date, tz = BUSINESS_TZ) {
  const p = Object.fromEntries(partsFormatter(tz).formatToParts(new Date(date)).map(x => [x.type, x.value]));
  return { key: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

/** Instante en que el reloj del negocio marca ese día y esa hora. */
export function zonedTime(key, minutes, tz = BUSINESS_TZ) {
  const [y, m, d] = key.split("-").map(Number);
  const wanted = Date.UTC(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
  let guess = wanted;
  for (let i = 0; i < 2; i += 1) { // dos pasadas bastan, también en los cambios de horario
    const seen = zonedParts(guess, tz);
    const [sy, sm, sd] = seen.key.split("-").map(Number);
    guess += wanted - Date.UTC(sy, sm - 1, sd, Math.floor(seen.minutes / 60), seen.minutes % 60);
  }
  return new Date(guess);
}

/** Día de la semana de una fecha "2026-12-09" (0 = domingo), sin depender de ninguna zona. */
const weekday = key => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const pad = n => String(n).padStart(2, "0");
const MINUTES_PER_DAY = 24 * 60;

/** "10:30" → 630 */
export function toMinutes(hhmm) {
  const [h, m] = String(hhmm).split(":").map(Number);
  return h * 60 + m;
}

/** 630 → "10:30" */
export function timeLabel(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Instante para un día ("2026-12-09") y minutos desde la medianoche, en la hora del negocio. */
export function atMinutes(key, minutes, tz = BUSINESS_TZ) {
  return zonedTime(key, minutes, tz);
}

const tzOf = schedule => schedule.timeZone ?? BUSINESS_TZ;

/** Inicio de cada bloque en que se atiende ese día, en minutos desde la medianoche. */
export function openSlots(schedule, key) {
  const step = schedule.slotMinutes;
  if ((schedule.closedDays ?? []).includes(key)) return []; // feriados y días que el local cierra
  const ranges = schedule.hours[weekday(key)] ?? [];
  return ranges.flatMap(([from, to]) => {
    const end = toMinutes(to);
    const starts = [];
    for (let t = toMinutes(from); t + step <= end; t += step) starts.push(t);
    return starts;
  });
}

/** Tramos ocupados ese día por reservas no canceladas: [inicio, fin) en minutos. */
function busyRanges(orders, key, step, tz) {
  return orders
    .filter(o => o.status !== "cancelado" && o.due_at)
    .map(o => zonedParts(o.due_at, tz))
    .filter(p => p.key === key)
    .map(({ minutes }) => [minutes, Math.min(minutes + step, MINUTES_PER_DAY)]);
}

/**
 * Horas que todavía se pueden reservar ese día ("10:30", …).
 * Una hora queda fuera si choca con otra reserva o si falta menos del aviso mínimo.
 */
export function availableTimes({ schedule, day, orders, now }) {
  const step = schedule.slotMinutes;
  const tz = tzOf(schedule);
  const busy = busyRanges(orders, day, step, tz);
  const earliest = now.getTime() + schedule.minNoticeMinutes * 60_000;
  return openSlots(schedule, day)
    .filter(start => atMinutes(day, start, tz).getTime() >= earliest)
    .filter(start => busy.every(([from, to]) => start + step <= from || start >= to))
    .map(timeLabel);
}

/** Próximos días con atención y cuántas horas libres les quedan. Omite los días cerrados o llenos. */
export function bookableDays({ schedule, orders, now }) {
  const today = zonedParts(now, tzOf(schedule)).key;
  return Array.from({ length: schedule.daysAhead }, (_, i) => addDays(today, i))
    .map(key => ({ key, free: availableTimes({ schedule, day: key, orders, now }).length }))
    .filter(d => d.free > 0);
}

/** Servicios que el público puede reservar: los de las categorías de agenda del rubro, disponibles. */
export function bookingServices(products, rubro) {
  const categories = rubro.bookingCategories ?? [];
  return products.filter(p => categories.includes(p.category) && !p.sold_out);
}

/** Horario legible: [{ day: "Lunes", text: "10:00 a 13:30 y 15:00 a 19:00" }, …], de lunes a domingo. */
export function scheduleSummary(schedule) {
  return [1, 2, 3, 4, 5, 6, 0].map(i => {
    const ranges = schedule.hours[i] ?? [];
    return { day: DAY_NAMES[i], text: ranges.length ? ranges.map(([a, b]) => `${a} a ${b}`).join(" y ") : "Cerrado" };
  });
}

/**
 * Ruta de la página pública de reservas, relativa al panel, o null si no está activa.
 * En el demo siempre hay; en una cuenta real, solo cuando NIA la activó (nia_activar_reservas).
 */
export function bookingPath(business, mode) {
  if (mode === "demo") return `reservar/${demoQuery(business?.demo_client)}`;
  return business?.booking_enabled && business.slug ? `reservar/?n=${encodeURIComponent(business.slug)}` : null;
}

const clean = v => String(v ?? "").trim();

/**
 * Valida lo que escribió el público y devuelve la reserva lista para guardar.
 * Vuelve a calcular las horas libres: si alguien tomó la hora mientras tanto, la rechaza.
 */
export function validateBooking(input, { schedule, orders, now, services }) {
  const errors = {};
  const service = services.find(s => s.id === input.service_id);
  if (!service) errors.service_id = "Elige qué necesitas.";

  const name = clean(input.name);
  if (name.length < 2) errors.name = "Escribe tu nombre.";
  else if (name.length > LIMITS.name) errors.name = `Máximo ${LIMITS.name} letras.`;

  const phone = clean(input.phone);
  if (phone.length > LIMITS.phone || !/^[+\d\s()-]+$/.test(phone) || !whatsappNumber(phone))
    errors.phone = "Escribe tu celular, por ejemplo 9 1234 5678";

  const notes = clean(input.notes);
  if (notes.length > LIMITS.notes) errors.notes = `Máximo ${LIMITS.notes} letras.`;

  const today = zonedParts(now, tzOf(schedule)).key;
  const realDay = /^\d{4}-\d{2}-\d{2}$/.test(input.day ?? "") && dayKey(parseDayKey(input.day)) === input.day; // "2026-02-31" no
  const day = realDay && input.day >= today && input.day < addDays(today, schedule.daysAhead) ? input.day : null;
  const time = /^\d{2}:\d{2}$/.test(input.time ?? "") ? input.time : null;
  if (!day || !time) errors.time = "Elige el día y la hora.";
  else if (!availableTimes({ schedule, day, orders, now }).includes(time))
    errors.time = "Alguien tomó esa hora recién. Elige otra, por favor.";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      customer_id: null,
      customer_name: name,
      customer_phone: phone,
      items: [{ product_id: service.id, name: service.name, price: service.price, qty: 1 }],
      total: service.price,
      due_at: atMinutes(day, toMinutes(time), tzOf(schedule)).toISOString(),
      notes: notes || null,
      status: "nuevo",
      payment_method: null,
      paid_at: null,
      source: "online",
    },
  };
}

/** Cliente con el mismo celular (comparando solo los dígitos), o null. */
export function findCustomerByPhone(customers, phone) {
  const target = whatsappNumber(phone);
  if (!target) return null;
  return customers.find(c => whatsappNumber(c.phone) === target) ?? null;
}

/* ---------- Agregar al calendario (.ics) ---------- */

const icsDate = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = s => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Archivo de calendario con un evento: lo abren Google Calendar, iPhone y Outlook. */
export function icsEvent({ title, start, minutes, location, description = "", uid }) {
  const end = new Date(start.getTime() + minutes * 60_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//NIA//Reservas//ES",
    "BEGIN:VEVENT",
    `UID:${uid}@nia.cl`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(title)}`,
    `LOCATION:${icsText(location)}`,
    `DESCRIPTION:${icsText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
