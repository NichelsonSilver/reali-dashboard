import { describe, expect, it } from "vitest";
import { CadenaFarmaceutica, DemandaRural, Farmacia, ModeloVentas, ZonaDemanda } from "../types";
import {
  ScoreCelda, claseDe, cortesQuintil, insightDemanda, insightPaso, poligonosHex, preparaAperturas, saldoPaso,
} from "./calorHex";
import { haversineM } from "./territorio";
import { simularApertura, ventasBase } from "./ventasHuff";

// Red hexagonal regular de centros separados `sep` metros, girada `giro` rad.
function red(sep: number, giro: number, n = 3) {
  const lat0 = -33.43, lon0 = -70.61;
  const mLon = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const out: { h3: string; lat: number; lon: number }[] = [];
  for (let q = -n; q <= n; q++) {
    for (let r = -n; r <= n; r++) {
      const x0 = sep * (q + r / 2), y0 = sep * (r * Math.sqrt(3) / 2);
      const x = x0 * Math.cos(giro) - y0 * Math.sin(giro);
      const y = x0 * Math.sin(giro) + y0 * Math.cos(giro);
      out.push({ h3: `${q}:${r}`, lat: lat0 + y / 111_320, lon: lon0 + x / mLon });
    }
  }
  return out;
}

describe("poligonosHex", () => {
  it.each([0, 0.3, 1.1])("reconstruye hexágonos que calzan con la red (giro %s)", (giro) => {
    const sep = 300;
    const centros = red(sep, giro);
    const pol = poligonosHex(centros);
    const c = centros.find((x) => x.h3 === "0:0")!;
    const anillo = pol.get("0:0")!;
    expect(anillo).toHaveLength(6);
    // cada vértice, a un lado del hexágono del centro (sep / √3)
    for (const [lat, lon] of anillo) {
      expect(haversineM(c, { lat, lon })).toBeCloseTo(sep / Math.sqrt(3), 0);
    }
    // y compartido con la celda vecina: los bordes calzan, sin huecos
    const vecina = pol.get("1:0")!;
    const compartidos = anillo.filter(([la, lo]) =>
      vecina.some(([lb, lob]) => haversineM({ lat: la, lon: lo }, { lat: lb, lon: lob }) < 1));
    expect(compartidos).toHaveLength(2);
  });

  it("una celda sola también se dibuja", () => {
    expect(poligonosHex([{ h3: "x", lat: -33.4, lon: -70.6 }]).get("x")).toHaveLength(6);
  });
});

describe("preparaAperturas", () => {
  // Muestra sintética: demanda en una red de ~1 km × 1 km y farmacias al
  // azar (semilla fija), con un hexágono aislado que cae al respaldo.
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  const M: ModeloVentas = {
    fecha_corte: "2026-10", uf: 41_000, factor_sii: 1.8, alfa: 0.3, beta: 2, piso_m: 100,
    radio_m: 1200, vecinas_respaldo: 3,
    atractivo_formato: { farmacia: 1, perfumeria: 0.3 },
    atractivo_cadena: { "Cruz Verde": 7, Salcobrand: 12 },
  };
  const zonas: ZonaDemanda[] = red(300, 0.2, 2).map((c) => ({
    ...c, cod_comuna: 13123, comuna: "Providencia", region: "Metropolitana", demanda_mes: 1e6 * (1 + azar()),
  }));
  zonas.push({ h3: "lejos", lat: -33.43 + 0.03, lon: -70.61, cod_comuna: 13120, comuna: "Ñuñoa", region: "Metropolitana", demanda_mes: 5e6 });
  const cadenas: CadenaFarmaceutica[] = ["Cruz Verde", "Salcobrand", "Independiente"];
  const farmacias: Farmacia[] = Array.from({ length: 14 }, (_, i) => ({
    id: `f${i}`, nombre: `f${i}`, cadena: cadenas[i % 3], tipo: i % 3 === 2 ? "independiente" : "cadena",
    formato: "farmacia", direccion: "", comuna: "Providencia", cod_comuna: 13123, region: "Metropolitana",
    lat: -33.43 + (azar() - 0.5) * 0.02, lon: -70.61 + (azar() - 0.5) * 0.02, estado: "activa",
  }));
  const rural: DemandaRural[] = [{ cod_comuna: 13123, demanda_rural_mes: 3e6 } as DemandaRural];
  const base = ventasBase(farmacias, zonas, rural, M);
  const abrir = preparaAperturas(farmacias, zonas, rural, M, "Cruz Verde");

  it.each([
    [-33.43, -70.61], [-33.425, -70.605], [-33.437, -70.618], [-33.415, -70.61], [-33.405, -70.61],
  ])("da lo mismo que simularApertura en (%s, %s)", (lat, lon) => {
    const lento = simularApertura({ lat, lon }, "Cruz Verde", farmacias, zonas, rural, M, base);
    const rapido = abrir({ lat, lon });
    expect(rapido.ventaEstimadaMes).toBeCloseTo(lento.ventaEstimadaMes, 0);
    expect(rapido.pctDesdePropias).toBeCloseTo(lento.pctDesdePropias, 4);
  });

  // el anidado por marca (λ < 1) también tiene que cuadrar con el cálculo lento
  const M7: ModeloVentas = { ...M, lambda_marca: 0.7 };
  const base7 = ventasBase(farmacias, zonas, rural, M7);
  const abrir7 = preparaAperturas(farmacias, zonas, rural, M7, "Cruz Verde");
  it.each([
    [-33.43, -70.61], [-33.425, -70.605], [-33.437, -70.618], [-33.415, -70.61], [-33.405, -70.61],
  ])("con λ = 0,7 da lo mismo que simularApertura en (%s, %s)", (lat, lon) => {
    const lento = simularApertura({ lat, lon }, "Cruz Verde", farmacias, zonas, rural, M7, base7);
    const rapido = abrir7({ lat, lon });
    expect(rapido.ventaEstimadaMes).toBeCloseTo(lento.ventaEstimadaMes, 0);
    expect(rapido.pctDesdePropias).toBeCloseTo(lento.pctDesdePropias, 4);
  });

  // desde una independiente: no tiene red, las otras independientes son competencia
  const abrirInd = preparaAperturas(farmacias, zonas, rural, M7, "Independiente");
  it.each([[-33.43, -70.61], [-33.405, -70.61]])("una independiente no canibaliza nada en (%s, %s)", (lat, lon) => {
    const lento = simularApertura({ lat, lon }, "Independiente", farmacias, zonas, rural, M7, base7);
    const rapido = abrirInd({ lat, lon });
    expect(lento.origen.propia).toBe(0);
    expect(lento.origen.independientes).toBeGreaterThan(0);
    expect(rapido.pctDesdePropias).toBe(0);
    expect(rapido.ventaEstimadaMes).toBeCloseTo(lento.ventaEstimadaMes, 0);
  });
});

describe("saldoPaso e insights", () => {
  const z = (h3: string, D: number, R?: number): ZonaDemanda => ({
    h3, lat: -33.43, lon: -70.61, cod_comuna: 13123, comuna: "Providencia", region: "Metropolitana",
    demanda_mes: D, demanda_residente_mes: R,
  });
  it("destino, dormitorio y sin dato", () => {
    expect(saldoPaso(z("a", 100, 40))).toBeCloseTo(0.6);   // 60% de lo que se gasta es de paso
    expect(saldoPaso(z("b", 70, 100))).toBeCloseTo(-0.3);  // sus vecinos gastan 30% afuera
    expect(saldoPaso(z("c", 100))).toBeNull();             // CSV sin la columna
    expect(saldoPaso(z("d", 100, 100))).toBeNull();        // sin flujo modelado
  });
  it("el cruce con el score sale de las celdas", () => {
    const zonas = [z("a", 300, 100), z("b", 70, 100), z("c", 50, 80)];
    const sc = (score: number, competencia: number) => ({
      score: {
        score, clasificacion: "Atractivo",
        componentes: [
          { nombre: "Demanda", valor: 1, peso: 0.4, detalle: "" },
          { nombre: "Competencia", valor: competencia, peso: 0.15, detalle: "" },
        ],
      },
      apertura: { ventaEstimadaMes: 1, pctDesdePropias: 0 },
    }) as ScoreCelda;
    const r = insightPaso(zonas, new Map([["a", sc(40, 0.2)], ["b", sc(60, 0.8)], ["c", sc(50, 0.6)]]))!;
    expect(r.destino).toBe(1);
    expect(r.dormitorio).toBe(2);
    expect(r.pctDemandaEnDestino).toBeCloseTo(300 / 420);
    expect(r.cruce!.scoreDestino).toBe(40);
    expect(r.cruce!.scoreDormitorio).toBe(55);
    expect(r.cruce!.veces).toBeCloseTo(300 / 60);
    // la demanda no separa (1 y 1); la competencia sí: (0,7 − 0,2) × 15
    expect(r.cruce!.brecha!.nombre).toBe("Competencia");
    expect(r.cruce!.brecha!.puntos).toBeCloseTo(7.5);
    expect(insightDemanda(zonas)!.pctTopQuintil).toBeCloseTo(300 / 420);
  });
});

describe("escalas", () => {
  it("cortes por quintil y clase", () => {
    const cortes = cortesQuintil([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(cortes).toEqual([3, 5, 7, 9]);
    expect(claseDe(1, cortes)).toBe(0);
    expect(claseDe(5, cortes)).toBe(2);
    expect(claseDe(99, cortes)).toBe(4);
    expect(cortesQuintil([])).toEqual([]);
  });
});
