import { redirect } from "next/navigation";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { FormularioMfa } from "./formulario";

export const metadata = { title: "Verificación en dos pasos" };

export default async function Mfa() {
  const supabase = await supabaseServidor();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect("/admin/login");

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect("/admin");

  const { data: factores } = await supabase.auth.mfa.listFactors();
  const verificado = factores?.totp[0]; // listFactors().totp solo incluye los verificados

  return (
    <section className="mx-auto mt-10 max-w-sm">
      <h1 className="text-2xl font-bold">Verificación en dos pasos</h1>
      <p className="mt-2 text-sm text-gris">
        {verificado
          ? "Escribe el código de 6 dígitos de tu aplicación de autenticación."
          : "Es obligatoria para entrar al panel. Configura una aplicación de autenticación (Google Authenticator, Microsoft Authenticator, 1Password…)."}
      </p>
      <FormularioMfa factorId={verificado?.id} />
    </section>
  );
}
