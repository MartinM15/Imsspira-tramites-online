import { notFound } from "next/navigation";

// La raíz no expone nada: el panel vive en /admin y el firmante entra por su enlace /s/[token].
export default function Raiz() {
  notFound();
}
