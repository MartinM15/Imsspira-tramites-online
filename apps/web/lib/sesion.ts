import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { usuarioPanel } from "@imsspira/db";
import { bd } from "./bd";
import { supabaseServidor } from "./supabase/servidor";

export type Rol = "admin" | "asesor";
export interface SesionPanel {
  id: string;
  correo: string;
  nombre: string;
  rol: Rol;
}

// `cache` de React: dentro de una misma petición el layout y la página comparten la verificación.
const cargarSesion = cache(async (): Promise<SesionPanel> => {
  const supabase = await supabaseServidor();

  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect("/admin/login");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/admin/mfa");

  const [fila] = await bd().select().from(usuarioPanel).where(eq(usuarioPanel.id, u.user.id)).limit(1);
  if (!fila || !fila.activo) {
    await supabase.auth.signOut();
    redirect("/admin/login?error=sin-acceso");
  }
  return { id: fila.id, correo: u.user.email ?? "", nombre: fila.nombre, rol: fila.rol };
});

/**
 * Autorización del panel. Verifica en el servidor (no confía en cookies ni en el proxy):
 *  1. sesión válida (getUser consulta a Supabase Auth),
 *  2. MFA completado en esta sesión (nivel aal2),
 *  3. usuario registrado y activo en usuario_panel, y rol requerido.
 * Si algo falla, redirige; nunca devuelve una sesión parcial.
 * Toda acción de servidor debe llamarla: las acciones son endpoints públicos aunque no tengan enlace.
 */
export async function requerirSesion(opciones: { rol?: Rol } = {}): Promise<SesionPanel> {
  const sesion = await cargarSesion();
  if (opciones.rol && sesion.rol !== opciones.rol) redirect("/admin");
  return sesion;
}
