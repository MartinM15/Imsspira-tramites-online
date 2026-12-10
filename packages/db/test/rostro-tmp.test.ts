import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { compararRostros, rostroDe } from "../../../apps/web/lib/rostro-onnx";

const D = process.env.DIR_ROSTRO!;
const fuente = { yunet: async () => readFileSync(`${D}/yunet.onnx`), sface: async () => readFileSync(`${D}/sface.onnx`) };
const lena = readFileSync(`${D}/lena.jpg`), messi = readFileSync(`${D}/messi.jpg`);

describe.skipIf(!process.env.DIR_ROSTRO)("pipeline facial real (YuNet + SFace)", () => {
  it("detecta un rostro y produce un vector de 128 dimensiones", async () => {
    const t = Date.now();
    const r = await rostroDe(lena, fuente);
    console.log(`detección+vector (con carga de modelos): ${Date.now() - t} ms | cara:`, r && { x: Math.round(r.cara.x), y: Math.round(r.cara.y), w: Math.round(r.cara.ancho), puntaje: r.cara.puntaje.toFixed(2) });
    expect(r).not.toBeNull();
    expect(r!.vector).toHaveLength(128);
    const t2 = Date.now(); await rostroDe(lena, fuente); console.log(`segunda pasada (modelos en memoria): ${Date.now() - t2} ms`);
  }, 120_000);

  it("la misma persona, degradada, da similitud alta; otra persona, baja", async () => {
    const degradada = await sharp(lena).resize(260).modulate({ brightness: 0.85 }).blur(1.2).jpeg({ quality: 40 }).toBuffer(); // foto chica, oscura y comprimida
    const misma = await compararRostros(lena, degradada, fuente);
    const otra = await compararRostros(lena, messi, fuente);
    console.log("lena vs lena degradada:", misma.ok && misma.similitud, "| lena vs otra persona:", otra.ok && otra.similitud);
    expect(misma.ok && misma.similitud).toBeGreaterThan(0.6);
    expect(otra.ok && otra.similitud).toBeLessThan(0.3);
  }, 120_000);

  it("encuentra un rostro pequeño dentro de una tarjeta tipo INE (1600×1000)", async () => {
    const foto = await sharp(lena).resize(240).toBuffer();
    const tarjeta = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: "#e8dfd0" } })
      .composite([{ input: foto, left: 60, top: 280 }]).jpeg({ quality: 80 }).toBuffer();
    const r = await compararRostros(lena, tarjeta, fuente);
    console.log("selfie vs foto dentro de tarjeta:", r.ok ? { sim: r.similitud, anchoCara: Math.round(r.ine.ancho) } : r);
    expect(r.ok && r.similitud).toBeGreaterThan(0.5);
  }, 120_000);

  it("sin rostro → resultado explícito (no un error)", async () => {
    const vacia = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#808080" } }).jpeg().toBuffer();
    expect(await compararRostros(vacia, lena, fuente)).toEqual({ ok: false, motivo: "sin_rostro_selfie" });
    expect(await compararRostros(lena, vacia, fuente)).toEqual({ ok: false, motivo: "sin_rostro_ine" });
  }, 120_000);
});
