// Solo servidor: la app no usa cliente de Supabase en el navegador, así que estas
// variables NO llevan el prefijo NEXT_PUBLIC_ y nunca viajan al bundle del cliente.
export function configSupabase() {
  const url = process.env.SUPABASE_URL;
  const llave = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !llave) throw new Error("Faltan SUPABASE_URL o SUPABASE_PUBLISHABLE_KEY");
  return { url, llave };
}
