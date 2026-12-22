import type { Metadata } from "next";
import { configLegal } from "@/lib/legal";
import { DocumentoPublico } from "../documento-publico";

export const metadata: Metadata = { title: "Aviso de Privacidad", robots: { index: true, follow: true } };

export default function AvisoDePrivacidad() {
  return <DocumentoPublico doc={configLegal.aviso_privacidad.documento} />;
}
