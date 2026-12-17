import { describe, expect, it } from "vitest";
import { CadenaFarmaceutica, DemografiaCenso, Farmacia, ZonaDemanda } from "../types";
import { ScoreCelda } from "./calorHex";
import {
  PesosDemografia, SEPARACION_TOP_M, gastoZona, indicadoresZona, lecturaScore, limpiarDireccion,
  mediana, participacion, pesoCadenas,
} from "./resumen";
import { haversineM } from "./territorio";

const local = (id: string, cadena: CadenaFarmaceutica, extra: Partial<Farmacia> = {}): Farmacia => ({
  id, nombre: id, cadena, tipo: cadena === "Otra" ? "otra" : cadena === "Independiente" ? "independiente" : "cadena",
  formato: "farmacia", direccion: "Calle Suecia 55,", comuna: "Providencia", cod_comuna: 13123,
  region: "Metropolitana", lat: -33.42, lon: -70.61, ...extra,
});
const celda = (h3: string, lat: number, demanda = 10, extra: Partial<ZonaDemanda> = {}): ZonaDemanda => ({
  h3, lat, lon: -70.61, cod_comuna: 13123, comuna: "Providencia", region: "Metropolitana",
  demanda_mes: demanda, demanda_residente_mes: demanda / 2, ...extra,
});
const puntaje = (score: number, venta: number, propias: number) => ({
  score: { score, clasificacion: "Atractivo", componentes: [] },
  apertura: { ventaEstimadaMes: venta, pctDesdePropias: propias },
}) as ScoreCelda;

describe("mediana", () => {
  it("promedia los dos del medio y no inventa un 0", () => {
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
    expect(mediana([])).toBeNull();
  });
});

describe("participacion", () => {
  const fs = [local("a", "Cruz Verde"), local("b", "Independiente"), local("c", "Independiente"), local("d", "Otra")];
  const ventas = new Map([["a", 60], ["b", 20], ["c", 20]]);

  it("suma 100% en locales y en venta", () => {
    const p = participacion(fs, ventas);
    expect(p.reduce((s, f) => s + f.pctLocales, 0)).toBeCloseTo(100);
    expect(p.reduce((s, f) => s + (f.pctVenta ?? 0), 0)).toBeCloseTo(100);
    expect(p.find((f) => f.cadena === "Cruz Verde")).toMatchObject({ pctLocales: 25, pctVenta: 60 });
  });
  it("los institucionales quedan al final y sin venta, no con 0%", () => {
    const p = participacion(fs, ventas);
    expect(p[p.length - 1]).toMatchObject({ cadena: "Otra", venta: null, pctVenta: null });
  });
  it("sin modelo, toda la venta es null", () => {
    expect(participacion(fs, null).every((f) => f.pctVenta === null)).toBe(true);
  });
  it("el peso de las cadenas cuenta los locales de todos, también los institucionales", () => {
    expect(pesoCadenas(fs, ventas)).toEqual({ pctLocales: 25, pctVenta: 60 });
    expect(pesoCadenas(fs, null)).toBeNull();
  });
});

describe("gastoZona", () => {
  const zonas = [celda("1", -33.42), celda("2", -33.43, 30, { cod_comuna: 13120 })];
  const rural = [{ cod_comuna: 13120, comuna: "Ñuñoa", region: "Metropolitana", demanda_rural_mes: 5 }];
  it("suma hexágonos y rural de las comunas activas", () => {
    expect(gastoZona(zonas, rural, new Set([13120]))).toBe(35);
    expect(gastoZona(zonas, rural, new Set([13120]), true)).toBe(20);
  });
  it("sin celdas no hay dato", () => {
    expect(gastoZona(zonas, rural, new Set([99]))).toBeNull();
  });
});

describe("lecturaScore", () => {
  // 1 y 2 a ~110 m: la misma esquina; 3 a ~1,1 km
  const zonas = [celda("1", -33.420), celda("2", -33.421), celda("3", -33.430)];
  const scores = new Map([["1", puntaje(80, 100, 0.2)], ["2", puntaje(79, 90, 0.3)], ["3", puntaje(40, 50, 0.5)]]);

  it("no repite la misma esquina entre las mejores zonas", () => {
    const l = lecturaScore(zonas, scores, [local("a", "Cruz Verde")], 2)!;
    expect(l.top.map((t) => t.h3)).toEqual(["1", "3"]);
    expect(haversineM(l.top[0], l.top[1])).toBeGreaterThanOrEqual(SEPARACION_TOP_M);
    expect(l.porClase).toEqual([0, 1, 0, 2]);
    expect(l.canibalizacionMediana).toBe(0.3);
  });
  it("la referencia es la farmacia cercana, o nada", () => {
    const l = lecturaScore(zonas, scores, [local("a", "Cruz Verde")], 2)!;
    expect(l.top[0].referencia).toBe("Calle Suecia 55");
    expect(l.top[1].referencia).toBeNull();
  });
  it("sin scores no hay lectura", () => {
    expect(lecturaScore(zonas, new Map(), [])).toBeNull();
  });
});

describe("indicadoresZona", () => {
  const i = (peso: number, chile: number) => ({ peso, chile });
  const pesos: PesosDemografia = {
    fecha_corte: "2026-11", comunas: 171, min_poblacion: 20000,
    indicadores: {
      nse_alto: i(0.58, 19), escolaridad: i(0.54, 10), gasto_hogar: i(0.5, 60000), medicos: i(0.4, 1),
      mujeres: i(0.32, 51), menores15: i(-0.6, 18), mayores60: i(-0.13, 20),
    },
  };
  const censo = [{
    cod_comuna: "1", nombre_comuna: "X", region: "R", poblacion: 1000, hombres: 400, mujeres: 600, edad_0_14: 100,
    edad_15_29: 200, edad_30_44: 300, edad_45_59: 200, edad_60_mas: 200, escolaridad_promedio: 12, hogares: 400,
  }] as DemografiaCenso[];
  const nse = {
    hogares: 400, hogaresConDato: 400, comunasSinDato: 0,
    data: [{ name: "AB" as const, value: 40, pct: 0.1 }, { name: "C1a" as const, value: 80, pct: 0.2 }, { name: "D" as const, value: 280, pct: 0.7 }],
  };

  it("ordena por el tamaño del peso, con signo o sin él", () => {
    const r = indicadoresZona(censo, nse, 4_000_000, 2, pesos);
    expect(r[0].clave).toBe("menores15");
    expect(r[r.length - 1]).toMatchObject({ clave: "mayores60", conSenal: false });
  });
  it("calcula cada valor en la unidad del JSON", () => {
    const v = Object.fromEntries(indicadoresZona(censo, nse, 4_000_000, 2, pesos).map((x) => [x.clave, x.valor]));
    expect(v.nse_alto).toBeCloseTo(30);
    expect(v).toMatchObject({ gasto_hogar: 10_000, medicos: 20, mujeres: 60, menores15: 10, mayores60: 20, escolaridad: 12 });
  });
  it("lo que no está cargado queda null", () => {
    const r = indicadoresZona(censo, { ...nse, hogaresConDato: 0 }, null, null, pesos);
    for (const k of ["nse_alto", "gasto_hogar", "medicos"]) expect(r.find((x) => x.clave === k)!.valor).toBeNull();
  });
});

describe("limpiarDireccion", () => {
  it("saca la coma suelta del registro", () => {
    expect(limpiarDireccion("Calle Suecia 55, ")).toBe("Calle Suecia 55");
  });
});
