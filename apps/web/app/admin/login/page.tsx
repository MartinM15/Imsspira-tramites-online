import { FormularioLogin } from "./formulario";

export const metadata = { title: "Iniciar sesión" };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <section className="mx-auto mt-10 max-w-sm">
      <h1 className="text-2xl font-bold">Iniciar sesión</h1>
      {error === "sin-acceso" && (
        <p role="alert" className="mt-3 text-sm text-red-700">Tu cuenta no tiene acceso al panel. Consulta al administrador.</p>
      )}
      <FormularioLogin />
    </section>
  );
}
