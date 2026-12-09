import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { configSupabase } from "./config";

/** Cliente de Supabase Auth ligado a las cookies de la petición (Server Components y acciones). */
export async function supabaseServidor() {
  const { url, llave } = configSupabase();
  const almacen = await cookies();
  return createServerClient(url, llave, {
    cookies: {
      getAll: () => almacen.getAll(),
      setAll(lista) {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, options);
        } catch {
          // Llamado desde un Server Component (solo lectura): el proxy ya refresca la sesión.
        }
      },
    },
  });
}
