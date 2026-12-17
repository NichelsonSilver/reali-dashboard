// Cifras de la página Resumen: participación en locales y en venta estimada,
// lectura del score por celda y demografía priorizada. Funciones puras; los
// datos llegan cargados. Lo que no tiene dato queda en null, nunca en 0.

import { CadenaFarmaceutica, DemandaRural, DemografiaCenso, Farmacia, ZonaDemanda } from "../types";
import { ScoreCelda, claseDe } from "./calorHex";
import { CLASES_SCORE } from "./scoring";
import { GseZona, Punto, haversineM } from "./territorio";

export function mediana(v: number[]): number | null {
  if (v.length === 0) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ── Participación ────────────────────────────────────────────────────────────

export interface FilaParticipacion {
  cadena: CadenaFarmaceutica;
  locales: number;
  pctLocales: number;
  /** Venta estimada al mes de la marca en la zona; null si el modelo no le estima (institucionales). */
  venta: number | null;
  pctVenta: number | null;
}

/**
 * Participación de cada marca en la zona, sobre TODA la zona: ocultar una
 * marca en el filtro no puede subirle la participación a las demás. `ventas`
 * es la de cada local (ventasBase); null mientras el modelo no está listo.
 */
export function participacion(farmacias: Farmacia[], ventas: Map<string, number> | null): FilaParticipacion[] {
  const porCadena = new Map<CadenaFarmaceutica, { locales: number; venta: number; conVenta: number }>();
  let totalVenta = 0;
  for (const f of farmacias) {
    const r = porCadena.get(f.cadena) ?? { locales: 0, venta: 0, conVenta: 0 };
    r.locales++;
    const v = ventas?.get(f.id);
    if (v != null) { r.venta += v; r.conVenta++; totalVenta += v; }
    porCadena.set(f.cadena, r);
  }
  return [...porCadena.entries()]
    .map(([cadena, r]) => ({
      cadena,
      locales: r.locales,
      pctLocales: (r.locales / farmacias.length) * 100,
      venta: r.conVenta > 0 ? r.venta : null,
      pctVenta: r.conVenta > 0 && totalVenta > 0 ? (r.venta / totalVenta) * 100 : null,
    }))
    // sin venta (institucionales) al final: así la línea no se corta al medio
    .sort((a, b) => Number(a.cadena === "Otra") - Number(b.cadena === "Otra") || b.locales - a.locales
      || a.cadena.localeCompare(b.cadena, "es"));
}

/**
 * Peso de las cadenas en locales y en venta. Es el titular de la participación
 * y no una marca suelta: el SII no separa a las cadenas que comparten casa
 * matriz (Knop hereda el atractivo de Salcobrand), así que la marca "que más
 * vende por local" sería justo la peor estimada.
 */
export function pesoCadenas(farmacias: Farmacia[], ventas: Map<string, number> | null): { pctLocales: number; pctVenta: number } | null {
  if (!ventas) return null;
  let n = 0, venta = 0, total = 0;
  for (const f of farmacias) {
    const v = ventas.get(f.id) ?? 0;
    total += v;
    if (f.tipo === "cadena") { n++; venta += v; }
  }
  return n > 0 && total > 0 ? { pctLocales: (n / farmacias.length) * 100, pctVenta: (venta / total) * 100 } : null;
}

/** Gasto mensual en farmacia de la zona: sus hexágonos más lo rural disperso. Null sin celdas. */
export function gastoZona(zonas: ZonaDemanda[], rural: DemandaRural[], cuts: Set<number>, residente = false): number | null {
  const z = zonas.filter((x) => cuts.has(x.cod_comuna));
  if (z.length === 0) return null;
  if (residente && z.some((x) => x.demanda_residente_mes == null)) return null;
  return z.reduce((s, x) => s + (residente ? x.demanda_residente_mes! : x.demanda_mes), 0)
    + rural.filter((r) => cuts.has(Number(r.cod_comuna))).reduce((s, r) => s + r.demanda_rural_mes, 0);
}

// ── Score ────────────────────────────────────────────────────────────────────

export interface ZonaTop {
  h3: string;
  lat: number;
  lon: number;
  comuna: string;
  score: number;
  venta: number;
  pctPropias: number;
  /** Dirección de la farmacia más cercana al centro de la celda: el hexágono no tiene dirección propia. */
  referencia: string | null;
}

export interface LecturaScore {
  celdas: number;
  /** Celdas por banda de CLASES_SCORE, en el mismo orden. */
  porClase: number[];
  ventaMediana: number;
  canibalizacionMediana: number;
  top: ZonaTop[];
}

/** Separación mínima entre las zonas recomendadas: dos celdas vecinas son la misma esquina. */
export const SEPARACION_TOP_M = 800;

export function lecturaScore(
  zonas: ZonaDemanda[], scores: Map<string, ScoreCelda>, farmacias: Farmacia[], nTop = 3,
): LecturaScore | null {
  const con = zonas.flatMap((z) => {
    const s = scores.get(z.h3);
    return s ? [{ z, s }] : [];
  });
  if (con.length === 0) return null;
  const cortes = CLASES_SCORE.slice(1).map((c) => c.desde);
  const porClase = CLASES_SCORE.map(() => 0);
  for (const { s } of con) porClase[claseDe(s.score.score, cortes)]++;

  const orden = [...con].sort((a, b) =>
    b.s.score.score - a.s.score.score || b.s.apertura.ventaEstimadaMes - a.s.apertura.ventaEstimadaMes);
  const elegidas: typeof con = [];
  for (const c of orden) {
    if (elegidas.length >= nTop) break;
    if (elegidas.every((e) => haversineM(e.z, c.z) >= SEPARACION_TOP_M)) elegidas.push(c);
  }
  return {
    celdas: con.length,
    porClase,
    ventaMediana: mediana(con.map((c) => c.s.apertura.ventaEstimadaMes))!,
    canibalizacionMediana: mediana(con.map((c) => c.s.apertura.pctDesdePropias))!,
    top: elegidas.map(({ z, s }) => ({
      h3: z.h3, lat: z.lat, lon: z.lon, comuna: z.comuna,
      score: s.score.score, venta: s.apertura.ventaEstimadaMes, pctPropias: s.apertura.pctDesdePropias,
      referencia: direccionCercana(z, farmacias),
    })),
  };
}

const MAX_REFERENCIA_M = 400;

function direccionCercana(p: Punto, farmacias: Farmacia[]): string | null {
  let mejor: Farmacia | null = null, d = MAX_REFERENCIA_M;
  for (const f of farmacias) {
    const df = haversineM(p, f);
    if (df < d && f.direccion) { mejor = f; d = df; }
  }
  return mejor ? limpiarDireccion(mejor.direccion) : null;
}

/** El registro deja comas sueltas al final ("Calle Suecia 55,"). */
export const limpiarDireccion = (d: string) => d.replace(/[\s,]+$/, "");

// ── Demografía priorizada ────────────────────────────────────────────────────
// El peso de cada indicador es su correlación con las farmacias por habitante
// entre comunas (SCRAPER/TERRITORIO/pesos_demografia.py → pesos_demografia.json).

export type ClaveIndicador =
  | "nse_alto" | "escolaridad" | "gasto_hogar" | "medicos" | "mujeres" | "menores15" | "mayores60";

export interface PesosDemografia {
  fecha_corte: string;
  comunas: number;
  min_poblacion: number;
  indicadores: Record<ClaveIndicador, { peso: number; chile: number }>;
}

/** Bajo esto, con ~170 comunas, la correlación no se distingue del azar (95%). */
export const PESO_MINIMO = 0.15;

export interface Indicador {
  clave: ClaveIndicador;
  valor: number | null;
  chile: number;
  peso: number;
  conSenal: boolean;
}

const NSE_ALTO = new Set(["AB", "C1a", "C1b"]);

/** Indicadores de la zona, del que más pesa al que menos. */
export function indicadoresZona(
  censo: DemografiaCenso[],
  nse: GseZona,
  gastoResidente: number | null,
  nMedicos: number | null,
  pesos: PesosDemografia,
): Indicador[] {
  const suma = (k: "poblacion" | "hogares" | "mujeres" | "edad_0_14" | "edad_60_mas") => censo.reduce((a, d) => a + d[k], 0);
  const pob = suma("poblacion"), hog = suma("hogares");
  const porPob = (n: number | null, factor: number) => (n != null && pob > 0 ? (n / pob) * factor : null);
  const valores: Record<ClaveIndicador, number | null> = {
    nse_alto: nse.hogaresConDato > 0
      ? nse.data.filter((d) => NSE_ALTO.has(d.name)).reduce((s, d) => s + d.pct, 0) * 100 : null,
    escolaridad: porPob(censo.reduce((a, d) => a + d.escolaridad_promedio * d.poblacion, 0), 1),
    gasto_hogar: gastoResidente != null && hog > 0 ? gastoResidente / hog : null,
    medicos: porPob(nMedicos, 10_000),
    mujeres: porPob(suma("mujeres"), 100),
    menores15: porPob(suma("edad_0_14"), 100),
    mayores60: porPob(suma("edad_60_mas"), 100),
  };
  return (Object.keys(valores) as ClaveIndicador[])
    .map((clave) => {
      const { peso, chile } = pesos.indicadores[clave];
      return { clave, valor: valores[clave], chile, peso, conSenal: Math.abs(peso) >= PESO_MINIMO };
    })
    .sort((a, b) => Math.abs(b.peso) - Math.abs(a.peso));
}
