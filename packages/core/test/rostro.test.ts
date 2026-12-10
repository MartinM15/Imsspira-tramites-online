import { describe, expect, it } from "vitest";
import {
  ACCIONES_RETO, alinearRostro, caraPrincipal, decodificarYuNet, generarReto, nivelCoincidencia, nms, PLANTILLA_112, reescalarCara,
  retoValido, similitudCoseno, transformacionSimilitud, UMBRAL_SFACE, type Cara,
} from "../src";

describe("reto de prueba de vida", () => {
  it("siempre trae 2 acciones distintas y un código de 4 dígitos", () => {
    for (let i = 0; i < 300; i++) {
      const r = generarReto();
      expect(r.acciones[0]).not.toBe(r.acciones[1]);
      expect(r.codigo).toMatch(/^\d{4}$/);
      expect(retoValido(r)).toBe(true);
    }
  });
  it("varía entre intentos (no se puede grabar de antemano)", () => {
    const vistos = new Set(Array.from({ length: 200 }, () => { const r = generarReto(); return `${r.acciones.join("+")}|${r.codigo}`; }));
    expect(vistos.size).toBeGreaterThan(100);
  });
  it("rechaza retos manipulados", () => {
    expect(retoValido({ acciones: ["izquierda", "izquierda"], codigo: "1234" })).toBe(false);
    expect(retoValido({ acciones: ["izquierda", "volar"], codigo: "1234" })).toBe(false);
    expect(retoValido({ acciones: ["izquierda", "derecha"], codigo: "12a4" })).toBe(false);
    expect(retoValido({ acciones: ["izquierda"], codigo: "1234" })).toBe(false);
    expect(retoValido(null)).toBe(false);
    expect(Object.keys(ACCIONES_RETO).length).toBeGreaterThanOrEqual(4);
  });
});

/** Salidas sintéticas de YuNet con una detección en una celda del stride 16. */
function salidas(celda: number, c = 0.9, o = 0.9) {
  const mk = (stride: number) => {
    const n = (640 / stride) ** 2;
    return { cls: new Float32Array(n), obj: new Float32Array(n), bbox: new Float32Array(n * 4), kps: new Float32Array(n * 10) };
  };
  const s: Record<string, { data: Float32Array }> = {};
  for (const st of [8, 16, 32]) { const m = mk(st); for (const k of ["cls", "obj", "bbox", "kps"] as const) s[`${k}_${st}`] = { data: m[k] }; }
  const cls = s.cls_16!.data, obj = s.obj_16!.data, bbox = s.bbox_16!.data, kps = s.kps_16!.data;
  cls[celda] = c; obj[celda] = o;
  bbox.set([0.5, 0.5, Math.log(4), Math.log(5)], celda * 4); // centro desplazado, w = 4·16 = 64, h = 5·16 = 80
  kps.set([-1, -1, 1, -1, 0, 0, -0.8, 1, 0.8, 1], celda * 10);
  return s;
}

describe("decodificarYuNet", () => {
  it("convierte la celda en caja y puntos (stride 16, celda col 10, fila 5)", () => {
    const celda = 5 * 40 + 10;
    const [c] = decodificarYuNet(salidas(celda));
    expect(c).toBeDefined();
    expect(c!.puntaje).toBeCloseTo(0.9);
    // centro = (col + 0.5)·16 = 168 ; (fila + 0.5)·16 = 88 ; caja 64×80
    expect(c!.x).toBeCloseTo(168 - 32); expect(c!.y).toBeCloseTo(88 - 40);
    expect(c!.ancho).toBeCloseTo(64); expect(c!.alto).toBeCloseTo(80);
    expect(c!.puntos[0]).toEqual([(10 - 1) * 16, (5 - 1) * 16]); // ojo derecho
    expect(c!.puntos[2]).toEqual([10 * 16, 5 * 16]); // nariz
  });
  it("ignora lo que está bajo el umbral y acota puntajes fuera de rango", () => {
    expect(decodificarYuNet(salidas(100, 0.2, 0.2))).toHaveLength(0);
    expect(decodificarYuNet(salidas(100, 5, 5))[0]!.puntaje).toBe(1);
  });
});

describe("nms y cara principal", () => {
  const cara = (x: number, y: number, w: number, p: number): Cara => ({ x, y, ancho: w, alto: w, puntaje: p, puntos: [] });
  it("quita detecciones repetidas del mismo rostro y conserva las distintas", () => {
    const r = nms([cara(0, 0, 100, 0.9), cara(5, 5, 100, 0.8), cara(400, 400, 100, 0.7)]);
    expect(r.map((c) => c.puntaje)).toEqual([0.9, 0.7]);
  });
  it("la cara principal es la más grande y segura", () => {
    expect(caraPrincipal([cara(0, 0, 40, 0.99), cara(100, 0, 120, 0.8)])!.ancho).toBe(120);
    expect(caraPrincipal([])).toBeNull();
  });
  it("reescala al tamaño de la imagen original", () => {
    const c = reescalarCara({ x: 64, y: 32, ancho: 128, alto: 64, puntaje: 1, puntos: [[64, 64]] }, 0.5);
    expect(c).toMatchObject({ x: 128, y: 64, ancho: 256, alto: 128, puntos: [[128, 128]] });
  });
});

describe("alineación", () => {
  it("recupera una similitud conocida (rotación, escala y traslación)", () => {
    const a = 1.5 * Math.cos(0.3), b = 1.5 * Math.sin(0.3), tx = 20, ty = -7;
    const src: [number, number][] = [[10, 5], [40, 8], [25, 30], [12, 50], [38, 52]];
    const dst = src.map(([x, y]) => [a * x - b * y + tx, b * x + a * y + ty] as [number, number]);
    const t = transformacionSimilitud(src, dst);
    expect(t.a).toBeCloseTo(a, 6); expect(t.b).toBeCloseTo(b, 6); expect(t.tx).toBeCloseTo(tx, 4); expect(t.ty).toBeCloseTo(ty, 4);
  });
  it("si los puntos ya coinciden con la plantilla, el recorte es la propia imagen", () => {
    const L = 112;
    const img = new Uint8Array(L * L * 3);
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) { const i = (y * L + x) * 3; img[i] = x; img[i + 1] = y; img[i + 2] = (x + y) % 256; }
    const t = alinearRostro(img, L, L, PLANTILLA_112);
    for (const [x, y] of [[10, 10], [56, 56], [100, 90], [3, 108]]) {
      expect(t[y! * L + x!]).toBeCloseTo(x!, 3); // canal R = x
      expect(t[L * L + y! * L + x!]).toBeCloseTo(y!, 3); // canal G = y
    }
  });
  it("tamaño del tensor CHW 3×112×112", () => {
    expect(alinearRostro(new Uint8Array(50 * 50 * 3), 50, 50, PLANTILLA_112)).toHaveLength(3 * 112 * 112);
  });
});

describe("comparación", () => {
  it("coseno: idénticos 1, opuestos −1, ortogonales 0, vacíos 0", () => {
    expect(similitudCoseno([1, 2, 3], [1, 2, 3])).toBeCloseTo(1);
    expect(similitudCoseno([1, 2, 3], [-1, -2, -3])).toBeCloseTo(-1);
    expect(similitudCoseno([1, 0], [0, 1])).toBeCloseTo(0);
    expect(similitudCoseno([0, 0], [1, 1])).toBe(0);
    expect(similitudCoseno([2, 4], [1, 2])).toBeCloseTo(1); // la magnitud no importa
  });
  it("niveles de coincidencia", () => {
    expect(nivelCoincidencia(0.7)).toBe("alta");
    expect(nivelCoincidencia(0.5)).toBe("alta");
    expect(nivelCoincidencia(UMBRAL_SFACE)).toBe("media");
    expect(nivelCoincidencia(0.2)).toBe("baja");
  });
});
