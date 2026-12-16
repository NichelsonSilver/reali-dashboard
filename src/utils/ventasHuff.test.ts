import { describe, expect, it } from "vitest";
import { Farmacia, CadenaFarmaceutica, ModeloVentas, ZonaDemanda } from "../types";
import { Punto, calcularVectorSitio } from "./territorio";
import { atractivoDe, atractivoEn, cuotasHuff, repartir, simularApertura, ventasBase } from "./ventasHuff";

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

describe("eje comercial en el Huff", () => {
  // el eje vale 1 al norte del sitio y 0 al sur
  const conLugar: ModeloVentas = { ...M, gamma_eje: 2, valorEje: (p) => (p.lat > SITIO.lat + 1e-6 ? 1 : 0) };
  it("el mismo local atrae (1 + γ) veces más en un eje completo", () => {
    const cv = { cadena: "Cruz Verde" as const, formato: "farmacia" as const };
    expect(atractivoEn(cv, aKm(-0.5), conLugar)).toBe(8);
    expect(atractivoEn(cv, aKm(0.3), conLugar)).toBe(24);
    expect(atractivoEn(cv, aKm(0.3), M)).toBe(8); // un modelo sin γ no cambia
  });
  it("falta el eje: falla, no reparte como si no hubiera anclas", () => {
    expect(() => ventasBase(FARMACIAS, ZONAS, [], { ...M, gamma_eje: 2 })).toThrow(/anclas/);
  });
  it("un sitio en el eje vende más, y sigue cuadrando con lo que pierden las vecinas", () => {
    const abrir = (m: ModeloVentas) =>
      simularApertura(aKm(0.1), "Cruz Verde", FARMACIAS, ZONAS, [], m, ventasBase(FARMACIAS, ZONAS, [], m));
    const soloSitio: ModeloVentas = { ...conLugar, valorEje: (p) => (p.lat === aKm(0.1).lat ? 1 : 0) };
    const sin = abrir(M), con = abrir(soloSitio);
    expect(con.ventaEstimadaMes).toBeGreaterThan(sin.ventaEstimadaMes);
    expect(con.origen.propia).toBeGreaterThan(sin.origen.propia);
    expect(con.conservacion).toBeCloseTo(1);
  });
  it("una tienda propia en un eje retiene mejor su venta", () => {
    const pierde = (m: ModeloVentas) =>
      simularApertura(SITIO, "Cruz Verde", FARMACIAS, ZONAS, [], m, ventasBase(FARMACIAS, ZONAS, [], m)).propias[0].pctCanibalizado;
    expect(pierde(conLugar)).toBeLessThan(pierde(M));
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

describe("cuotasHuff anidado por marca", () => {
  it("con λ = 1 es el Huff simple", () => {
    const d = [100, 300, 500], a = [7, 12, 1];
    const simple = cuotasHuff(d, a, 2, 100);
    cuotasHuff(d, a, 2, 100, ["CV", "SB", "i:1"], 1).forEach((c, i) => expect(c).toBeCloseTo(simple[i], 12));
  });

  it("con λ < 1 un local nuevo le quita más a su propia marca", () => {
    const antes = cuotasHuff([150, 150], [7, 7], 2, 100, ["CV", "SB"], 0.7);
    const despues = cuotasHuff([150, 150, 150], [7, 7, 7], 2, 100, ["CV", "SB", "CV"], 0.7);
    const pierdeCV = 1 - despues[0] / antes[0];
    const pierdeSB = 1 - despues[1] / antes[1];
    expect(pierdeCV).toBeGreaterThan(pierdeSB);
    expect(pierdeSB).toBeGreaterThan(0);
    expect(despues.reduce((s, c) => s + c, 0)).toBeCloseTo(1, 12);
  });
});

describe("conLambda", () => {
  it("encuentra el atractivo aunque la clave venga de Python ('1.0')", async () => {
    const { conLambda } = await import("./ventasHuff");
    const m = { lambda_marca: 0.7, atractivo_cadena: { "Cruz Verde": 25 },
      atractivo_por_lambda: { "1.0": { "Cruz Verde": 7 }, "0.7": { "Cruz Verde": 25 } } } as never;
    expect(conLambda(m, 1).atractivo_cadena["Cruz Verde"]).toBe(7);
    expect(conLambda(m, 1).lambda_marca).toBe(1);
  });
});

describe("institucionales (tipo otra)", () => {
  const municipal = farmacia("muni", "Otra", aKm(0.1), "otra");
  it("no captan venta ni cambian la de las demás", () => {
    const sin = ventasBase(FARMACIAS, ZONAS, [], M);
    const con = ventasBase([...FARMACIAS, municipal], ZONAS, [], M);
    expect(con.has("muni")).toBe(false);
    expect([...con]).toEqual([...sin]);
  });
  it("no cuentan como competencia en el vector del sitio", () => {
    const v = calcularVectorSitio(SITIO, [...FARMACIAS, municipal], null, null);
    expect(v.cercanas.map((c) => c.farmacia.id)).not.toContain("muni");
    expect(v.cercanas.length).toBeGreaterThan(0);
  });
});
