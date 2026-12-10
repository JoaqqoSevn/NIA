import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createDemoSource, createRemoteSource, publicError } from "../js/reserva-fuentes.js";
import { createLocalStore } from "../js/store/local.js";

function memoryStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
}

let seq = 0;
const demoStore = () => createLocalStore({ storage: memoryStorage(), uuid: () => `id-${++seq}` });

describe("fuente demo", () => {
  test("sin demo iniciado parte con una óptica y solo ofrece servicios reservables", async () => {
    const source = createDemoSource({ store: demoStore() });
    const data = await source.load();
    assert.equal(data.business.rubro, "optica");
    assert.ok(data.services.length > 0);
    assert.ok(data.services.every(s => ["Exámenes", "Servicios"].includes(s.category)));
    assert.ok(data.busy.every(b => Object.keys(b).sort().join() === "due_at,status"));
  });

  test("si el panel demo era una cafetería, lo cambia por una óptica", async () => {
    const store = demoStore();
    await store.startDemo("cafeteria");
    const data = await createDemoSource({ store }).load();
    assert.equal(data.business.rubro, "optica");
  });

  test("respeta un demo de barbería, que también tiene agenda", async () => {
    const store = demoStore();
    await store.startDemo("barberia");
    const data = await createDemoSource({ store }).load();
    assert.equal(data.business.rubro, "barberia");
  });

  test("guarda la reserva y la asocia al cliente por su celular", async () => {
    const store = demoStore();
    const source = createDemoSource({ store });
    await source.load();
    const [customer] = await store.list("customers");
    const booking = {
      customer_id: null, customer_name: "Otra forma de escribir", customer_phone: `+56 ${customer.phone}`,
      items: [{ product_id: "p", name: "Examen", price: 0, qty: 1 }], total: 0,
      due_at: new Date(2030, 0, 2, 10).toISOString(), notes: null, status: "nuevo", payment_method: null, paid_at: null, source: "online",
    };
    const saved = await source.book(booking);
    assert.equal(saved.service, "Examen");
    const orders = await store.list("orders");
    assert.equal(orders.find(o => o.id === saved.id).customer_id, customer.id);
    assert.equal((await store.list("customers")).length, 4); // no se duplicó
  });
});

describe("fuente real (Supabase)", () => {
  const fakeClient = responses => {
    const calls = [];
    return {
      calls,
      loadClient: async () => ({
        createClient: () => ({ rpc: async (fn, args) => { calls.push({ fn, args }); return responses[fn]; } }),
      }),
    };
  };

  test("carga la agenda y manda la reserva con los nombres que espera la base de datos", async () => {
    const info = { business: { name: "Óptica", rubro: "optica" }, schedule: { slotMinutes: 30 }, services: [], busy: [] };
    const fake = fakeClient({ nia_reservas_info: { data: info, error: null }, nia_reservar: { data: { id: "o1" }, error: null } });
    const source = await createRemoteSource({ url: "u", anonKey: "k" }, "optica-x", fake);
    assert.deepEqual(await source.load(), info);
    const saved = await source.book({ customer_name: "Rosa", customer_phone: "9 1234 5678", notes: null }, { day: "2030-01-02", time: "10:00", serviceId: "s1" });
    assert.deepEqual(saved, { id: "o1" });
    assert.deepEqual(fake.calls[1], {
      fn: "nia_reservar",
      args: { p_slug: "optica-x", p_servicio: "s1", p_dia: "2030-01-02", p_hora: "10:00", p_nombre: "Rosa", p_celular: "9 1234 5678", p_comentario: null },
    });
  });

  test("los errores del servidor llegan con su mensaje para el público", async () => {
    const fake = fakeClient({ nia_reservas_info: { data: null, error: { code: "P0001", message: "No encontramos esta agenda." } } });
    const source = await createRemoteSource({ url: "u", anonKey: "k" }, "nada", fake);
    await assert.rejects(source.load(), /No encontramos esta agenda/);
  });

  test("los errores técnicos no se muestran tal cual", () => {
    const original = console.error;
    console.error = () => {};
    try {
      assert.match(publicError({ code: "42501", message: "permission denied for table x" }).message, /Algo salió mal/);
      assert.match(publicError({ message: "Failed to fetch" }).message, /conexión/);
    } finally {
      console.error = original;
    }
  });
});
