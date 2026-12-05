/* NIA Panel · configuración por cliente.

   Deja ambos valores vacíos para usar el MODO DEMO (los datos quedan solo en el navegador).
   Para usar la base de datos real, copia estos dos datos desde
   Supabase → Project Settings → API Keys:

   - url:      "https://<id-del-proyecto>.supabase.co"
   - anonKey:  la "Publishable key" (sb_publishable_…) o la antigua "anon public"

   Esa clave es PÚBLICA por diseño (va en el navegador). Lo que protege los datos
   son las reglas de Row Level Security de supabase/schema.sql.
   NUNCA pegues aquí la "Secret key" (sb_secret_…) ni la "service_role". */

export const SUPABASE = Object.freeze({
  url: "https://smjogcnwbrqevlgtdrrj.supabase.co",
  anonKey: "sb_publishable_03VTBy9ALTiMbDa5IMEUKw_QJwYSJ92",
});

/* Datos de soporte que ve el cliente en "Ajustes" (tu marca, tu WhatsApp). */
export const SUPPORT = Object.freeze({
  brand: "NIA.cl",
  whatsapp: "56945542404",
  site: "https://solucionesnia.netlify.app",
});
