import { describe, expect, it } from "vitest";
import { Farmacia } from "../types";
import { compararPrediccionVsReal } from "./canibalizacion";

const farmacia = (id: string): Farmacia => ({
  id, nombre: id, cadena: "Cruz Verde", tipo: "cadena", formato: "farmacia",
  direccion: "", comuna: "Providencia", region: "Metropolitana", lat: -33.43, lon: -70.61,
});
const [p, q, lejos] = ["p", "q", "lejos"].map(farmacia);
const apertura = { propias: [{ farmacia: p, distanciaM: 300, ventaAntes: 100, ventaDespues: 85, pctCanibalizado: 0.15 }] };

describe("compararPrediccionVsReal", () => {
  it("cruza por id y reporta el error en puntos porcentuales", () => {
    const [c] = compararPrediccionVsReal(apertura, [
      { idFarmacia: "p", ventaAntesCLP: 100, ventaDespuesCLP: 80 },
    ], [p]);
    expect(c.pctReal).toBeCloseTo(0.2);
    expect(c.errorPuntos).toBeCloseTo(-5);
  });
  it("una caída real que el modelo no vio cuenta como error, no se omite", () => {
    const r = compararPrediccionVsReal(apertura, [
      { idFarmacia: "lejos", ventaAntesCLP: 100, ventaDespuesCLP: 90 },
    ], [p, lejos]);
    expect(r).toHaveLength(1);
    expect(r[0].errorPuntos).toBeCloseTo(-10);
  });
  it("sin venta previa, o de una tienda ajena a la red, no hay comparación", () => {
    expect(compararPrediccionVsReal(apertura, [
      { idFarmacia: "q", ventaAntesCLP: 0, ventaDespuesCLP: 50 },
      { idFarmacia: "ajena", ventaAntesCLP: 100, ventaDespuesCLP: 50 },
    ], [p, q])).toEqual([]);
  });
});
