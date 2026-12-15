import Image from "next/image";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="bg-[#00134B] px-6 py-3"> {/* mismo azul que el fondo de la imagen del logo, para que no se note el recuadro */}
        <Image src="/brand/logo_panel.jpg" alt="Imsspira" width={1080} height={225} priority className="h-10 w-auto" />
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
