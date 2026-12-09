import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { configSupabase } from "@/lib/supabase/config";

// Comprobación RÁPIDA y refresco de sesión. No es la autorización: cada página y acción
// del panel vuelve a verificar sesión, MFA y rol en el servidor (lib/sesion.ts).
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const { url, llave } = configSupabase();

  const supabase = createServerClient(url, llave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(lista) {
        for (const { name, value } of lista) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of lista) respuesta.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const hayUsuario = Boolean(data?.claims);
  const ruta = request.nextUrl.pathname;

  if (!hayUsuario && ruta !== "/admin/login") {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  if (hayUsuario && ruta === "/admin/login") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }
  return respuesta;
}

export const config = { matcher: ["/admin/:path*"] };
