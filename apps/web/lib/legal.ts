import "server-only";
import { cargarConfigLegal } from "@imsspira/core";
import json from "../../../config/legal.json";

/** Única fuente de parámetros legales (regla 4). Falla al arrancar si el JSON es inválido. */
export const configLegal = cargarConfigLegal(json);
