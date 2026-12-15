import { iniciarConGoogle } from "../acciones";
import { FormularioLogin } from "./formulario";

export const metadata = { title: "Iniciar sesión" };

const MENSAJES: Record<string, string> = {
  "sin-acceso": "Tu cuenta no tiene acceso al panel. Consulta al administrador.",
  "google-sin-acceso": "Ese correo de Google no tiene acceso al panel. Pide al administrador que cree tu usuario con ese mismo correo.",
  "google-cancelado": "Cancelaste el inicio de sesión con Google.",
  google: "No se pudo iniciar sesión con Google. Inténtalo de nuevo o usa tu correo y contraseña.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <section className="mx-auto mt-10 max-w-sm">
      <h1 className="text-2xl font-bold">Iniciar sesión</h1>
      {error && MENSAJES[error] && <p role="alert" className="mt-3 text-sm text-red-700">{MENSAJES[error]}</p>}

      <form action={iniciarConGoogle} className="mt-6">
        <button className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border-2 border-gris/50 bg-white px-4 py-3 font-semibold text-azul hover:bg-gris/10">
          <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.5l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
            <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
            <path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
          </svg>
          Continuar con Google
        </button>
      </form>
      <p className="mt-2 text-center text-xs text-gris">Solo para cuentas dadas de alta por el administrador.</p>

      <div className="my-6 flex items-center gap-3 text-xs text-gris" aria-hidden="true">
        <span className="h-px flex-1 bg-gris/40" />o con tu correo y contraseña<span className="h-px flex-1 bg-gris/40" />
      </div>
      <FormularioLogin />
    </section>
  );
}
