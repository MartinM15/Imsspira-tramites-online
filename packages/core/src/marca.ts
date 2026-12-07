// Tokens de marca (manual de marca). Único lugar donde se definen los colores.
export const marca = {
  azul: "#0F1B4C",
  verde: "#518F22",
  gris: "#858585",
  blanco: "#FFFFFF",
  negro: "#000000",
  eslogan: "Seguridad Social a tu Favor",
  fuenteTexto: "Source Sans 3", // sustituto libre de Myriad Pro hasta confirmar licencia
} as const;

function luminancia(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

export function contraste(a: string, b: string): number {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}
