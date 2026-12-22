import type { Metadata } from "next";
import { configLegal } from "@/lib/legal";
import { DocumentoPublico } from "../documento-publico";

export const metadata: Metadata = { title: "Términos y Condiciones", robots: { index: true, follow: true } };

export default function TerminosYCondiciones() {
  return <DocumentoPublico doc={configLegal.terminos_condiciones.documento} />;
}
