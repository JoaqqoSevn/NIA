import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DEMO_CLIENTS, demoClientId, demoQuery, brandFor } from "../js/clientes-demo.js";
import { assetUrl } from "../js/marca.js";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildDemoData } from "../js/rubros.js";
import { bookingPath, availableTimes, openSlots, timeLabel, scheduleSummary } from "../js/agenda.js";
import { createDemoSource } from "../js/reserva-fuentes.js";
import { createLocalStore } from "../js/store/local.js";

let seq = 0;
const uuid = () => `id-${++seq}`;
const memoryStorage = () => {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
};

describe("demo de Blúptica", () => {
  test("la URL elige la demo solo si el negocio existe", () => {
    assert.equal(demoClientId("?demo=bluptica"), "bluptica");
    assert.equal(demoClientId("?demo"), null);
    assert.equal(demoClientId("?demo=otra"), null);
    assert.equal(demoQuery("bluptica"), "?demo=bluptica");
    assert.equal(demoQuery(null), "?demo");
  });

  test("usa su nombre, teléfono, dirección, horario y servicios", () => {
    const data = buildDemoData("cafeteria", { now: new Date("2026-12-12T12:00:00"), uuid, clientId: "bluptica" });
    assert.equal(data.business.rubro, "optica");
    assert.equal(data.business.name, "Blúptica");
    assert.equal(data.business.phone, "9 8418 7593");
    assert.match(data.business.address, /Los Pajaritos 3786/);
    assert.equal(data.business.demo_client, "bluptica");
    assert.deepEqual(data.business.schedule, DEMO_CLIENTS.bluptica.schedule);
    assert.ok(data.products.some(p => p.name === "Examen visual completo"));
  });

  test("su horario: lunes a viernes 10–14 y 16–20, sábado 10–14, domingo cerrado", () => {
    const { schedule } = DEMO_CLIENTS.bluptica;
    const monday = openSlots(schedule, "2026-12-14").map(timeLabel);
    assert.equal(monday[0], "10:00");
    assert.ok(monday.includes("13:30") && !monday.includes("14:00"));
    assert.ok(monday.includes("16:00") && monday.includes("19:30") && !monday.includes("20:00"));
    assert.deepEqual(openSlots(schedule, "2026-12-13"), []);
    assert.equal(openSlots(schedule, "2026-12-19").map(timeLabel).at(-1), "13:30");
    assert.equal(scheduleSummary(schedule)[0].text, "10:00 a 14:00 y 16:00 a 20:00");
    assert.ok(availableTimes({ schedule, day: "2026-12-14", orders: [], now: new Date("2026-12-12T12:00:00Z") }).length > 0);
  });

  test("Navidad y Año Nuevo quedan cerrados", () => {
    const { schedule } = DEMO_CLIENTS.bluptica;
    assert.deepEqual(openSlots(schedule, "2026-12-25"), []);
    assert.deepEqual(openSlots(schedule, "2027-01-01"), []);
    assert.ok(openSlots(schedule, "2026-12-24").length > 0);
  });

  test("los links entre panel y página de reservas mantienen la demo", () => {
    assert.equal(bookingPath({ demo_client: "bluptica" }, "demo"), "reservar/?demo=bluptica");
    assert.equal(bookingPath({}, "demo"), "reservar/?demo");
  });

  test("la página de reservas cambia a Blúptica aunque hubiera otra demo abierta", async () => {
    const store = createLocalStore({ storage: memoryStorage(), uuid });
    await store.startDemo("optica");
    const data = await createDemoSource({ store, clientId: "bluptica" }).load();
    assert.equal(data.business.name, "Blúptica");
    assert.ok(data.services.every(s => ["Exámenes", "Servicios"].includes(s.category)));
    const again = await createDemoSource({ store, clientId: "bluptica" }).load();
    assert.equal(again.business.id, data.business.id); // no la reinicia si ya era Blúptica
  });
});

describe("marca de Blúptica", () => {
  test("solo la demo de Blúptica trae su marca", () => {
    assert.equal(brandFor({ demo_client: "bluptica" }), DEMO_CLIENTS.bluptica.brand);
    assert.equal(brandFor({}), null);
    assert.equal(brandFor(null), null);
  });

  test("los archivos del logo existen y el texto sobre el azul es blanco", () => {
    const { brand } = DEMO_CLIENTS.bluptica;
    for (const file of [brand.logo, brand.icon, brand.favicon]) {
      assert.ok(existsSync(fileURLToPath(assetUrl(file))), file);
    }
    assert.equal(brand.vars["--coral"], "#2E6BFF");
    assert.equal(brand.vars["--on-accent"], "#FFFFFF");
  });
});
