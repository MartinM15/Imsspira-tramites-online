import type { Metadata, Viewport } from "next";
import { Source_Sans_3 } from "next/font/google";
import "./globals.css";

// Sustituto libre de Myriad Pro hasta confirmar la licencia (CLAUDE.md, regla 10).
const fuente = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Imsspira", template: "%s · Imsspira" },
  description: "Seguridad Social a tu Favor",
  robots: { index: false, follow: false }, // enlaces privados: nunca indexar
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0F1B4C" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX" className={fuente.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
