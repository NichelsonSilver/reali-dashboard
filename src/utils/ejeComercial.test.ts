import { describe, expect, it } from "vitest";
import { anclasDeFilas, preparaEje } from "./ejeComercial";

const fila = (o: Record<string, string> = {}) => ({
  lat: "-33.43", lon: "-70.61", coord_dudosa: "0", estado: "activa", ...o,
});

describe("anclasDeFilas", () => {
  it("solo activas y con punto confiable", () => {
    const filas = [fila(), fila({ coord_dudosa: "1" }), fila({ estado: "cerrada_temporal" }), fila({ lat: "" })];
    expect(anclasDeFilas("bancos", filas)).toEqual([{ tipo: "bancos", lat: -33.43, lon: -70.61 }]);
  });
  it("de salud, solo centros médicos, clínicas y hospitales", () => {
    const filas = ["centro_medico", "clinica", "hospital", "aps", "posta", "urgencia"].map((formato) => fila({ formato }));
    expect(anclasDeFilas("salud", filas)).toHaveLength(3);
  });
});

describe("preparaEje", () => {
  const p = { lat: -33.43, lon: -70.61 };
  const aMetros = (m: number) => ({ lat: p.lat + m / 111_195, lon: p.lon });
  it("cuenta tipos, no locales, y solo a 300 m", () => {
    const eje = preparaEje([
      { tipo: "bancos", ...aMetros(50) },
      { tipo: "bancos", ...aMetros(120) },
      { tipo: "supermercados", ...aMetros(290) },
      { tipo: "gimnasios", ...aMetros(310) },
    ]);
    expect(eje(p)).toEqual(["supermercados", "bancos"]);
  });
  it("sin anclas cargadas no inventa ninguna", () => {
    expect(preparaEje([])(p)).toEqual([]);
  });
});
