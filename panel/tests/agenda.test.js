import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SCHEDULE, toMinutes, timeLabel, openSlots, availableTimes, bookableDays,
  bookingServices, validateBooking, findCustomerByPhone, icsEvent, bookingPath, zonedParts, zonedTime,
} from "../js/agenda.js";
import { getRubro } from "../js/rubros.js";

// Todo en hora de Chile, para que las pruebas den lo mismo en cualquier computador.
const TUE = "2026-12-08";
const WED = "2026-12-09";
const SUN = "2026-12-13";
const local = (key, hhmm) => zonedTime(key, toMinutes(hhmm)).toISOString();
const NOW = new Date(local(TUE, "09:00")); // martes 8 de diciembre de 2026, 9:00 en Chile
const booking = (key, hhmm, over = {}) => ({ id: "o1", status: "nuevo", due_at: local(key, hhmm), ...over });

const services = [
  { id: "s1", name: "Examen visual", category: "Exámenes", price: 0, sold_out: false },
  { id: "s2", name: "Retiro de lentes", category: "Servicios", price: 0, sold_out: false },
  { id: "s3", name: "Marco + cristales", category: "Lentes", price: 39990, sold_out: false },
  { id: "s4", name: "Prueba de contacto", category: "Exámenes", price: 10000, sold_out: true },
];

describe("horas", () => {
  test("convierte entre texto y minutos", () => {
    assert.equal(toMinutes("10:30"), 630);
    assert.equal(timeLabel(630), "10:30");
    assert.equal(timeLabel(545), "09:05");
  });

  test("arma los bloques de cada tramo sin pasarse del cierre", () => {
    const schedule = { ...DEFAULT_SCHEDULE, hours: { 2: [["10:00", "11:30"], ["15:00", "15:45"]] } };
    assert.deepEqual(openSlots(schedule, TUE).map(timeLabel), ["10:00", "10:30", "11:00", "15:00"]);
  });

  test("un día cerrado no tiene bloques", () => {
    assert.deepEqual(openSlots(DEFAULT_SCHEDULE, SUN), []);
  });
});

describe("horas libres", () => {
  test("saca las horas ya reservadas y deja las canceladas libres", () => {
    const orders = [booking(WED, "10:00"), booking(WED, "10:30", { status: "cancelado" })];
    const free = availableTimes({ schedule: DEFAULT_SCHEDULE, day: WED, orders, now: NOW });
    assert.ok(!free.includes("10:00"));
    assert.ok(free.includes("10:30"));
  });

  test("una reserva anotada a mitad de bloque ocupa los bloques que toca", () => {
    const orders = [booking(WED, "10:15")];
    const free = availableTimes({ schedule: DEFAULT_SCHEDULE, day: WED, orders, now: NOW });
    assert.ok(!free.includes("10:00"));
    assert.ok(!free.includes("10:30"));
    assert.ok(free.includes("11:00"));
  });

  test("no ofrece horas pasadas ni con menos aviso del mínimo", () => {
    const now = new Date(local(TUE, "10:10"));
    const free = availableTimes({ schedule: DEFAULT_SCHEDULE, day: TUE, orders: [], now });
    assert.equal(free[0], "11:30"); // 10:10 + 60 min de aviso → el primer bloque libre es 11:30
  });

  test("reservas de otros días no molestan", () => {
    const free = availableTimes({ schedule: DEFAULT_SCHEDULE, day: WED, orders: [booking(TUE, "10:00")], now: NOW });
    assert.equal(free[0], "10:00");
  });

  test("lista los días con atención y cuántas horas quedan", () => {
    const days = bookableDays({ schedule: DEFAULT_SCHEDULE, orders: [], now: NOW });
    assert.equal(days[0].key, TUE);
    assert.ok(days.every(d => d.key !== SUN));
    assert.ok(days.every(d => d.free > 0));
    assert.ok(days.length <= DEFAULT_SCHEDULE.daysAhead);
  });
});

describe("servicios reservables", () => {
  test("solo las categorías del rubro y sin los no disponibles", () => {
    const list = bookingServices(services, getRubro("optica"));
    assert.deepEqual(list.map(s => s.id), ["s1", "s2"]);
  });

  test("un rubro sin agenda no tiene servicios reservables", () => {
    assert.deepEqual(bookingServices(services, getRubro("cafeteria")), []);
  });
});

describe("validar una reserva", () => {
  const ctx = { schedule: DEFAULT_SCHEDULE, orders: [], now: NOW, services: bookingServices(services, getRubro("optica")) };
  const valid = { service_id: "s1", day: WED, time: "10:30", name: "  Rosa Muñoz ", phone: "9 7654 3210", notes: "" };

  test("devuelve la reserva lista para guardar", () => {
    const r = validateBooking(valid, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.value.customer_name, "Rosa Muñoz");
    assert.equal(r.value.customer_phone, "9 7654 3210");
    assert.equal(r.value.due_at, local(WED, "10:30"));
    assert.deepEqual(r.value.items, [{ product_id: "s1", name: "Examen visual", price: 0, qty: 1 }]);
    assert.equal(r.value.status, "nuevo");
    assert.equal(r.value.source, "online");
    assert.equal(r.value.notes, null);
  });

  test("pide nombre, celular válido, servicio y hora", () => {
    const r = validateBooking({ service_id: "zz", day: WED, time: "", name: "", phone: "123" }, ctx);
    assert.equal(r.ok, false);
    assert.ok(r.errors.name);
    assert.ok(r.errors.phone);
    assert.ok(r.errors.service_id);
    assert.ok(r.errors.time);
  });

  test("rechaza una hora que alguien tomó mientras tanto", () => {
    const r = validateBooking(valid, { ...ctx, orders: [booking(WED, "10:30")] });
    assert.equal(r.ok, false);
    assert.match(r.errors.time, /tomó/);
  });

  test("no deja reservar un servicio que no se reserva en línea", () => {
    const r = validateBooking({ ...valid, service_id: "s3" }, ctx);
    assert.equal(r.ok, false);
    assert.ok(r.errors.service_id);
  });

  test("rechaza fechas imposibles, pasadas o más allá de los días que se ofrecen", () => {
    for (const day of ["2026-02-31", "2026-12-07", "2027-06-16"]) {
      const r = validateBooking({ ...valid, day }, ctx);
      assert.equal(r.ok, false, day);
      assert.ok(r.errors.time, day);
    }
  });

  test("limita el largo del comentario", () => {
    const r = validateBooking({ ...valid, notes: "x".repeat(501) }, ctx);
    assert.ok(r.errors.notes);
  });
});

describe("clientes y calendario", () => {
  test("encuentra al cliente por su celular aunque esté escrito distinto", () => {
    const customers = [{ id: "c1", phone: "+56 9 7654 3210" }, { id: "c2", phone: null }];
    assert.equal(findCustomerByPhone(customers, "976543210")?.id, "c1");
    assert.equal(findCustomerByPhone(customers, "9 1111 1111"), null);
  });

  test("arma un evento de calendario con hora de inicio y fin", () => {
    const ics = icsEvent({ title: "Examen visual", start: new Date(Date.UTC(2026, 11, 9, 13, 30)), minutes: 30, location: "Maipú; local 3", uid: "abc" });
    assert.match(ics, /BEGIN:VEVENT/);
    assert.match(ics, /DTSTART:20261209T133000Z/);
    assert.match(ics, /DTEND:20261209T140000Z/);
    assert.match(ics, /LOCATION:Maipú\\; local 3/);
    assert.ok(ics.includes("\r\n"));
  });
});

describe("link de la página de reservas", () => {
  test("en el demo siempre hay; en una cuenta real solo si NIA la activó", () => {
    assert.equal(bookingPath({}, "demo"), "reservar/?demo");
    assert.equal(bookingPath({ slug: "optica-x", booking_enabled: true }, "supabase"), "reservar/?n=optica-x");
    assert.equal(bookingPath({ slug: "optica-x", booking_enabled: false }, "supabase"), null);
    assert.equal(bookingPath({ slug: null, booking_enabled: true }, "supabase"), null);
  });
});

describe("hora del negocio", () => {
  test("convierte entre el reloj de Chile y un instante, también en verano", () => {
    const t = zonedTime("2026-12-09", toMinutes("10:30"));
    assert.equal(t.toISOString(), "2026-12-09T13:30:00.000Z"); // diciembre: Chile está en UTC-3
    assert.deepEqual(zonedParts(t), { key: "2026-12-09", minutes: 630 });
    assert.equal(zonedTime("2026-07-01", toMinutes("10:30")).toISOString(), "2026-07-01T14:30:00.000Z"); // julio: UTC-4
  });

  test("las horas libres no dependen de la zona del visitante", () => {
    // Una reserva a las 10:00 de Chile bloquea las 10:00, se mire desde donde se mire
    const orders = [{ status: "nuevo", due_at: "2026-12-09T13:00:00.000Z" }];
    const free = availableTimes({ schedule: DEFAULT_SCHEDULE, day: WED, orders, now: NOW });
    assert.ok(!free.includes("10:00"));
    assert.ok(free.includes("10:30"));
  });
});
