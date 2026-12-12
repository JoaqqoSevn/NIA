/* NIA Panel · almacenamiento del modo demo (en el navegador, sin cuenta).
   Implementa la misma interfaz que store/supabase.js. */
import { buildDemoData } from "../rubros.js";
import { orderTotal } from "../domain.js";

export const DEMO_KEY = "nia-panel-demo-v1";
const TABLES = ["products", "customers", "orders", "cash_movements"];

/**
 * @param {{ storage?: Storage, now?: () => Date, uuid?: () => string }} [deps]
 */
export function createLocalStore({ storage = globalThis.localStorage, now = () => new Date(), uuid = () => crypto.randomUUID() } = {}) {
  const read = () => {
    try {
      const raw = storage.getItem(DEMO_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null; // datos corruptos: se tratan como "sin demo" y se puede reiniciar
    }
  };

  const write = state => {
    try {
      storage.setItem(DEMO_KEY, JSON.stringify(state));
    } catch {
      throw new Error("No se pudo guardar en este navegador. Libera espacio o reinicia el demo.");
    }
    return state;
  };

  const requireState = () => {
    const state = read();
    if (!state) throw new Error("El demo no está iniciado.");
    return state;
  };

  const assertTable = table => {
    if (!TABLES.includes(table)) throw new Error(`Tabla desconocida: ${table}`);
  };

  const prepareOrder = (data, previous) => ({
    ...data,
    total: orderTotal(data.items ?? previous?.items),
  });

  return {
    mode: "demo",

    auth: {
      async session() {
        const state = read();
        return state ? { email: "demo@nia.cl", demo: true } : null;
      },
      async signIn() {
        throw new Error("En el demo no se necesita contraseña.");
      },
      async signOut() {
        storage.removeItem(DEMO_KEY);
      },
      async resetPassword() {},
      async updatePassword() {},
      onRecovery() {},
    },

    /** Crea (o reemplaza) los datos de ejemplo del rubro elegido, o los de un negocio (clientes-demo.js). */
    async startDemo(rubroId, clientId) {
      write(buildDemoData(rubroId, { now: now(), uuid, clientId }));
    },

    async loadBusiness() {
      const { business } = requireState();
      return { ...business, role: "owner" };
    },

    async updateBusiness(patch) {
      const state = requireState();
      const business = { ...state.business, ...patch };
      write({ ...state, business });
      return business;
    },

    async list(table) {
      assertTable(table);
      return [...(requireState()[table] ?? [])];
    },

    async create(table, data) {
      assertTable(table);
      const state = requireState();
      const base = { ...data, id: uuid(), created_at: now().toISOString() };
      let business = state.business;
      let row = base;
      if (table === "orders") {
        business = { ...business, order_seq: (business.order_seq ?? 0) + 1 };
        row = { ...prepareOrder(base), number: business.order_seq };
      }
      write({ ...state, business, [table]: [...state[table], row] });
      return row;
    },

    async update(table, id, patch) {
      assertTable(table);
      const state = requireState();
      const current = state[table].find(r => r.id === id);
      if (!current) throw new Error("Ese registro ya no existe.");
      const merged = { ...current, ...patch, id, created_at: current.created_at };
      const row = table === "orders" ? { ...prepareOrder(merged, current), number: current.number } : merged;
      write({ ...state, [table]: state[table].map(r => (r.id === id ? row : r)) });
      return row;
    },

    async remove(table, id) {
      assertTable(table);
      const state = requireState();
      const next = { ...state, [table]: state[table].filter(r => r.id !== id) };
      if (table === "customers") {
        next.orders = state.orders.map(o => (o.customer_id === id ? { ...o, customer_id: null } : o));
      }
      write(next);
    },
  };
}
