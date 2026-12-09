import Image from "next/image";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-azul px-6 py-3">
        <Image src="/brand/logo_blanco.png" alt="Imsspira" width={140} height={40} priority className="h-8 w-auto" />
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
