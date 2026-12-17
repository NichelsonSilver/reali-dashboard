import { describe, expect, it } from "vitest";
import type { Manzanas } from "../hooks/useGeoCapas";
import type { Farmacia } from "../types";
import type { CapaNSE } from "./territorio";
import {
  FilaCuartil, ManzanaMedida, accesoPorNivel, barrios, centroYArea, esAccesoFijo, esRegistrada, leerCuartiles,
  medirManzanas, preparaCercana, resumenAcceso,
} from "./acceso";

const cuadrado = (lat: number, lon: number, l: number) => ({
  type: "Polygon" as const,
  coordinates: [[[lon, lat], [lon + l, lat], [lon + l, lat + l], [lon, lat + l], [lon, lat]]],
});
const farm = (x: Partial<Farmacia>) => ({ id: "a", lat: -33.4, lon: -70.6, modalidad: "Privada", estado: "activa", ...x }) as Farmacia;
const mz = (x: Partial<ManzanaMedida>): ManzanaMedida => ({
  id: "m", cut: 1, centro: { lat: 0, lon: 0 }, pob: 100, hog: 40, habHa: 100, distanciaM: 100, borde: false, uv: "u", nse: "C2", ...x,
});

describe("qué cuenta como farmacia", () => {
  it("una perfumería sin modalidad no está registrada; una municipal sí", () => {
    expect(esRegistrada(farm({ modalidad: "" }))).toBe(false);
    expect(esRegistrada(farm({ modalidad: "Municipal" }))).toBe(true);
    expect(esRegistrada(farm({ estado: "cerrada_temporal" }))).toBe(false);
  });
  it("móviles y puntos dudosos se cuentan, pero no miden distancia", () => {
    expect(esAccesoFijo(farm({ modalidad: "Móvil" }))).toBe(false);
    expect(esAccesoFijo(farm({ coord_dudosa: true }))).toBe(false);
    expect(esAccesoFijo(farm({}))).toBe(true);
  });
});

describe("geometría", () => {
  it("centro y área no dependen del sentido del anillo", () => {
    const g = cuadrado(-33.4, -70.6, 0.001);
    const rev = { ...g, coordinates: [[...g.coordinates[0]].reverse()] };
    for (const x of [g, rev]) {
      const { centro, ha } = centroYArea(x);
      expect(centro.lat).toBeCloseTo(-33.3995, 6);
      expect(centro.lon).toBeCloseTo(-70.5995, 6);
      expect(ha).toBeCloseTo(1.034, 2);
    }
  });
  it("la más cercana gana aunque otra comparta latitud", () => {
    const b = preparaCercana([{ lat: 0, lon: 1 }, { lat: 0.01, lon: 0 }, { lat: -0.5, lon: 0 }]);
    expect(b({ lat: 0, lon: 0 })!.punto).toEqual({ lat: 0.01, lon: 0 });
    expect(preparaCercana([])({ lat: 0, lon: 0 })).toBeNull();
  });
});

it("medirManzanas toma el NSE de la UV y salta manzanas vacías o de otra comuna", () => {
  const manz = { type: "FeatureCollection", features: [
    { type: "Feature", properties: { id: "1", cut: 7, pob: 50, hog: 20 }, geometry: cuadrado(-33.4, -70.6, 0.001) },
    { type: "Feature", properties: { id: "2", cut: 7, pob: 0, hog: 0 }, geometry: cuadrado(-33.4, -70.6, 0.001) },
    { type: "Feature", properties: { id: "3", cut: 8, pob: 50, hog: 20 }, geometry: cuadrado(-33.4, -70.6, 0.001) },
  ] } as unknown as Manzanas;
  const capa = { type: "FeatureCollection", features: [
    { type: "Feature", properties: { id: "uv", cut: 7, nse: "D" }, geometry: cuadrado(-33.41, -70.61, 0.05) },
  ] } as unknown as CapaNSE;
  const r = medirManzanas(manz, capa, [farm({})], new Set([7]));
  expect(r.map((m) => [m.id, m.uv, m.nse])).toEqual([["1", "uv", "D"]]);
  expect(r[0].distanciaM).toBeGreaterThan(60);
  expect(medirManzanas(manz, capa, [], new Set([7]))).toEqual([]);
});

it("lejos junto al límite de lo cargado queda como borde, y no suma a la lista", () => {
  const m = (id: string, lat: number) => ({ type: "Feature", properties: { id, cut: 7, pob: 50, hog: 20 }, geometry: cuadrado(lat, -70.6, 0.001) });
  const manz = { type: "FeatureCollection", features: [m("dentro", -33.45), m("limite", -33.498)] } as unknown as Manzanas;
  const capa = { type: "FeatureCollection", features: [
    { type: "Feature", properties: { id: "uv", cut: 7, nse: "D" }, geometry: cuadrado(-33.5, -70.65, 0.12) },
  ] } as unknown as CapaNSE;
  const r = medirManzanas(manz, capa, [farm({})], new Set([7]));
  expect(r.map((x) => x.borde)).toEqual([false, true]);
  expect(barrios(r)[0].lejos).toBe(50);
});

describe("agregados", () => {
  it("pesan por personas, no por manzana", () => {
    const a = resumenAcceso([mz({ pob: 10, distanciaM: 100 }), mz({ pob: 90, distanciaM: 800 })])!;
    expect(a).toEqual({ personas: 100, pctCerca: 10, medianaM: 800 });
    expect(resumenAcceso([])).toBeNull();
  });
  it("un nivel sin gente queda en null, no en 0%", () => {
    expect(accesoPorNivel([mz({ nse: "AB" })]).map((n) => n.acceso?.pctCerca ?? null)).toEqual([100, null, null]);
  });
  it("los barrios se ordenan por gente lejos", () => {
    const b = barrios([mz({ uv: "a", distanciaM: 900, pob: 10 }), mz({ uv: "b", distanciaM: 600, pob: 300 }), mz({ uv: null })]);
    expect(b.map((x) => [x.uv, x.lejos])).toEqual([["b", 300], ["a", 10]]);
  });
  it("cuartiles: tasa por habitante y no solo reparto", () => {
    const f = (poblacion: number, farmacias: number) => ({ poblacion, farmacias }) as FilaCuartil;
    const [a, b] = leerCuartiles([f(10_000, 2), f(30_000, 18)]);
    expect([a.pctPoblacion, a.pctFarmacias, a.por10mil]).toEqual([25, 10, 2]);
    expect(b.por10mil).toBeCloseTo(6);
  });
});
