import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createLocalStore, DEMO_KEY } from "../js/store/local.js";
import { buildDemoData, RUBROS, getRubro, mulberry32 } from "../js/rubros.js";

/** localStorage en memoria para las pruebas. */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    raw: map,
  };
}

let seq = 0;
const uuid = () => `id-${++seq}`;
const now = () => new Date("2026-12-05T12:00:00");

describe("datos de ejemplo", () => {
  test("cada rubro genera productos, clientes, pedidos y gastos", () => {
    for (const id of Object.keys(RUBROS)) {
      const data = buildDemoData(id, { now: now(), uuid });
      assert.equal(data.business.rubro, id);
      assert.ok(data.products.length >= 6);
      assert.ok(data.customers.length >= 4);
      assert.ok(data.orders.length > 10);
      assert.equal(data.business.order_seq, data.orders.length);
      for (const o of data.orders) {
        assert.equal(o.total, o.items.reduce((s, it) => s + it.price * it.qty, 0));
        assert.ok(RUBROS[id].flow.includes(o.status));
      }
    }
  });

  test("con la misma semilla los datos son iguales", () => {
    const a = buildDemoData("tienda", { now: now(), uuid: () => "x", random: mulberry32(1) });
    const b = buildDemoData("tienda", { now: now(), uuid: () => "x", random: mulberry32(1) });
    assert.deepEqual(a, b);
  });

  test("un rubro desconocido usa cafetería", () => {
    assert.equal(getRubro("nada").id, "cafeteria");
  });

  test("la óptica trae horario y reservas en línea para los próximos días", () => {
    const data = buildDemoData("optica", { now: now(), uuid });
    assert.ok(data.business.schedule?.slotMinutes > 0);
    const online = data.orders.filter(o => o.source === "online");
    assert.equal(online.length, 4);
    assert.ok(online.every(o => new Date(o.due_at) > now() && o.status === "nuevo"));
  });

  test("los rubros sin agenda no traen horario", () => {
    const data = buildDemoData("cafeteria", { now: now(), uuid });
    assert.equal(data.business.schedule, undefined);
    assert.ok(data.orders.every(o => o.source === undefined));
  });
});

describe("almacenamiento demo", () => {
  let storage;
  let store;

  beforeEach(async () => {
    storage = memoryStorage();
    store = createLocalStore({ storage, now, uuid });
  });

  test("sin demo iniciado no hay sesión y leer falla con mensaje claro", async () => {
    assert.equal(await store.auth.session(), null);
    await assert.rejects(() => store.loadBusiness(), /no está iniciado/);
  });

  test("iniciar el demo crea sesión y negocio", async () => {
    await store.startDemo("barberia");
    assert.deepEqual(await store.auth.session(), { email: "demo@nia.cl", demo: true });
    const business = await store.loadBusiness();
    assert.equal(business.rubro, "barberia");
    assert.equal(business.role, "owner");
  });

  test("crear un pedido asigna número correlativo y recalcula el total", async () => {
    await store.startDemo("cafeteria");
    const before = (await store.loadBusiness()).order_seq;
    const row = await store.create("orders", { items: [{ name: "A", price: 1000, qty: 3 }], total: 1, status: "nuevo" });
    assert.equal(row.number, before + 1);
    assert.equal(row.total, 3000);
    assert.equal((await store.loadBusiness()).order_seq, before + 1);
  });

  test("editar conserva número y fecha de creación", async () => {
    await store.startDemo("cafeteria");
    const row = await store.create("orders", { items: [{ name: "A", price: 1000, qty: 1 }], status: "nuevo" });
    const edited = await store.update("orders", row.id, { number: 999, created_at: "x", items: [{ name: "A", price: 1000, qty: 2 }] });
    assert.equal(edited.number, row.number);
    assert.equal(edited.created_at, row.created_at);
    assert.equal(edited.total, 2000);
    await assert.rejects(() => store.update("orders", "no-existe", {}), /ya no existe/);
  });

  test("borrar un cliente deja sus pedidos sin cliente asignado", async () => {
    await store.startDemo("tienda");
    const [customer] = await store.list("customers");
    await store.remove("customers", customer.id);
    const orders = await store.list("orders");
    assert.ok(orders.every(o => o.customer_id !== customer.id));
    assert.ok(!(await store.list("customers")).some(c => c.id === customer.id));
  });

  test("rechaza tablas desconocidas", async () => {
    await store.startDemo("tienda");
    await assert.rejects(() => store.list("members"), /desconocida/);
    await assert.rejects(() => store.create("x", {}), /desconocida/);
  });

  test("actualizar el negocio y cerrar sesión borra el demo", async () => {
    await store.startDemo("tienda");
    const b = await store.updateBusiness({ name: "Nuevo nombre" });
    assert.equal(b.name, "Nuevo nombre");
    await store.auth.signOut();
    assert.equal(storage.raw.has(DEMO_KEY), false);
  });

  test("datos corruptos se tratan como demo no iniciado", async () => {
    storage.setItem(DEMO_KEY, "{no es json");
    assert.equal(await store.auth.session(), null);
  });

  test("si el navegador no deja guardar, avisa con un mensaje entendible", async () => {
    const full = { ...memoryStorage(), setItem: () => { throw new Error("QuotaExceeded"); } };
    const s = createLocalStore({ storage: full, now, uuid });
    await assert.rejects(() => s.startDemo("tienda"), /No se pudo guardar/);
  });
});
