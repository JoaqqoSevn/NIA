/* NIA Panel · lógica del negocio. Funciones puras, sin DOM ni red: fáciles de probar. */

export const PAYMENT_METHODS = Object.freeze([
  { id: "efectivo", label: "Efectivo" },
  { id: "debito", label: "Débito" },
  { id: "credito", label: "Crédito" },
  { id: "transferencia", label: "Transferencia" },
]);

export const LIMITS = Object.freeze({
  name: 80,
  category: 40,
  description: 280,
  notes: 500,
  phone: 30,
  concept: 120,
  maxPrice: 100_000_000,
  maxQty: 999,
  maxLines: 100,
});

const METHOD_IDS = PAYMENT_METHODS.map(m => m.id);
const STATUS_IDS = ["nuevo", "preparando", "listo", "entregado", "cancelado"];

/* ---------- Dinero (pesos chilenos, sin decimales) ---------- */

export function formatCLP(value) {
  const n = Math.round(Number(value) || 0);
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

/** Acepta "12.990", "$12990", "12 990". Devuelve null si no es un monto válido. */
export function parseCLP(text) {
  if (typeof text === "number") return Number.isFinite(text) ? Math.round(text) : null;
  const clean = String(text ?? "").replace(/[$\s.]/g, "").replace(",", ".");
  if (clean === "" || !/^\d+(\.\d+)?$/.test(clean)) return null;
  return Math.round(Number(clean));
}

/* ---------- Fechas (siempre en la hora local del negocio) ---------- */

const pad = n => String(n).padStart(2, "0");

/** "2026-12-05" para una fecha, en hora local. */
export function dayKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDayKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, days) {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + days);
  return dayKey(d);
}

/** Lista de días desde `endKey - (days-1)` hasta `endKey`, en orden. */
export function dayRange(endKey, days) {
  return Array.from({ length: days }, (_, i) => addDays(endKey, i - (days - 1)));
}

const sameDay = (iso, key) => Boolean(iso) && dayKey(iso) === key;

/* ---------- Pedidos ---------- */

export function orderTotal(items) {
  return (items ?? []).reduce((sum, it) => sum + Math.max(0, it.price | 0) * Math.max(0, it.qty | 0), 0);
}

export function itemsSummary(items, max = 3) {
  const list = (items ?? []).map(it => `${it.qty} × ${it.name}`);
  if (list.length <= max) return list.join(", ");
  return `${list.slice(0, max).join(", ")} y ${list.length - max} más`;
}

export const isClosed = order => order.status === "entregado" || order.status === "cancelado";
export const isPaid = order => Boolean(order.paid_at);
/** Falta cobrarlo: no está cancelado, no está pagado y tiene algo que cobrar (un examen gratis no). */
export const isPendingPayment = order => order.status !== "cancelado" && !isPaid(order) && order.total > 0;

/** Siguiente estado según el flujo del rubro (o null si ya terminó). */
export function nextStatus(flow, status) {
  const i = flow.indexOf(status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

/** Pedidos que hay que atender hoy: con entrega hoy, o atrasados y sin cerrar. */
export function ordersForToday(orders, todayKey) {
  return orders
    .filter(o => o.status !== "cancelado")
    .filter(o => {
      if (!o.due_at) return !isClosed(o) && sameDay(o.created_at, todayKey);
      const due = dayKey(o.due_at);
      return due === todayKey || (due < todayKey && !isClosed(o));
    })
    .sort((a, b) => Number(isClosed(a)) - Number(isClosed(b)) || byDueDate(a, b)); // lo pendiente primero
}

export function byDueDate(a, b) {
  const da = a.due_at ?? a.created_at;
  const db = b.due_at ?? b.created_at;
  return String(da).localeCompare(String(db));
}

/** Filtros de la pantalla de pedidos. */
export function filterOrders(orders, filter, todayKey, query = "") {
  const q = normalize(query);
  const matches = o =>
    !q ||
    normalize(o.customer_name).includes(q) ||
    String(o.number) === q.replace("#", "") ||
    (o.items ?? []).some(it => normalize(it.name).includes(q));

  const byFilter = {
    hoy: () => ordersForToday(orders, todayKey),
    proximos: () => orders.filter(o => !isClosed(o) && o.due_at && dayKey(o.due_at) > todayKey).sort(byDueDate),
    porcobrar: () => orders.filter(isPendingPayment).sort(byDueDate),
    todos: () => [...orders].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
  };
  return (byFilter[filter] ?? byFilter.todos)().filter(matches);
}

export function normalize(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

/* ---------- Caja ---------- */

/**
 * Todos los movimientos de caja de un día: ventas cobradas + ingresos y gastos manuales.
 * Las ventas se cuentan el día en que se cobraron (paid_at), no el día del pedido.
 */
export function cashForDay(orders, movements, key) {
  const sales = orders
    .filter(o => o.status !== "cancelado" && sameDay(o.paid_at, key))
    .map(o => ({
      id: `order-${o.id}`,
      source: "pedido",
      order_id: o.id,
      kind: "ingreso",
      amount: o.total,
      method: o.payment_method ?? "efectivo",
      concept: `Pedido #${o.number}${o.customer_name ? ` · ${o.customer_name}` : ""}`,
      at: o.paid_at,
    }));
  const manual = movements
    .filter(m => m.happened_on === key)
    .map(m => ({ ...m, source: "manual", at: m.created_at }));
  return [...sales, ...manual].sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export function summarizeCash(entries) {
  const totals = { ingresos: 0, gastos: 0, balance: 0, ventas: 0, byMethod: {} };
  for (const m of PAYMENT_METHODS) totals.byMethod[m.id] = 0;
  for (const e of entries) {
    const sign = e.kind === "gasto" ? -1 : 1;
    if (e.kind === "gasto") totals.gastos += e.amount;
    else totals.ingresos += e.amount;
    if (e.source === "pedido") totals.ventas += e.amount;
    totals.byMethod[e.method] = (totals.byMethod[e.method] ?? 0) + sign * e.amount;
  }
  totals.balance = totals.ingresos - totals.gastos;
  return totals;
}

/* ---------- Reportes ---------- */

export function periodReport(orders, movements, endKey, days) {
  const keys = dayRange(endKey, days);
  const inRange = key => key >= keys[0] && key <= keys[keys.length - 1];

  const perDay = keys.map(key => {
    const s = summarizeCash(cashForDay(orders, movements, key));
    return { key, ventas: s.ventas, ingresos: s.ingresos, gastos: s.gastos };
  });

  const paidOrders = orders.filter(o => o.status !== "cancelado" && o.paid_at && inRange(dayKey(o.paid_at)));
  const ventas = perDay.reduce((s, d) => s + d.ventas, 0);
  const ingresos = perDay.reduce((s, d) => s + d.ingresos, 0);
  const gastos = perDay.reduce((s, d) => s + d.gastos, 0);

  return {
    keys,
    perDay,
    ventas,
    ingresos,
    gastos,
    ganancia: ingresos - gastos,
    pedidos: paidOrders.length,
    ticketPromedio: paidOrders.length ? Math.round(ventas / paidOrders.length) : 0,
    topProducts: topProducts(paidOrders),
    byMethod: methodBreakdown(paidOrders),
    bestDay: perDay.reduce((best, d) => (d.ventas > (best?.ventas ?? 0) ? d : best), null),
  };
}

export function topProducts(orders, limit = 5) {
  const map = new Map();
  for (const o of orders) {
    for (const it of o.items ?? []) {
      const key = it.product_id ?? it.name;
      const prev = map.get(key) ?? { name: it.name, qty: 0, total: 0 };
      map.set(key, { ...prev, qty: prev.qty + it.qty, total: prev.total + it.qty * it.price });
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total || b.qty - a.qty).slice(0, limit);
}

export function methodBreakdown(orders) {
  return PAYMENT_METHODS.map(m => ({
    ...m,
    total: orders.filter(o => (o.payment_method ?? "efectivo") === m.id).reduce((s, o) => s + o.total, 0),
  }));
}

/* ---------- Clientes ---------- */

export function customerStats(customer, orders) {
  const mine = orders.filter(
    o => o.status !== "cancelado" && (o.customer_id === customer.id || (!o.customer_id && sameName(o.customer_name, customer.name)))
  );
  const last = mine.reduce((acc, o) => (!acc || o.created_at > acc ? o.created_at : acc), null);
  return { pedidos: mine.length, gastado: mine.filter(isPaid).reduce((s, o) => s + o.total, 0), ultimo: last };
}

const sameName = (a, b) => Boolean(a) && normalize(a) === normalize(b);

/** Número para wa.me: solo dígitos y con 56 si es un celular chileno de 9 dígitos. */
export function whatsappNumber(phone) {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("9")) return `56${digits}`;
  if (digits.length === 8) return `569${digits}`;
  return digits.length >= 10 ? digits : null;
}

/* ---------- Validación (en la frontera: formularios) ---------- */

const text = v => String(v ?? "").trim();
const optional = v => (text(v) === "" ? null : text(v));

function result(errors, value) {
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function validateProduct(input) {
  const errors = {};
  const name = text(input.name);
  const category = text(input.category) || "General";
  const price = parseCLP(input.price);
  if (!name) errors.name = "Escribe el nombre.";
  else if (name.length > LIMITS.name) errors.name = `Máximo ${LIMITS.name} letras.`;
  if (category.length > LIMITS.category) errors.category = `Máximo ${LIMITS.category} letras.`;
  if (price === null) errors.price = "Escribe un precio, por ejemplo 12.990";
  else if (price > LIMITS.maxPrice) errors.price = "El precio es demasiado alto.";
  const description = optional(input.description);
  if (description && description.length > LIMITS.description) errors.description = `Máximo ${LIMITS.description} letras.`;
  return result(errors, { name, category, price, description, sold_out: Boolean(input.sold_out) });
}

export function validateCustomer(input) {
  const errors = {};
  const name = text(input.name);
  const phone = optional(input.phone);
  const notes = optional(input.notes);
  if (!name) errors.name = "Escribe el nombre.";
  else if (name.length > LIMITS.name) errors.name = `Máximo ${LIMITS.name} letras.`;
  if (phone && (phone.length > LIMITS.phone || !/^[+\d\s()-]+$/.test(phone))) errors.phone = "Usa solo números, por ejemplo 9 1234 5678";
  if (notes && notes.length > LIMITS.notes) errors.notes = `Máximo ${LIMITS.notes} letras.`;
  return result(errors, { name, phone, notes });
}

export function validateOrder(input) {
  const errors = {};
  const items = (input.items ?? [])
    .filter(it => it.qty > 0)
    .map(it => ({
      product_id: it.product_id ?? null,
      name: text(it.name).slice(0, LIMITS.name),
      price: Math.min(LIMITS.maxPrice, Math.max(0, Math.round(Number(it.price) || 0))),
      qty: Math.min(LIMITS.maxQty, Math.round(Number(it.qty) || 0)),
    }));
  if (!items.length) errors.items = "Agrega al menos un producto.";
  if (items.length > LIMITS.maxLines) errors.items = `Máximo ${LIMITS.maxLines} productos distintos.`;

  const customer_name = optional(input.customer_name);
  const customer_phone = optional(input.customer_phone);
  if (customer_name && customer_name.length > LIMITS.name) errors.customer_name = `Máximo ${LIMITS.name} letras.`;
  if (customer_phone && (customer_phone.length > LIMITS.phone || !/^[+\d\s()-]+$/.test(customer_phone)))
    errors.customer_phone = "Usa solo números, por ejemplo 9 1234 5678";

  const notes = optional(input.notes);
  if (notes && notes.length > LIMITS.notes) errors.notes = `Máximo ${LIMITS.notes} letras.`;

  let due_at = null;
  if (input.due_date) {
    const d = new Date(`${input.due_date}T${input.due_time || "12:00"}`);
    if (Number.isNaN(d.getTime())) errors.due_date = "Revisa la fecha.";
    else due_at = d.toISOString();
  }

  const status = STATUS_IDS.includes(input.status) ? input.status : "nuevo";
  const payment_method = METHOD_IDS.includes(input.payment_method) ? input.payment_method : null;

  return result(errors, {
    customer_id: input.customer_id ?? null,
    customer_name,
    customer_phone,
    items,
    total: orderTotal(items),
    due_at,
    notes,
    status,
    payment_method,
    paid_at: input.paid_at ?? null,
  });
}

export function validateMovement(input) {
  const errors = {};
  const kind = input.kind === "ingreso" ? "ingreso" : "gasto";
  const amount = parseCLP(input.amount);
  const concept = text(input.concept);
  const method = METHOD_IDS.includes(input.method) ? input.method : "efectivo";
  const happened_on = /^\d{4}-\d{2}-\d{2}$/.test(input.happened_on ?? "") ? input.happened_on : dayKey(new Date());
  if (amount === null || amount < 1) errors.amount = "Escribe el monto, por ejemplo 15.000";
  else if (amount > LIMITS.maxPrice) errors.amount = "El monto es demasiado alto.";
  if (!concept) errors.concept = kind === "gasto" ? "¿En qué se gastó? Ej: harina, luz, arriendo." : "¿De dónde viene este ingreso?";
  else if (concept.length > LIMITS.concept) errors.concept = `Máximo ${LIMITS.concept} letras.`;
  return result(errors, { kind, amount, concept, method, happened_on });
}

export function validateBusiness(input) {
  const errors = {};
  const name = text(input.name);
  if (!name) errors.name = "Escribe el nombre del negocio.";
  else if (name.length > LIMITS.name) errors.name = `Máximo ${LIMITS.name} letras.`;
  const phone = optional(input.phone);
  if (phone && (phone.length > LIMITS.phone || !/^[+\d\s()-]+$/.test(phone))) errors.phone = "Usa solo números.";
  const address = optional(input.address);
  if (address && address.length > 160) errors.address = "Máximo 160 letras.";
  const rubro = ["cafeteria", "barberia", "optica", "tienda"].includes(input.rubro) ? input.rubro : "cafeteria";
  return result(errors, { name, phone, address, rubro });
}

/* ---------- Exportar ---------- */

/** CSV con separador ";" (lo abre Excel en español sin pasos extra). */
export function toCSV(rows, columns) {
  const cell = v => {
    const s = String(v ?? "");
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // evita fórmulas inyectadas en Excel
    return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const head = columns.map(c => cell(c.label)).join(";");
  const body = rows.map(r => columns.map(c => cell(c.value(r))).join(";"));
  return [head, ...body].join("\r\n");
}
