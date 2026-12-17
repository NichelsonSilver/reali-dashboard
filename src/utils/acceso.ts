// Acceso a farmacia manzana por manzana: a qué distancia queda la más cercana,
// cuánta gente vive ahí y qué NSE tiene su barrio. Es la pregunta del INDH
// (¿dónde están las farmacias y para quién?) con la unidad más chica que
// tenemos. Funciones puras; lo que no tiene dato queda en null, nunca en 0.

import type { MultiPolygon, Polygon, Position } from "geojson";
import type { Manzanas } from "../hooks/useGeoCapas";
import { Farmacia } from "../types";
import { CapaNSE, GrupoNSE, Punto, haversineM, puntoEnFeature } from "./territorio";

/** Unos 6-7 minutos a pie. El mismo corte de acceso_vulnerabilidad.py. */
export const CERCA_M = 500;

export type NivelNSE = "alto" | "medio" | "bajo";
export const NIVEL_NSE: Record<GrupoNSE, NivelNSE> = {
  AB: "alto", C1a: "alto", C1b: "alto", C2: "medio", C3: "medio", D: "bajo", E: "bajo",
};

/**
 * Lo que MINSAL registra como farmacia, municipales incluidas. Una perfumería
 * que viene del sitio de su marca no trae modalidad: no está autorizada.
 */
export const esRegistrada = (f: Pick<Farmacia, "modalidad" | "estado">) =>
  !!f.modalidad && (f.estado ?? "activa") === "activa";

/** Las que sirven para medir distancia: con punto confiable y fijo. */
export const esAccesoFijo = (f: Farmacia) =>
  esRegistrada(f) && f.modalidad !== "Móvil" && !f.coord_dudosa
  && Number.isFinite(f.lat) && Number.isFinite(f.lon);

type Geo = Polygon | MultiPolygon;

/** Centroide y hectáreas del polígono (aproximación plana: son manzanas). */
export function centroYArea(g: Geo): { centro: Punto; ha: number } {
  const polis: Position[][][] = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const [lon0, lat0] = polis[0][0][0];
  const mLat = 111_320, mLon = mLat * Math.cos((lat0 * Math.PI) / 180);
  let a = 0, cx = 0, cy = 0;
  for (const [anillo] of polis) {
    let ap = 0, px = 0, py = 0;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const x1 = (anillo[j][0] - lon0) * mLon, y1 = (anillo[j][1] - lat0) * mLat;
      const x2 = (anillo[i][0] - lon0) * mLon, y2 = (anillo[i][1] - lat0) * mLat;
      const c = x1 * y2 - x2 * y1;
      ap += c; px += (x1 + x2) * c; py += (y1 + y2) * c;
    }
    const s = Math.sign(ap) || 1; // el sentido del anillo no cambia el resultado
    a += (ap * s) / 2; cx += (px * s) / 6; cy += (py * s) / 6;
  }
  if (a === 0) return { centro: { lat: lat0, lon: lon0 }, ha: 0 };
  return { centro: { lat: lat0 + cy / a / mLat, lon: lon0 + cx / a / mLon }, ha: a / 10_000 };
}

/** Buscador de la farmacia más cercana: ordenadas por latitud, corta cuando ya no puede mejorar. */
export function preparaCercana<T extends Punto>(puntos: T[]): (p: Punto) => { punto: T; distanciaM: number } | null {
  const orden = [...puntos].sort((a, b) => a.lat - b.lat);
  return (p) => {
    let lo = 0, hi = orden.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (orden[m].lat < p.lat) lo = m + 1; else hi = m; }
    let mejor: T | null = null, d = Infinity;
    const prueba = (x: T) => { const dx = haversineM(p, x); if (dx < d) { d = dx; mejor = x; } };
    // 111.000 < metros reales por grado: nunca corta antes de tiempo
    for (let i = lo; i < orden.length && (orden[i].lat - p.lat) * 111_000 < d; i++) prueba(orden[i]);
    for (let i = lo - 1; i >= 0 && (p.lat - orden[i].lat) * 111_000 < d; i--) prueba(orden[i]);
    return mejor ? { punto: mejor, distanciaM: d } : null;
  };
}

const CELDA = 0.02; // grados (~2 km): una UV urbana cae en una o pocas celdas

/** Unidad vecinal que contiene un punto, con las UV repartidas en una grilla. */
export function indiceUV(capa: CapaNSE): (p: Punto) => CapaNSE["features"][number] | null {
  const grilla = new Map<string, CapaNSE["features"]>();
  const celda = (v: number) => Math.floor(v / CELDA);
  for (const f of capa.features) {
    const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [anillo] of polis) for (const [x, y] of anillo) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    for (let i = celda(x0); i <= celda(x1); i++) for (let j = celda(y0); j <= celda(y1); j++) {
      const k = `${i},${j}`, g = grilla.get(k);
      if (g) g.push(f); else grilla.set(k, [f]);
    }
  }
  return (p) => grilla.get(`${celda(p.lon)},${celda(p.lat)}`)?.find((f) => puntoEnFeature(p, f)) ?? null;
}

const RUMBOS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

/**
 * ¿A CERCA_M del punto se sale de las comunas cargadas? Del otro lado puede
 * haber una farmacia que no vemos: en la muestra, la mitad de la gente "lejos"
 * del barrio más lejano la tiene en la comuna de al lado.
 */
function tocaBorde(p: Punto, uvDe: ReturnType<typeof indiceUV>): boolean {
  const dLat = CERCA_M / 111_320, dLon = dLat / Math.cos((p.lat * Math.PI) / 180);
  return RUMBOS.some((r) => !uvDe({ lat: p.lat + dLat * Math.sin(r), lon: p.lon + dLon * Math.cos(r) }));
}

export interface ManzanaMedida {
  id: string;
  cut: number;
  centro: Punto;
  pob: number;
  hog: number;
  /** Habitantes por hectárea; null si el polígono no tiene área. */
  habHa: number | null;
  distanciaM: number;
  /** Lejos de las farmacias cargadas, pero junto al límite: puede tener una al otro lado. */
  borde: boolean;
  uv: string | null;
  nse: GrupoNSE | null;
}

/** Mide las manzanas habitadas de `cuts`. Vacío si no hay farmacias con que medir. */
export function medirManzanas(manzanas: Manzanas, capa: CapaNSE, farmacias: Farmacia[], cuts: Set<number>): ManzanaMedida[] {
  const cercana = preparaCercana(farmacias.filter(esAccesoFijo));
  const uvDe = indiceUV(capa);
  return manzanas.features.flatMap((f) => {
    const { id, cut, pob, hog } = f.properties;
    if (!cuts.has(cut) || !(pob > 0)) return [];
    const { centro, ha } = centroYArea(f.geometry);
    const c = cercana(centro);
    if (!c) return [];
    const uv = uvDe(centro)?.properties;
    return [{
      id, cut, centro, pob, hog, habHa: ha > 0 ? pob / ha : null, distanciaM: c.distanciaM,
      borde: c.distanciaM > CERCA_M && tocaBorde(centro, uvDe),
      uv: uv?.id ?? null, nse: uv?.nse ?? null,
    }];
  });
}

export interface Acceso { personas: number; pctCerca: number; medianaM: number }

/** % de personas a ≤ CERCA_M y distancia de la persona del medio. Null sin gente. */
export function resumenAcceso(ms: ManzanaMedida[]): Acceso | null {
  const personas = ms.reduce((s, m) => s + m.pob, 0);
  if (personas === 0) return null;
  const cerca = ms.reduce((s, m) => s + (m.distanciaM <= CERCA_M ? m.pob : 0), 0);
  let acum = 0, medianaM = 0;
  for (const m of [...ms].sort((a, b) => a.distanciaM - b.distanciaM)) {
    acum += m.pob; medianaM = m.distanciaM;
    if (acum >= personas / 2) break;
  }
  return { personas, pctCerca: (cerca / personas) * 100, medianaM };
}

export function accesoPorNivel(ms: ManzanaMedida[]): { nivel: NivelNSE; acceso: Acceso | null }[] {
  return (["alto", "medio", "bajo"] as const).map((nivel) => ({
    nivel, acceso: resumenAcceso(ms.filter((m) => m.nse && NIVEL_NSE[m.nse] === nivel)),
  }));
}

export interface Barrio extends Acceso {
  uv: string;
  cut: number;
  nse: GrupoNSE;
  /** Personas a más de CERCA_M, sin las del borde: es el orden de la lista. */
  lejos: number;
  centro: Punto;
}

/** Unidades vecinales, de la que tiene más gente lejos de una farmacia a la que menos. */
export function barrios(ms: ManzanaMedida[]): Barrio[] {
  const grupos = new Map<string, ManzanaMedida[]>();
  for (const m of ms) if (m.uv) grupos.set(m.uv, [...(grupos.get(m.uv) ?? []), m]);
  return [...grupos.entries()].map(([uv, g]) => {
    const a = resumenAcceso(g)!;
    const centroDe = (k: "lat" | "lon") => g.reduce((s, m) => s + m.centro[k] * m.pob, 0) / a.personas;
    return {
      uv, cut: g[0].cut, nse: g[0].nse!, ...a,
      lejos: g.reduce((s, m) => s + (m.distanciaM > CERCA_M && !m.borde ? m.pob : 0), 0),
      centro: { lat: centroDe("lat"), lon: centroDe("lon") },
    };
  }).sort((a, b) => b.lejos - a.lejos || b.medianaM - a.medianaM);
}

// ── Cuartiles de vulnerabilidad (SCRAPER/TERRITORIO/acceso_vulnerabilidad.py) ──

export interface FilaCuartil {
  cuartil: number; comunas: number; poblacion: number; farmacias: number;
  cadena: number; independiente: number; municipal: number; otra: number;
  almacenes: number; comunas_sin_farmacia: number; comunas_solo_almacen: number;
  acceso: { personas: number; pct_cerca: number; mediana_m: number };
}

export interface LecturaCuartil extends FilaCuartil { pctPoblacion: number; pctFarmacias: number; por10mil: number }

export function leerCuartiles(filas: FilaCuartil[]): LecturaCuartil[] {
  const pob = filas.reduce((s, f) => s + f.poblacion, 0), farm = filas.reduce((s, f) => s + f.farmacias, 0);
  return filas.map((f) => ({
    ...f, pctPoblacion: (f.poblacion / pob) * 100, pctFarmacias: (f.farmacias / farm) * 100,
    por10mil: (f.farmacias / f.poblacion) * 10_000,
  }));
}
