import { describe, expect, it } from "vitest";
import { Farmacia, CadenaFarmaceutica, ModeloVentas, ZonaDemanda } from "../types";
import { Punto } from "./territorio";
import { atractivoDe, cuotasHuff, repartir, simularApertura, ventasBase } from "./ventasHuff";

const M: ModeloVentas = {
  fecha_corte: "2026-10", uf: 41_000, factor_sii: 1.8, alfa: 0.3, beta: 2, piso_m: 100,
  radio_m: 3700, vecinas_respaldo: 3,
  atractivo_formato: { farmacia: 1, perfumeria: 0.3 },
  atractivo_cadena: { "Cruz Verde": 8, Salcobrand: 14 },
};

const SITIO: Punto = { lat: -33.43, lon: -70.61 };
const aKm = (km: number, dlon = 0): Punto => ({ lat: SITIO.lat + 0.009 * km, lon: SITIO.lon + dlon });

const farmacia = (id: string, cadena: CadenaFarmaceutica, p: Punto, tipo: Farmacia["tipo"] = "cadena"): Farmacia => ({
  id, nombre: id, cadena, tipo, formato: "farmacia", direccion: "", comuna: "Providencia",
  cod_comuna: 13123, region: "Metropolitana", lat: p.lat, lon: p.lon, estado: "activa",
});

const zona = (p: Punto, demanda: number, i: number): ZonaDemanda => ({
  h3: `h${i}`, lat: p.lat, lon: p.lon, cod_comuna: 13123, comuna: "Providencia",
  region: "Metropolitana", demanda_mes: demanda,
});

const ZONAS = [zona(SITIO, 1_000, 0), zona(aKm(0.5), 2_000, 1), zona(aKm(-0.7), 1_500, 2), zona(aKm(1.2), 800, 3)];
const FARMACIAS = [
  farmacia("cv1", "Cruz Verde", aKm(0.3)),
  farmacia("sb1", "Salcobrand", aKm(-0.5)),
  farmacia("ind1", "Independiente", aKm(1), "independiente"),
];

describe("cuotasHuff", () => {
  it("reparte todo y premia la cercanía (β = 2)", () => {
    const c = cuotasHuff([200, 400], [1, 1], 2, 100);
    expect(c[0] + c[1]).toBeCloseTo(1);
    expect(c[0] / c[1]).toBeCloseTo(4);
  });
  it("tiene piso de distancia", () => {
    expect(cuotasHuff([10, 100], [1, 1], 2, 100)).toEqual([0.5, 0.5]);
  });
});

describe("atractivoDe", () => {
  it("una cadena sin atractivo propio compite como independiente", () => {
    expect(atractivoDe({ cadena: "Cruz Verde", formato: "farmacia" }, M)).toBe(8);
    expect(atractivoDe({ cadena: "Independiente", formato: "farmacia" }, M)).toBe(1);
    expect(atractivoDe({ cadena: "Maicao", formato: "perfumeria" }, M)).toBeCloseTo(0.3);
  });
});

describe("repartir", () => {
  it("conserva la demanda total", () => {
    const tiendas = FARMACIAS.map((f) => ({ ...f, atractivo: atractivoDe(f, M) }));
    const c = repartir(ZONAS, tiendas, M);
    expect(c.reduce((s, x) => s + x, 0)).toBeCloseTo(5_300);
  });
});

describe("simularApertura", () => {
  const base = ventasBase(FARMACIAS, ZONAS, [], M);
  const r = simularApertura(SITIO, "Cruz Verde", FARMACIAS, ZONAS, [], M, base);

  it("lo que gana el sitio es lo que pierden las vecinas", () => {
    expect(r.ventaEstimadaMes).toBeGreaterThan(0);
    expect(r.conservacion).toBeCloseTo(1, 6);
  });

  it("separa lo que sale de la red propia", () => {
    expect(r.propias.map((p) => p.farmacia.id)).toEqual(["cv1"]);
    expect(r.pctDesdePropias).toBeCloseTo(r.origen.propia / r.ventaEstimadaMes);
    expect(r.origen.independientes).toBeGreaterThan(0);
  });

  it("la venta de las vecinas después es su base menos lo que pierden", () => {
    const cv = r.propias[0];
    expect(cv.ventaAntes).toBeCloseTo(base.get("cv1")!);
    expect(cv.ventaDespues).toBeLessThan(cv.ventaAntes);
  });

  it("sin farmacias propias cerca, no hay canibalización", () => {
    const sin = simularApertura(SITIO, "Ahumada", FARMACIAS, ZONAS, [], M, base);
    expect(sin.propias).toEqual([]);
    expect(sin.pctDesdePropias).toBe(0);
  });
});
