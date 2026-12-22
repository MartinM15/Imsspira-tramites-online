"use server";
import { redirect } from "next/navigation";
import { urlBase } from "@/lib/entorno";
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

export interface EstadoCodigo { error?: string; enviadoA?: string }

/**
 * "Olvidé mi contraseña": envía al correo un código de UN SOLO USO. Solo sustituye a la contraseña: después sigue el
 * autenticador (MFA). No crea cuentas (shouldCreateUser:false) y la respuesta es la misma exista o no el correo.
 * Requiere que la plantilla de correo "Magic Link" de Supabase incluya {{ .Token }}.
 */
export async function pedirCodigo(_: EstadoCodigo, datos: FormData): Promise<EstadoCodigo> {
  const correo = String(datos.get("correo") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 200) return { error: "Escribe un correo válido." };
  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: false } });
  // Solo el límite de envíos se informa; cualquier otro fallo (p. ej. correo no registrado) se responde igual que un éxito.
  if (error && /rate.?limit|seconds|segundos/i.test(`${error.code ?? ""} ${error.message}`)) {
    return { error: "Espera un minuto antes de pedir otro código." };
  }
  return { enviadoA: correo };
}

export async function verificarCodigo(_: EstadoCodigo, datos: FormData): Promise<EstadoCodigo> {
  const correo = String(datos.get("correo") ?? "").trim().toLowerCase();
  const codigo = String(datos.get("codigo") ?? "").replace(/\s/g, "");
  if (!/^\d{6,10}$/.test(codigo)) return { enviadoA: correo, error: "El código son solo números (6 dígitos)." };
  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.verifyOtp({ email: correo, token: codigo, type: "email" });
  if (error) return { enviadoA: correo, error: "Código incorrecto o vencido. Pide uno nuevo." };
  redirect("/admin"); // el panel exige además el autenticador (MFA) y que el usuario esté activo
}

/**
 * Inicio de sesión con Google (OAuth con PKCE a través de Supabase). NO abre el registro: solo entra quien ya tiene un
 * usuario creado por el administrador con ese mismo correo (con "Allow new users to sign up" desactivado en Supabase).
 * Después de volver de Google la sesión sigue siendo de nivel 1: el panel exige además el código del autenticador (MFA).
 */
export async function iniciarConGoogle(): Promise<void> {
  let base: string;
  try {
    base = urlBase();
  } catch {
    redirect("/admin/login?error=google"); // falta APP_URL: no se puede armar la dirección de retorno
  }
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${base}/auth/callback`, queryParams: { prompt: "select_account" } }, // siempre deja elegir la cuenta
  });
  if (error || !data.url) redirect("/admin/login?error=google");
  redirect(data.url);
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
