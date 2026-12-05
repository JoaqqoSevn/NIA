/* NIA Panel · elige dónde se guardan los datos.
   - Con Supabase configurado en config.js → base de datos real.
   - Sin configurar, o abriendo la página con ?demo → modo demo en el navegador. */
import { SUPABASE } from "../config.js";
import { createLocalStore } from "./local.js";

export const isSupabaseConfigured = () => Boolean(SUPABASE.url && SUPABASE.anonKey);

export function wantsDemo(search = location.search) {
  return new URLSearchParams(search).has("demo") || !isSupabaseConfigured();
}

export async function createStore() {
  if (wantsDemo()) return createLocalStore();
  const { createSupabaseStore } = await import("./supabase.js");
  return createSupabaseStore(SUPABASE);
}
