/* NIA · de dónde saca y dónde guarda las reservas la página pública.
   Las dos fuentes tienen la misma forma:
     load()   → { business, schedule, services, busy }   (busy: [{ due_at, status }], sin datos personales)
     busy()   → horas ocupadas actualizadas
     book(b)  → guarda la reserva ya validada; devuelve { id, due_at, service, customer_name }

   - Demo: guarda en el navegador, en el mismo lugar que el panel demo.
   - Real: llama a las funciones públicas de Supabase (nia_reservas_info y nia_reservar),
     que vuelven a validar todo en el servidor. */
import { createLocalStore } from "./store/local.js";
import { getRubro } from "./rubros.js";
import { DEFAULT_SCHEDULE, bookingServices, findCustomerByPhone } from "./agenda.js";
import { DEMO_CLIENTS } from "./clientes-demo.js";

const DEMO_RUBRO = "optica";
const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";
const busyOf = orders => orders.map(o => ({ due_at: o.due_at, status: o.status }));

export function createDemoSource({ store = createLocalStore(), clientId = null } = {}) {
  return {
    mode: "demo",

    async load() {
      let business = await store.loadBusiness().catch(() => null);
      // Demo de un negocio puntual (?demo=bluptica): sus datos, aunque hubiera otro demo abierto.
      // Demo general: si el panel demo era de un rubro sin agenda (ej. cafetería), parte con una óptica.
      const wrongClient = clientId && business?.demo_client !== clientId;
      if (!business || wrongClient || !getRubro(business.rubro).bookingCategories) {
        await store.startDemo(clientId ? DEMO_CLIENTS[clientId].rubro : DEMO_RUBRO, clientId ?? undefined);
        business = await store.loadBusiness();
      }
      const [products, orders] = await Promise.all([store.list("products"), store.list("orders")]);
      return {
        business,
        // En una demo personalizada manda el horario de clientes-demo.js, aunque el navegador tenga datos de antes
        schedule: (clientId && DEMO_CLIENTS[clientId].schedule) ?? business.schedule ?? DEFAULT_SCHEDULE,
        services: bookingServices(products, getRubro(business.rubro)),
        busy: busyOf(orders),
      };
    },

    async busy() {
      return busyOf(await store.list("orders"));
    },

    async book(booking) {
      const customers = await store.list("customers");
      const existing = findCustomerByPhone(customers, booking.customer_phone);
      const customer = existing ?? await store.create("customers", { name: booking.customer_name, phone: booking.customer_phone, notes: null });
      const order = await store.create("orders", { ...booking, customer_id: customer.id });
      return { id: order.id, due_at: order.due_at, service: order.items[0]?.name, customer_name: order.customer_name };
    },
  };
}

/** Error de Supabase → mensaje para el público. Los de nuestras funciones (P0001) ya vienen escritos para personas. */
export function publicError(error) {
  const message = error?.message ?? "";
  if (error?.code === "P0001" && message) return new Error(message, { cause: error });
  if (/Failed to fetch|NetworkError|network request failed/i.test(message))
    return new Error("No hay conexión a internet. Revisa tu wifi o datos e intenta de nuevo.", { cause: error });
  console.error("[NIA Reservas]", error); // detalle técnico para soporte
  return new Error("Algo salió mal. Intenta de nuevo en un momento o escríbele al local.", { cause: error });
}

/**
 * @param {{ url: string, anonKey: string }} config  datos públicos de Supabase (config.js)
 * @param {string} slug  nombre del link del negocio (?n=optica-vision-clara)
 */
export async function createRemoteSource(config, slug, { loadClient = () => import(SUPABASE_JS) } = {}) {
  const { createClient } = await loadClient();
  const client = createClient(config.url, config.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const call = async (fn, args) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw publicError(error);
    return data;
  };
  const info = () => call("nia_reservas_info", { p_slug: slug });

  return {
    mode: "supabase",

    async load() {
      const data = await info();
      return { business: data.business, schedule: data.schedule, services: data.services, busy: data.busy };
    },

    async busy() {
      return (await info()).busy;
    },

    async book(booking, { day, time, serviceId }) {
      return call("nia_reservar", {
        p_slug: slug,
        p_servicio: serviceId,
        p_dia: day,
        p_hora: time,
        p_nombre: booking.customer_name,
        p_celular: booking.customer_phone,
        p_comentario: booking.notes,
      });
    },
  };
}
