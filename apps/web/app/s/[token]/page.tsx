export const metadata = { title: "Firma de documentos" };

// El token se valida en el servidor (hash SHA-256, un solo uso, 72 h). Aquí aún no hay flujo.
export default async function Firmante({ params }: { params: Promise<{ token: string }> }) {
  await params;
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-bold">Firma de documentos</h1>
      <p className="mt-2 text-gris">Pendiente: verificación de identidad, confirmación de datos y firma.</p>
    </main>
  );
}
