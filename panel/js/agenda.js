/* NIA Panel · agenda: horarios de atención, horas libres y validación de reservas en línea.
   Funciones puras, sin DOM ni red: las usa la página pública de reservas y se pueden probar. */
import { addDays, dayKey, parseDayKey, whatsappNumber, LIMITS } from "./domain.js";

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

/** Fecha local para un día ("2026-12-09") y minutos desde la medianoche. */
export function atMinutes(key, minutes) {
  const d = parseDayKey(key);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
}

/** Inicio de cada bloque en que se atiende ese día, en minutos desde la medianoche. */
export function openSlots(schedule, key) {
  const step = schedule.slotMinutes;
  const ranges = schedule.hours[parseDayKey(key).getDay()] ?? [];
  return ranges.flatMap(([from, to]) => {
    const end = toMinutes(to);
    const starts = [];
    for (let t = toMinutes(from); t + step <= end; t += step) starts.push(t);
    return starts;
  });
}

/** Tramos ocupados ese día por reservas no canceladas: [inicio, fin) en minutos. */
function busyRanges(orders, key, step) {
  return orders
    .filter(o => o.status !== "cancelado" && o.due_at && dayKey(o.due_at) === key)
    .map(o => {
      const d = new Date(o.due_at);
      const start = d.getHours() * 60 + d.getMinutes();
      return [start, Math.min(start + step, MINUTES_PER_DAY)];
    });
}

/**
 * Horas que todavía se pueden reservar ese día ("10:30", …).
 * Una hora queda fuera si choca con otra reserva o si falta menos del aviso mínimo.
 */
export function availableTimes({ schedule, day, orders, now }) {
  const step = schedule.slotMinutes;
  const busy = busyRanges(orders, day, step);
  const earliest = now.getTime() + schedule.minNoticeMinutes * 60_000;
  return openSlots(schedule, day)
    .filter(start => atMinutes(day, start).getTime() >= earliest)
    .filter(start => busy.every(([from, to]) => start + step <= from || start >= to))
    .map(timeLabel);
}

/** Próximos días con atención y cuántas horas libres les quedan. Omite los días cerrados o llenos. */
export function bookableDays({ schedule, orders, now }) {
  const today = dayKey(now);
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

  const today = dayKey(now);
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
      due_at: atMinutes(day, toMinutes(time)).toISOString(),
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
