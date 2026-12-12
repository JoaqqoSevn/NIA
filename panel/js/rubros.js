/* NIA Panel · vocabulario y datos de ejemplo por rubro.
   Un mismo panel sirve a una cafetería, una barbería o una tienda: solo cambian las palabras. */
import { dayKey } from "./domain.js";
import { DEFAULT_SCHEDULE } from "./agenda.js";
import { DEMO_CLIENTS } from "./clientes-demo.js";

export const RUBROS = Object.freeze({
  cafeteria: {
    id: "cafeteria",
    label: "Cafetería o pastelería",
    emoji: "☕",
    item: "producto",
    items: "productos",
    itemsTitle: "Productos y carta",
    order: "pedido",
    orderGender: "m",
    orders: "pedidos",
    ordersTitle: "Pedidos",
    newOrder: "Nuevo pedido",
    soldOut: "Agotado",
    dueLabel: "Fecha de entrega",
    dueShort: "Entrega",
    flow: ["nuevo", "preparando", "listo", "entregado"],
    status: {
      nuevo: "Nuevo",
      preparando: "En preparación",
      listo: "Listo para entregar",
      entregado: "Entregado",
      cancelado: "Cancelado",
    },
    advance: { nuevo: "Empezar a preparar", preparando: "Marcar como listo", listo: "Marcar como entregado" },
    readyMessage: "¡Hola {nombre}! Tu pedido #{numero} ya está listo para retirar 🎉",
    categories: ["Tortas", "Pastelería", "Café", "Salados", "Bebidas"],
  },
  barberia: {
    id: "barberia",
    label: "Barbería, peluquería o servicios",
    emoji: "💈",
    item: "servicio",
    items: "servicios",
    itemsTitle: "Servicios y precios",
    order: "reserva",
    orderGender: "f",
    orders: "reservas",
    ordersTitle: "Reservas",
    newOrder: "Nueva reserva",
    soldOut: "No disponible",
    dueLabel: "Día y hora",
    dueShort: "Hora",
    flow: ["nuevo", "preparando", "entregado"],
    status: {
      nuevo: "Agendada",
      preparando: "En atención",
      listo: "Terminada",
      entregado: "Atendida",
      cancelado: "Cancelada",
    },
    advance: { nuevo: "Empezar atención", preparando: "Marcar como atendida" },
    readyMessage: "¡Hola {nombre}! Te recordamos tu hora de hoy. Te esperamos 💈",
    categories: ["Cortes", "Barba", "Color", "Tratamientos", "Productos"],
    bookingCategories: ["Cortes", "Barba", "Color", "Tratamientos"],
  },
  optica: {
    id: "optica",
    label: "Óptica o centro de salud",
    emoji: "👓",
    item: "servicio",
    items: "servicios",
    itemsTitle: "Servicios y productos",
    order: "reserva",
    orderGender: "f",
    orders: "reservas",
    ordersTitle: "Reservas",
    newOrder: "Nueva reserva",
    soldOut: "No disponible",
    dueLabel: "Día y hora",
    dueShort: "Hora",
    flow: ["nuevo", "preparando", "entregado"],
    status: {
      nuevo: "Agendada",
      preparando: "En atención",
      listo: "Terminada",
      entregado: "Atendida",
      cancelado: "Cancelada",
    },
    advance: { nuevo: "Empezar atención", preparando: "Marcar como atendida" },
    readyMessage: "¡Hola {nombre}! Te recordamos tu hora en la óptica. Te esperamos 👓",
    categories: ["Exámenes", "Servicios", "Lentes", "Accesorios"],
    /* Solo estas categorías se pueden reservar desde la página pública. */
    bookingCategories: ["Exámenes", "Servicios"],
  },
  tienda: {
    id: "tienda",
    label: "Tienda o emprendimiento",
    emoji: "🛍️",
    item: "producto",
    items: "productos",
    itemsTitle: "Productos y stock",
    order: "pedido",
    orderGender: "m",
    orders: "pedidos",
    ordersTitle: "Pedidos",
    newOrder: "Nuevo pedido",
    soldOut: "Sin stock",
    dueLabel: "Fecha de despacho o retiro",
    dueShort: "Despacho",
    flow: ["nuevo", "preparando", "listo", "entregado"],
    status: {
      nuevo: "Nuevo",
      preparando: "Preparando",
      listo: "Listo para despacho",
      entregado: "Entregado",
      cancelado: "Cancelado",
    },
    advance: { nuevo: "Empezar a preparar", preparando: "Marcar como listo", listo: "Marcar como entregado" },
    readyMessage: "¡Hola {nombre}! Tu pedido #{numero} ya está listo para despacho 📦",
    categories: ["Ropa", "Accesorios", "Hogar", "Regalos", "Otros"],
  },
});

export const getRubro = id => RUBROS[id] ?? RUBROS.cafeteria;

/**
 * Elige la forma que concuerda con la palabra del rubro: "el pedido" / "la reserva".
 * @param {{ orderGender: "m" | "f" }} rubro
 * @param {string} masculine
 * @param {string} feminine
 * @returns {string}
 */
export const byGender = (rubro, masculine, feminine) => (rubro.orderGender === "f" ? feminine : masculine);

/* ---------- Datos de ejemplo para el modo demo ---------- */

const SEED = {
  cafeteria: {
    business: { name: "Café Aurora", phone: "9 1234 5678", address: "Av. Providencia 1234, Santiago" },
    products: [
      ["Torta tres leches (15 personas)", "Tortas", 24990],
      ["Torta de chocolate (20 personas)", "Tortas", 29990],
      ["Kuchen de nuez", "Pastelería", 12990],
      ["Alfajor de manjar", "Pastelería", 1500],
      ["Café latte", "Café", 2800],
      ["Capuccino", "Café", 3000],
      ["Empanada de pino", "Salados", 2500],
      ["Jugo natural", "Bebidas", 2900],
    ],
    customers: [
      ["María José Rojas", "9 8765 4321", "Siempre pide sin azúcar"],
      ["Pedro Soto", "9 5555 1234", ""],
      ["Camila Fuentes", "9 4444 9876", "Retira los sábados"],
      ["Oficina Lumen", "2 2345 6789", "Factura a nombre de la empresa"],
    ],
    expenses: [["Harina y azúcar", 18500], ["Leche y crema", 12400], ["Gas", 21000]],
  },
  barberia: {
    business: { name: "Barbería El Bigote", phone: "9 2233 4455", address: "Calle Larga 456, Ñuñoa" },
    products: [
      ["Corte clásico", "Cortes", 10000],
      ["Corte + barba", "Cortes", 15000],
      ["Fade degradado", "Cortes", 12000],
      ["Perfilado de barba", "Barba", 7000],
      ["Afeitado con toalla caliente", "Barba", 9000],
      ["Visos", "Color", 25000],
      ["Cera para el pelo", "Productos", 8990],
    ],
    customers: [
      ["Diego Morales", "9 1111 2222", "Corte cada 3 semanas"],
      ["Matías Pérez", "9 3333 4444", ""],
      ["Javier Contreras", "9 6666 7777", "Prefiere a Nico"],
      ["Tomás Herrera", "9 8888 9999", ""],
    ],
    expenses: [["Navajas y insumos", 15990], ["Toallas lavandería", 8000], ["Arriendo sillón", 60000]],
  },
  optica: {
    business: { name: "Óptica Visión Clara", phone: "9 5432 1098", address: "Maipú, a pasos del Metro Del Sol" },
    products: [
      ["Examen visual computarizado", "Exámenes", 0],
      ["Examen visual niños", "Exámenes", 0],
      ["Prueba de lentes de contacto", "Exámenes", 10000],
      ["Retiro de lentes", "Servicios", 0],
      ["Ajuste o reparación de marco", "Servicios", 3000],
      ["Marco + cristales monofocales", "Lentes", 39990],
      ["Cristales con filtro azul", "Lentes", 29990],
      ["Lentes de sol polarizados", "Lentes", 24990],
      ["Estuche y paño", "Accesorios", 4990],
    ],
    customers: [
      ["Rosa Muñoz", "9 7654 3210", "Usa bifocales, control cada año"],
      ["Carlos Vargas", "9 2468 1357", ""],
      ["Antonella Díaz", "9 1357 2468", "Lentes de contacto mensuales"],
      ["Jorge Pizarro", "9 8642 9753", "Viene con su hijo de 8 años"],
    ],
    expenses: [["Cristales laboratorio", 85000], ["Líquido para lentes", 12990], ["Arriendo local", 350000]],
  },
  tienda: {
    business: { name: "Tienda Lirio", phone: "9 7777 1212", address: "Despachos a todo Santiago" },
    products: [
      ["Polerón oversize", "Ropa", 24990],
      ["Polera estampada", "Ropa", 12990],
      ["Aros de plata", "Accesorios", 9990],
      ["Tote bag", "Accesorios", 7990],
      ["Vela aromática", "Hogar", 8990],
      ["Taza cerámica", "Hogar", 6990],
      ["Caja de regalo", "Regalos", 19990],
    ],
    customers: [
      ["Fernanda Lagos", "9 2121 3434", "Despacho a Maipú"],
      ["Valentina Ríos", "9 5656 7878", ""],
      ["Ignacia Vera", "9 9090 1010", "Clienta frecuente de Instagram"],
      ["Sofía Castro", "9 4343 6565", ""],
    ],
    expenses: [["Bolsas y etiquetas", 14990], ["Envío Starken", 9800], ["Publicidad Instagram", 25000]],
  },
};

/**
 * Arma un negocio de ejemplo con pedidos repartidos en los últimos 7 días.
 * `random` se puede inyectar para que las pruebas sean repetibles.
 * Con `clientId` (ver clientes-demo.js) usa los datos de ese negocio en vez de los de ejemplo.
 */
export function buildDemoData(rubroId, { now = new Date(), random = mulberry32(7), uuid, clientId } = {}) {
  const client = clientId ? DEMO_CLIENTS[clientId] : null;
  const rubro = getRubro(client?.rubro ?? rubroId);
  const seed = client ?? SEED[rubro.id];
  const id = uuid ?? (() => crypto.randomUUID());
  const pick = list => list[Math.floor(random() * list.length)];
  const methods = ["efectivo", "debito", "credito", "transferencia"];

  const products = seed.products.map(([name, category, price], i) => ({
    id: id(),
    name,
    category,
    price,
    description: null,
    sold_out: i === seed.products.length - 1 && rubro.id === "cafeteria",
    created_at: now.toISOString(),
  }));

  const customers = seed.customers.map(([name, phone, notes]) => ({
    id: id(),
    name,
    phone,
    notes: notes || null,
    created_at: now.toISOString(),
  }));

  const at = (daysAgo, hour, minute = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const orders = [];
  let number = 0;
  const inHours = hours => {
    const d = new Date(now);
    d.setHours(Math.min(d.getHours() + hours, 23), 0, 0, 0);
    return d.toISOString();
  };
  const addOrder = ({ daysAgo, hour, status, paid, dueDaysAgo = daysAgo, dueHour = hour + 2, dueAt }) => {
    const customer = pick(customers);
    const lines = 1 + Math.floor(random() * (rubro.item === "servicio" ? 1 : 3));
    const items = Array.from({ length: lines }, () => pick(products.filter(p => !p.sold_out))).reduce((acc, p) => {
      const found = acc.find(it => it.product_id === p.id);
      return found
        ? acc.map(it => (it === found ? { ...it, qty: it.qty + 1 } : it))
        : [...acc, { product_id: p.id, name: p.name, price: p.price, qty: 1 }];
    }, []);
    number += 1;
    orders.push({
      id: id(),
      number,
      customer_id: customer.id,
      customer_name: customer.name,
      customer_phone: customer.phone,
      items,
      total: items.reduce((s, it) => s + it.price * it.qty, 0),
      status,
      due_at: dueAt ?? at(dueDaysAgo, Math.min(dueHour, 20)),
      paid_at: paid ? at(Math.max(dueDaysAgo, 0), Math.min(dueHour, 20), 15) : null,
      payment_method: paid ? pick(methods) : null,
      notes: null,
      created_at: at(daysAgo, hour),
    });
  };

  for (let daysAgo = 6; daysAgo >= 1; daysAgo -= 1) {
    const count = 3 + Math.floor(random() * 4);
    for (let i = 0; i < count; i += 1) addOrder({ daysAgo, hour: 9 + i, status: "entregado", paid: true });
  }
  const last = rubro.flow[rubro.flow.length - 1];
  addOrder({ daysAgo: 0, hour: 9, status: last, paid: true });
  addOrder({ daysAgo: 0, hour: 10, status: last, paid: true });
  // Pendientes de hoy, con hora en el futuro para que el demo se vea "vivo" a cualquier hora
  addOrder({ daysAgo: 1, hour: 16, status: rubro.flow[1], paid: false, dueAt: inHours(1) });
  addOrder({ daysAgo: 0, hour: 8, status: rubro.flow.includes("listo") ? "listo" : rubro.flow[1], paid: false, dueAt: inHours(2) });
  addOrder({ daysAgo: 0, hour: 8, status: "nuevo", paid: false, dueAt: inHours(3) });
  addOrder({ daysAgo: 0, hour: 12, status: "nuevo", paid: true, dueDaysAgo: -2, dueHour: 11 });

  // Negocios con agenda: algunas horas de los próximos días ya tomadas desde la página de reservas
  const hasAgenda = Boolean(rubro.bookingCategories);
  const online = new Set();
  if (hasAgenda) {
    [[-1, 11], [-1, 16], [-2, 10], [-3, 17]].forEach(([dueDaysAgo, dueHour]) => {
      addOrder({ daysAgo: 0, hour: 7, status: "nuevo", paid: false, dueDaysAgo, dueHour });
      online.add(orders[orders.length - 1].id);
    });
  }

  const openingCash = {
    id: id(),
    kind: "ingreso",
    amount: 30000,
    concept: "Fondo de caja inicial",
    method: "efectivo",
    happened_on: dayKey(at(0, 8)),
    created_at: at(0, 8),
  };
  const expenses = seed.expenses.map(([concept, amount], i) => ({
    id: id(),
    kind: "gasto",
    amount,
    concept,
    method: i === 2 ? "transferencia" : "efectivo",
    happened_on: dayKey(at(i * 2, 8)),
    created_at: at(i * 2, 8),
  }));

  return {
    business: {
      id: id(),
      rubro: rubro.id,
      order_seq: number,
      ...seed.business,
      ...(hasAgenda ? { schedule: client?.schedule ?? DEFAULT_SCHEDULE } : {}),
      ...(client ? { demo_client: client.id } : {}),
    },
    products,
    customers,
    orders: orders.map(o => (online.has(o.id) ? { ...o, source: "online" } : o)),
    cash_movements: [openingCash, ...expenses],
  };
}

/** Generador pseudoaleatorio pequeño y determinista. */
export function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
