import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  formatCLP, parseCLP, dayKey, addDays, dayRange, orderTotal, itemsSummary, nextStatus,
  ordersForToday, filterOrders, cashForDay, summarizeCash, periodReport, topProducts,
  customerStats, whatsappNumber, validateProduct, validateCustomer, validateOrder,
  validateMovement, validateBusiness, toCSV, normalize, isPendingPayment,
} from "../js/domain.js";

const at = (key, hour = 12) => new Date(`${key}T${String(hour).padStart(2, "0")}:00:00`).toISOString();
const TODAY = "2026-12-05";

const order = (over = {}) => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  number: 1,
  customer_id: null,
  customer_name: "Ana",
  items: [{ product_id: "p1", name: "Torta", price: 10000, qty: 1 }],
  total: 10000,
  status: "nuevo",
  due_at: at(TODAY, 15),
  paid_at: null,
  payment_method: null,
  created_at: at(TODAY, 9),
  ...over,
});

describe("dinero", () => {
  test("formatea pesos chilenos con punto de miles", () => {
    assert.equal(formatCLP(1234567), "$1.234.567");
    assert.equal(formatCLP(0), "$0");
    assert.equal(formatCLP(-5000), "-$5.000");
    assert.equal(formatCLP("abc"), "$0");
  });

  test("lee montos escritos de distintas formas", () => {
    assert.equal(parseCLP("12.990"), 12990);
    assert.equal(parseCLP("$ 12990"), 12990);
    assert.equal(parseCLP(500), 500);
    assert.equal(parseCLP(""), null);
    assert.equal(parseCLP("doce mil"), null);
    assert.equal(parseCLP(Number.NaN), null);
  });
});

describe("fechas", () => {
  test("dayKey usa la fecha local", () => {
    assert.equal(dayKey(new Date(2026, 11, 5, 23, 59)), "2026-12-05");
  });

  test("addDays cruza meses y años", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  });

  test("dayRange devuelve los últimos N días en orden", () => {
    assert.deepEqual(dayRange(TODAY, 3), ["2026-12-03", "2026-12-04", "2026-12-05"]);
  });
});

describe("pedidos", () => {
  test("el total suma precio por cantidad e ignora valores negativos", () => {
    assert.equal(orderTotal([{ price: 1000, qty: 2 }, { price: 500, qty: 3 }]), 3500);
    assert.equal(orderTotal([{ price: -1000, qty: 2 }]), 0);
    assert.equal(orderTotal(undefined), 0);
  });

  test("resume los productos y abrevia listas largas", () => {
    const items = ["A", "B", "C", "D", "E"].map(name => ({ name, qty: 1 }));
    assert.equal(itemsSummary(items.slice(0, 2)), "1 × A, 1 × B");
    assert.equal(itemsSummary(items), "1 × A, 1 × B, 1 × C y 2 más");
  });

  test("nextStatus sigue el flujo del rubro", () => {
    const flow = ["nuevo", "preparando", "entregado"];
    assert.equal(nextStatus(flow, "nuevo"), "preparando");
    assert.equal(nextStatus(flow, "entregado"), null);
    assert.equal(nextStatus(flow, "cancelado"), null);
  });

  test("para hoy incluye atrasados abiertos y excluye cancelados y entregas futuras", () => {
    const list = [
      order({ id: "hoy" }),
      order({ id: "atrasado", due_at: at("2026-12-03"), status: "preparando" }),
      order({ id: "atrasado-cerrado", due_at: at("2026-12-03"), status: "entregado" }),
      order({ id: "manana", due_at: at("2026-12-06") }),
      order({ id: "cancelado", status: "cancelado" }),
      order({ id: "sin-fecha", due_at: null }),
    ];
    assert.deepEqual(ordersForToday(list, TODAY).map(o => o.id).sort(), ["atrasado", "hoy", "sin-fecha"]);
  });

  test("filtra por cobrar, próximos y búsqueda sin tildes", () => {
    const list = [
      order({ id: "a", customer_name: "José Pérez", paid_at: at(TODAY) }),
      order({ id: "b", customer_name: "María", due_at: at("2026-12-08") }),
      order({ id: "c", customer_name: "Lucía", status: "cancelado" }),
    ];
    assert.deepEqual(filterOrders(list, "porcobrar", TODAY).map(o => o.id), ["b"]);
    assert.deepEqual(filterOrders(list, "proximos", TODAY).map(o => o.id), ["b"]);
    assert.deepEqual(filterOrders(list, "todos", TODAY, "jose").map(o => o.id), ["a"]);
    assert.equal(filterOrders(list, "desconocido", TODAY).length, 3);
  });

  test("normalize quita tildes y mayúsculas", () => {
    assert.equal(normalize("  Ñuñoa Café "), "nunoa cafe");
  });
});

describe("caja", () => {
  const orders = [
    order({ id: "1", number: 1, total: 10000, paid_at: at(TODAY, 10), payment_method: "efectivo" }),
    order({ id: "2", number: 2, total: 5000, paid_at: at(TODAY, 11), payment_method: "debito" }),
    order({ id: "3", number: 3, total: 7000, paid_at: at("2026-12-04"), payment_method: "efectivo" }),
    order({ id: "4", number: 4, total: 9000, paid_at: at(TODAY), status: "cancelado" }),
  ];
  const movements = [
    { id: "m1", kind: "gasto", amount: 3000, concept: "Harina", method: "efectivo", happened_on: TODAY, created_at: at(TODAY, 8) },
    { id: "m2", kind: "ingreso", amount: 2000, concept: "Sencillo", method: "efectivo", happened_on: TODAY, created_at: at(TODAY, 7) },
  ];

  test("una venta cuenta el día que se cobró y no se cuentan cancelados", () => {
    const entries = cashForDay(orders, movements, TODAY);
    assert.equal(entries.filter(e => e.source === "pedido").length, 2);
    assert.equal(entries.length, 4);
  });

  test("el cuadre separa por medio de pago y resta gastos", () => {
    const s = summarizeCash(cashForDay(orders, movements, TODAY));
    assert.equal(s.ventas, 15000);
    assert.equal(s.ingresos, 17000);
    assert.equal(s.gastos, 3000);
    assert.equal(s.balance, 14000);
    assert.equal(s.byMethod.efectivo, 9000);
    assert.equal(s.byMethod.debito, 5000);
  });

  test("el reporte del periodo suma días, ticket promedio y mejor día", () => {
    const r = periodReport(orders, movements, TODAY, 7);
    assert.equal(r.keys.length, 7);
    assert.equal(r.ventas, 22000);
    assert.equal(r.gastos, 3000);
    assert.equal(r.ganancia, 21000);
    assert.equal(r.pedidos, 3);
    assert.equal(r.ticketPromedio, 7333);
    assert.equal(r.bestDay.key, TODAY);
    assert.equal(r.byMethod.find(m => m.id === "efectivo").total, 17000);
  });

  test("un periodo sin ventas no divide por cero", () => {
    const r = periodReport([], [], TODAY, 30);
    assert.equal(r.ticketPromedio, 0);
    assert.equal(r.bestDay, null);
  });
});

describe("productos más vendidos y clientes", () => {
  test("ordena por monto vendido", () => {
    const top = topProducts([
      order({ items: [{ product_id: "a", name: "A", price: 1000, qty: 5 }, { product_id: "b", name: "B", price: 10000, qty: 1 }] }),
      order({ items: [{ product_id: "a", name: "A", price: 1000, qty: 1 }] }),
    ]);
    assert.deepEqual(top.map(t => [t.name, t.qty, t.total]), [["B", 1, 10000], ["A", 6, 6000]]);
  });

  test("las estadísticas del cliente cuentan solo lo pagado como gastado", () => {
    const c = { id: "c1", name: "Ana" };
    const stats = customerStats(c, [
      order({ customer_id: "c1", total: 5000, paid_at: at(TODAY), created_at: at("2026-12-01") }),
      order({ customer_id: "c1", total: 3000, created_at: at(TODAY) }),
      order({ customer_id: null, customer_name: "ana", total: 1000, paid_at: at(TODAY), created_at: at("2026-11-30") }),
      order({ customer_id: "c1", status: "cancelado", total: 9999 }),
    ]);
    assert.equal(stats.pedidos, 3);
    assert.equal(stats.gastado, 6000);
    assert.equal(stats.ultimo, at(TODAY));
  });

  test("arma números de WhatsApp chilenos", () => {
    assert.equal(whatsappNumber("9 1234 5678"), "56912345678");
    assert.equal(whatsappNumber("1234 5678"), "56912345678");
    assert.equal(whatsappNumber("+56 9 1234 5678"), "56912345678");
    assert.equal(whatsappNumber("123"), null);
    assert.equal(whatsappNumber(null), null);
  });
});

describe("validaciones", () => {
  test("producto válido normaliza precio y categoría", () => {
    const r = validateProduct({ name: " Torta ", price: "12.990", category: "" });
    assert.ok(r.ok);
    assert.deepEqual(r.value, { name: "Torta", category: "General", price: 12990, description: null, sold_out: false });
  });

  test("producto sin nombre ni precio explica qué falta", () => {
    const r = validateProduct({ name: "", price: "abc" });
    assert.equal(r.ok, false);
    assert.ok(r.errors.name && r.errors.price);
    assert.ok(validateProduct({ name: "x".repeat(81), price: "1" }).errors.name);
    assert.ok(validateProduct({ name: "x", price: "999999999" }).errors.price);
  });

  test("cliente rechaza teléfonos con letras", () => {
    assert.ok(validateCustomer({ name: "Ana", phone: "9 1234 5678" }).ok);
    assert.ok(validateCustomer({ name: "Ana", phone: "llamar" }).errors.phone);
    assert.ok(validateCustomer({ name: "" }).errors.name);
  });

  test("pedido exige productos y calcula el total", () => {
    assert.ok(validateOrder({ items: [] }).errors.items);
    const r = validateOrder({
      items: [{ product_id: "p", name: "Torta", price: "1000", qty: 2 }, { name: "x", price: 5, qty: 0 }],
      due_date: TODAY,
      due_time: "15:30",
      status: "inventado",
      payment_method: "bitcoin",
    });
    assert.ok(r.ok);
    assert.equal(r.value.total, 2000);
    assert.equal(r.value.items.length, 1);
    assert.equal(r.value.status, "nuevo");
    assert.equal(r.value.payment_method, null);
    assert.equal(dayKey(r.value.due_at), TODAY);
  });

  test("pedido limita precios exagerados de líneas escritas a mano", () => {
    const r = validateOrder({ items: [{ name: "x", price: 9e12, qty: 1 }] });
    assert.equal(r.value.items[0].price, 100_000_000);
  });

  test("pedido con fecha inválida o teléfono raro avisa", () => {
    const r = validateOrder({ items: [{ name: "a", price: 1, qty: 1 }], due_date: "nada", customer_phone: "abc" });
    assert.ok(r.errors.due_date && r.errors.customer_phone);
  });

  test("movimiento de caja pide monto y concepto", () => {
    const bad = validateMovement({ kind: "gasto", amount: "0", concept: "" });
    assert.ok(bad.errors.amount && bad.errors.concept);
    const ok = validateMovement({ kind: "otro", amount: "15.000", concept: "Luz", method: "x", happened_on: TODAY });
    assert.deepEqual(ok.value, { kind: "gasto", amount: 15000, concept: "Luz", method: "efectivo", happened_on: TODAY });
  });

  test("negocio con rubro desconocido vuelve a cafetería", () => {
    const r = validateBusiness({ name: "Mi local", rubro: "hacker" });
    assert.equal(r.value.rubro, "cafeteria");
    assert.ok(validateBusiness({ name: "" }).errors.name);
  });
});

describe("exportar", () => {
  test("CSV con ; escapa comillas y neutraliza fórmulas de Excel", () => {
    const csv = toCSV([{ a: 'Torta "grande"; rica', b: "=HYPERLINK()" }], [
      { label: "A", value: r => r.a },
      { label: "B", value: r => r.b },
    ]);
    assert.equal(csv, 'A;B\r\n"Torta ""grande""; rica";\'=HYPERLINK()');
  });

  test("CSV también neutraliza tabulaciones al inicio y pone comillas a saltos de línea", () => {
    const csv = toCSV([{ a: "\t=1+1", b: "linea\rdos" }], [
      { label: "A", value: r => r.a },
      { label: "B", value: r => r.b },
    ]);
    assert.equal(csv, 'A;B\r\n\'\t=1+1;"linea\rdos"');
  });
});

describe("cobros", () => {
  test("un pedido sin costo no queda por cobrar", () => {
    assert.equal(isPendingPayment(order({ total: 0, items: [{ name: "Examen", price: 0, qty: 1 }] })), false);
    assert.equal(isPendingPayment(order()), true);
    assert.equal(isPendingPayment(order({ status: "cancelado" })), false);
    assert.equal(isPendingPayment(order({ paid_at: at(TODAY) })), false);
  });

  test("el filtro por cobrar deja fuera los pedidos sin costo", () => {
    const free = order({ id: "free", total: 0 });
    const list = filterOrders([free, order({ id: "paga" })], "porcobrar", TODAY);
    assert.deepEqual(list.map(o => o.id), ["paga"]);
  });
});
