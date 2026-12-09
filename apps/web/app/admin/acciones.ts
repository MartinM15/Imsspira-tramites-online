"use server";
import { redirect } from "next/navigation";
import { supabaseServidor } from "@/lib/supabase/servidor";

export interface Estado {
  error?: string;
  qr?: string;
  secreto?: string;
  factorId?: string;
}

// Mensaje único para cualquier fallo de credenciales: no revela si el correo existe.
const CREDENCIALES = "Correo o contraseña incorrectos.";

export async function iniciarSesion(_: Estado, datos: FormData): Promise<Estado> {
  const correo = String(datos.get("correo") ?? "").trim().toLowerCase();
  const contrasena = String(datos.get("contrasena") ?? "");
  if (!correo || !contrasena) return { error: CREDENCIALES };

  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: contrasena });
  if (error) return { error: CREDENCIALES };
  redirect("/admin");
}

export async function cerrarSesion() {
  const supabase = await supabaseServidor();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

/** Inicia el alta de TOTP: borra intentos sin verificar y devuelve QR y secreto. */
export async function iniciarAltaMfa(): Promise<Estado> {
  const supabase = await supabaseServidor();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect("/admin/login");

  const { data: lista } = await supabase.auth.mfa.listFactors();
  if (lista?.totp.length) return { error: "Ya tienes un autenticador configurado." }; // solo verificados
  for (const f of lista?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Imsspira" });
  if (error || !data) return { error: "No se pudo generar el código. Intenta de nuevo." };
  return { qr: data.totp.qr_code, secreto: data.totp.secret, factorId: data.id };
}

/** Verifica el código de 6 dígitos (alta o inicio de sesión) y sube la sesión a aal2. */
export async function verificarMfa(prev: Estado, datos: FormData): Promise<Estado> {
  const codigo = String(datos.get("codigo") ?? "").replace(/\s/g, "");
  const factorId = String(datos.get("factorId") ?? "");
  if (!/^\d{6}$/.test(codigo) || !factorId) return { ...prev, error: "Escribe el código de 6 dígitos." };

  const supabase = await supabaseServidor();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect("/admin/login");

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo });
  if (error) return { ...prev, error: "Código incorrecto o vencido." };
  redirect("/admin");
}
