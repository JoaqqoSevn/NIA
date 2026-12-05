/* NIA Panel · configuración por cliente.

   Deja ambos valores vacíos para usar el MODO DEMO (los datos quedan solo en el navegador).
   Para usar la base de datos real, copia estos dos datos desde
   Supabase → Project Settings → API:

   - url:      "Project URL"
   - anonKey:  "anon public" key

   La anon key es PÚBLICA por diseño (va en el navegador). Lo que protege los datos
   son las reglas de Row Level Security de supabase/schema.sql.
   NUNCA pegues aquí la "service_role" key. */

export const SUPABASE = Object.freeze({
  url: "",
  anonKey: "",
});

/* Datos de soporte que ve el cliente en "Ajustes" (tu marca, tu WhatsApp). */
export const SUPPORT = Object.freeze({
  brand: "NIA.cl",
  whatsapp: "56945542404",
  site: "https://nia.cl",
});
