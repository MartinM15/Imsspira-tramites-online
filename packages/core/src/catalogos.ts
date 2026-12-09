/** AFOREs vigentes en México. Catálogo del asesor (especificación §5). */
export const AFORES = [
  "Azteca", "Citibanamex", "Coppel", "Inbursa", "Invercap",
  "PensionISSSTE", "Principal", "Profuturo", "SURA", "XXI Banorte",
] as const;
export type Afore = (typeof AFORES)[number];

/** CLABE interbancaria: 18 dígitos, el último es de control (pesos 3-7-1 módulo 10). */
export function clabeValida(entrada: string): boolean {
  const clabe = entrada.replace(/\s|-/g, "");
  if (!/^\d{18}$/.test(clabe)) return false;
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += (Number(clabe[i]) * pesos[i % 3]!) % 10;
  return (10 - (suma % 10)) % 10 === Number(clabe[17]);
}

/** Entidades federativas de México (para el domicilio). */
export const ENTIDADES_MX = [
  "Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua", "Ciudad de México",
  "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero", "Hidalgo", "Jalisco", "Michoacán",
  "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro", "Quintana Roo", "San Luis Potosí", "Sinaloa",
  "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas",
] as const;
