import { describe, expect, it } from "vitest";
import { evaluarCalidadImagen, medirImagen, MENSAJE_CALIDAD } from "../src";

/** RGBA sintético w×h a partir de una función de gris. */
function imagen(w: number, h: number, f: (x: number, y: number) => number) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = f(x, y), i = (y * w + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255;
  }
  return d;
}

describe("medirImagen", () => {
  it("una imagen lisa tiene nitidez 0 y el brillo de su gris", () => {
    const m = medirImagen(imagen(64, 64, () => 128), 64, 64);
    expect(m.nitidez).toBeCloseTo(0);
    expect(m.brillo).toBeCloseTo(128, 0);
  });
  it("bordes marcados (tablero) son más nítidos que un degradado suave", () => {
    const tablero = medirImagen(imagen(64, 64, (x, y) => ((x >> 2) + (y >> 2)) % 2 ? 230 : 25), 64, 64);
    const suave = medirImagen(imagen(64, 64, (x) => 100 + x / 4), 64, 64);
    expect(tablero.nitidez).toBeGreaterThan(suave.nitidez * 100);
  });
  it("tolera imágenes diminutas", () => {
    expect(medirImagen(imagen(2, 2, () => 10), 2, 2).nitidez).toBe(0);
  });
});

describe("evaluarCalidadImagen", () => {
  const buena = { nitidez: 200, brillo: 130, ancho: 1600, alto: 1000 };
  it("acepta una foto buena", () => expect(evaluarCalidadImagen(buena)).toEqual({ ok: true, motivos: [] }));
  it.each([
    [{ nitidez: 10 }, "borrosa"],
    [{ brillo: 20 }, "oscura"],
    [{ brillo: 240 }, "sobreexpuesta"],
    [{ ancho: 640, alto: 480 }, "baja_resolucion"],
  ] as const)("detecta %j como %s", (cambio, motivo) => {
    const r = evaluarCalidadImagen({ ...buena, ...cambio });
    expect(r.ok).toBe(false);
    expect(r.motivos).toContain(motivo);
    expect(MENSAJE_CALIDAD[motivo]).toBeTruthy();
  });
  it("acumula varios motivos", () => {
    expect(evaluarCalidadImagen({ nitidez: 5, brillo: 10, ancho: 300, alto: 300 }).motivos).toEqual(["borrosa", "oscura", "baja_resolucion"]);
  });
  it("la orientación vertical cuenta por el lado mayor", () => {
    expect(evaluarCalidadImagen({ ...buena, ancho: 1000, alto: 1600 }).ok).toBe(true);
  });
});

import { calcularMarcoCredencial, PROPORCION_CREDENCIAL } from "../src";

describe("calcularMarcoCredencial", () => {
  const pantallas: [string, number, number][] = [
    ["iPhone vertical", 430, 932], ["iPhone horizontal", 932, 430], ["iPhone SE vertical", 320, 568], ["iPhone SE horizontal", 568, 320],
    ["Android vertical", 360, 800], ["tablet vertical", 820, 1180], ["tablet horizontal", 1180, 820],
  ];
  it.each(pantallas)("%s: el marco cabe, está centrado y es horizontal", (_n, w, h) => {
    const m = calcularMarcoCredencial(w, h);
    expect(m.ancho / m.alto).toBeCloseTo(PROPORCION_CREDENCIAL, 5); // forma de credencial
    expect(m.ancho).toBeGreaterThan(m.alto); // horizontal
    expect(m.izquierda).toBeGreaterThanOrEqual(0);
    expect(m.izquierda + m.ancho).toBeLessThanOrEqual(w);
    expect(m.izquierda * 2 + m.ancho).toBeCloseTo(w, 5); // centrado
    expect(m.arriba).toBeGreaterThanOrEqual(m.reservadoArriba - 0.5); // no tapa el título
    expect(m.arriba + m.alto).toBeLessThanOrEqual(h - m.reservadoAbajo + 0.5); // no tapa los botones
  });
  it("en vertical usa casi todo el ancho de la pantalla", () => {
    expect(calcularMarcoCredencial(430, 932).ancho).toBeCloseTo(430 * 0.92, 1);
  });
  it("en horizontal el marco es más alto en pantalla (credencial más grande para leerla mejor)", () => {
    expect(calcularMarcoCredencial(932, 430).alto).toBeGreaterThan(calcularMarcoCredencial(430, 932).alto * 0.8);
  });
  it("en pantallas bajas (celular pequeño girado) usa botones compactos y el marco sigue siendo útil", () => {
    const m = calcularMarcoCredencial(568, 320);
    expect(m.compacto).toBe(true);
    expect(m.alto).toBeGreaterThan(120); // suficiente para leer la credencial
    expect(calcularMarcoCredencial(430, 932).compacto).toBe(false);
  });
  it("no se rompe con pantallas diminutas", () => {
    const m = calcularMarcoCredencial(200, 200);
    expect(m.ancho).toBeGreaterThan(0);
    expect(Number.isFinite(m.arriba)).toBe(true);
  });
});
