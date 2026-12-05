/* NIA Panel · almacenamiento real en Supabase.
   Los permisos los hace cumplir la base de datos (Row Level Security, ver supabase/schema.sql):
   aunque alguien manipule el navegador, solo puede tocar los datos de su propio negocio. */

const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm";
const TABLES = ["products", "customers", "orders", "cash_movements"];
const HISTORY_DAYS = 200; // historial cargado: alcanza para comparar 3 meses con los 3 anteriores
const MAX_ROWS = 2000;

const FRIENDLY = [
  [/Invalid login credentials/i, "El correo o la contraseña no coinciden."],
  [/Email not confirmed/i, "Falta confirmar el correo. Revisa tu bandeja de entrada."],
  [/Failed to fetch|NetworkError when attempting|network request failed/i, "No hay conexión a internet. Revisa tu wifi o datos e intenta de nuevo."],
  [/JWT expired|Auth session missing|refresh token/i, "Tu sesión expiró. Vuelve a entrar."],
  [/row-level security|permission denied/i, "No tienes permiso para hacer esto."],
  [/Password should be/i, "La contraseña debe tener al menos 8 caracteres."],
];

/** Convierte errores técnicos en mensajes que entiende cualquier persona. */
export function friendlyError(error) {
  const message = error?.message ?? String(error ?? "");
  // P0001 = "raise exception" de nuestros propios triggers: ya vienen escritos para el usuario
  if (error?.code === "P0001" && message) return new Error(message, { cause: error });
  console.error("[NIA Panel]", error); // detalle técnico para soporte
  const match = FRIENDLY.find(([re]) => re.test(message));
  return new Error(match ? match[1] : "Algo salió mal. Intenta de nuevo en un momento.", { cause: error });
}

const unwrap = ({ data, error }) => {
  if (error) throw friendlyError(error);
  return data;
};

export async function createSupabaseStore({ url, anonKey }) {
  const { createClient } = await import(SUPABASE_JS);
  const client = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  let businessId = null;

  const assertTable = table => {
    if (!TABLES.includes(table)) throw new Error(`Tabla desconocida: ${table}`);
  };

  const sinceISO = () => {
    const d = new Date();
    d.setDate(d.getDate() - HISTORY_DAYS);
    return d.toISOString();
  };

  return {
    mode: "supabase",

    auth: {
      async session() {
        const { data } = await client.auth.getSession();
        return data.session ? { email: data.session.user.email } : null;
      },
      async signIn(email, password) {
        unwrap(await client.auth.signInWithPassword({ email: email.trim(), password }));
      },
      async signOut() {
        businessId = null;
        await client.auth.signOut();
      },
      async resetPassword(email) {
        const redirectTo = `${location.origin}${location.pathname}`;
        unwrap(await client.auth.resetPasswordForEmail(email.trim(), { redirectTo }));
      },
      async updatePassword(password) {
        unwrap(await client.auth.updateUser({ password }));
      },
      onRecovery(callback) {
        client.auth.onAuthStateChange(event => {
          if (event === "PASSWORD_RECOVERY") callback();
        });
      },
    },

    async loadBusiness() {
      const { data: auth } = await client.auth.getUser();
      if (!auth.user) throw new Error("Tu sesión expiró. Vuelve a entrar.");
      const members = unwrap(
        await client.from("members").select("business_id, role").eq("user_id", auth.user.id).order("created_at").limit(1)
      );
      if (!members.length) {
        throw new Error("Tu usuario todavía no tiene un negocio asignado. Escríbele a NIA para activarlo.");
      }
      businessId = members[0].business_id;
      const business = unwrap(await client.from("businesses").select("*").eq("id", businessId).single());
      return { ...business, role: members[0].role };
    },

    async updateBusiness(patch) {
      const { name, phone, address, rubro } = patch;
      return unwrap(
        await client.from("businesses").update({ name, phone, address, rubro }).eq("id", businessId).select().single()
      );
    },

    async list(table) {
      assertTable(table);
      let query = client.from(table).select("*").eq("business_id", businessId).limit(MAX_ROWS);
      if (table === "orders") {
        const since = sinceISO();
        query = query
          // recientes + todo lo que sigue sin cobrar, aunque sea antiguo
          .or(`created_at.gte.${since},due_at.gte.${since},paid_at.gte.${since},and(paid_at.is.null,status.neq.cancelado)`)
          .order("created_at", { ascending: false });
      } else if (table === "cash_movements") {
        query = query.gte("happened_on", sinceISO().slice(0, 10)).order("happened_on", { ascending: false });
      } else {
        query = query.order("name");
      }
      return unwrap(await query);
    },

    async create(table, data) {
      assertTable(table);
      const row = { ...data, business_id: businessId };
      delete row.id;
      delete row.number;
      return unwrap(await client.from(table).insert(row).select().single());
    },

    async update(table, id, patch) {
      assertTable(table);
      const clean = { ...patch };
      for (const key of ["id", "business_id", "number", "created_at"]) delete clean[key];
      return unwrap(await client.from(table).update(clean).eq("id", id).eq("business_id", businessId).select().single());
    },

    async remove(table, id) {
      assertTable(table);
      unwrap(await client.from(table).delete().eq("id", id).eq("business_id", businessId));
    },
  };
}
