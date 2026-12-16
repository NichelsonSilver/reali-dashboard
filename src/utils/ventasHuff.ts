// Venta ESTIMADA de cada farmacia y de un sitio candidato, con el Huff
// calibrado del pipeline (SCRAPER/TERRITORIO/ventas_estimadas.py): cada
// hexágono reparte su demanda entre las farmacias a menos de `radio_m` en
// proporción a atractivo / distancia^β. Una apertura es el mismo cálculo con
// un local más: lo que el candidato captura es lo que pierden sus vecinas,
// así que su venta y la canibalización de la red propia salen de una sola
// cuenta y cuadran.
//
// Anidado por marca (λ = `lambda_marca`): el cliente elige primero la marca
// y después el local. Con λ = 1 es el Huff simple; con λ < 1 un local nuevo
// le quita sobre todo a los de su propia marca. Cada λ tiene su atractivo
// calibrado (`atractivo_por_lambda`), así que cambiarlo no mueve el total
// de cada cadena contra el SII, solo de dónde sale la venta de un sitio.
//
// El lugar también atrae (`gamma_eje`): un local con supermercado, banco u
// otras anclas a 300 m pesa más que el mismo local sin ellas. Vale para el
// candidato y para las vecinas, así que mueve la venta y la canibalización a
// la vez, con la misma información que lee el score.
//
// El navegador usa un radio en metros donde el pipeline usa 12 anillos H3:
// las ventas base difieren un poco de las del CSV privado, pero dentro de
// la app todo sale del mismo cálculo. La demanda no crece con una apertura.

import { Farmacia, ZonaDemanda, DemandaRural, ModeloVentas } from "../types";
import { Punto, haversineM } from "./territorio";
import { tieneRed } from "../constants";
import { compite } from "./coordenadas";

export interface Tienda {
  id: string;
  lat: number;
  lon: number;
  atractivo: number;
  cod_comuna?: number;
  /** Marca para el anidado: la cadena, o un nido propio si es independiente. */
  nido?: string;
}

/** Nido de un local: las cadenas comparten el de su marca; cada independiente tiene el suyo. */
export function nidoDe(f: Pick<Farmacia, "id" | "cadena" | "tipo">): string {
  return f.tipo === "cadena" ? f.cadena : `i:${f.id}`;
}

/** λ con atractivo calibrado en el modelo (de mayor a menor); [λ del corte] si no hay barrido. */
export function lambdasDisponibles(m: ModeloVentas): number[] {
  const l = Object.keys(m.atractivo_por_lambda ?? {}).map(Number).filter(Number.isFinite);
  return l.length ? l.sort((a, b) => b - a) : [m.lambda_marca ?? 1];
}

/**
 * Venta que satura el score de un sitio de esta marca: la de un local p75 de
 * la marca (exportar_modelo_app.py). Sin el dato (un modelo viejo), la p75 de
 * las ventas `base` de la marca entre las farmacias cargadas.
 */
export function referenciaVenta(
  m: ModeloVentas, cadena: Farmacia["cadena"], farmacias?: Farmacia[], base?: Map<string, number>,
): number {
  const r = m.venta_referencia_cadena?.[cadena];
  if (r && r > 0) return r;
  if (!farmacias || !base) return 0;
  const v = farmacias.filter((f) => f.cadena === cadena && base.has(f.id))
    .map((f) => base.get(f.id)!).sort((a, b) => a - b);
  return v.length ? v[Math.floor(0.75 * (v.length - 1))] : 0;
}

/** El modelo con otro λ y el atractivo calibrado para ese λ. */
export function conLambda(m: ModeloVentas, lam: number): ModeloVentas {
  // las claves vienen de Python ("1.0", "0.85"): se comparan como número
  const clave = Object.keys(m.atractivo_por_lambda ?? {}).find((k) => Number(k) === lam);
  const atr = clave != null ? m.atractivo_por_lambda![clave] : undefined;
  if (!atr) return m;
  return { ...m, lambda_marca: lam, atractivo_cadena: atr };
}

/** Atractivo de un local: el de su cadena (o 1, el de una independiente) por el de su formato. */
export function atractivoDe(
  f: Pick<Farmacia, "cadena" | "formato">,
  m: Pick<ModeloVentas, "atractivo_cadena" | "atractivo_formato">,
): number {
  return (m.atractivo_cadena[f.cadena] ?? 1) * (m.atractivo_formato[f.formato] ?? 1);
}

/** Atractivo del local en su punto: el de la marca por el del lugar. */
export function atractivoEn(f: Pick<Farmacia, "cadena" | "formato">, p: Punto, m: ModeloVentas): number {
  const marca = atractivoDe(f, m);
  if (!m.gamma_eje) return marca;
  // los atractivos de marca se calibraron con el eje: sin él la venta saldría mal en silencio
  if (!m.valorEje) throw new Error("El modelo de ventas necesita las anclas comerciales (conEje)");
  return marca * (1 + m.gamma_eje * m.valorEje(p));
}

/**
 * Parte de la demanda de un origen que se lleva cada tienda. Con `nido` y
 * λ < 1 es un logit anidado: la marca se lleva (Σ pesos)^λ / Σ marcas, y
 * dentro de ella cada local su peso / Σ de la marca.
 */
export function cuotasHuff(
  distM: number[], atractivo: number[], beta: number, pisoM: number,
  nido?: (string | undefined)[], lam = 1,
): number[] {
  const pesos = distM.map((d, i) => atractivo[i] / Math.max(d, pisoM) ** beta);
  const total = pesos.reduce((s, w) => s + w, 0);
  if (!(total > 0)) return pesos.map(() => 0);
  if (!nido || lam === 1) return pesos.map((w) => w / total);
  const clave = (i: number) => nido[i] ?? `#${i}`;
  const suma = new Map<string, number>();
  pesos.forEach((w, i) => suma.set(clave(i), (suma.get(clave(i)) ?? 0) + w));
  let den = 0;
  for (const v of suma.values()) den += v ** lam;
  return pesos.map((w, i) => {
    const sn = suma.get(clave(i))!;
    return sn > 0 ? ((sn ** lam) / den) * (w / sn) : 0;
  });
}

// Índice de grilla: celdas de ~radio para no medir contra todo el país.
const GRADO_M = 111_320;

export class Grilla {
  private celdas = new Map<string, number[]>();
  constructor(private tiendas: Punto[], private tamM: number) {
    tiendas.forEach((t, i) => {
      const k = this.clave(t.lat, t.lon);
      const lista = this.celdas.get(k);
      if (lista) lista.push(i);
      else this.celdas.set(k, [i]);
    });
  }
  private clave(lat: number, lon: number): string {
    const fy = Math.floor((lat * GRADO_M) / this.tamM);
    const fx = Math.floor((lon * GRADO_M * Math.cos((lat * Math.PI) / 180)) / this.tamM);
    return `${fy}:${fx}`;
  }
  /** Índices de tiendas a ≤ radioM del punto. */
  cerca(p: Punto, radioM: number): number[] {
    const fy = Math.floor((p.lat * GRADO_M) / this.tamM);
    const fx = Math.floor((p.lon * GRADO_M * Math.cos((p.lat * Math.PI) / 180)) / this.tamM);
    const n = Math.ceil(radioM / this.tamM) + 1;
    const out: number[] = [];
    for (let dy = -n; dy <= n; dy++) {
      for (let dx = -n; dx <= n; dx++) {
        for (const i of this.celdas.get(`${fy + dy}:${fx + dx}`) ?? []) {
          if (haversineM(p, this.tiendas[i]) <= radioM) out.push(i);
        }
      }
    }
    return out;
  }
}

/**
 * Gasto mensual en farmacia de los hexágonos a ≤ `radioM` de un punto: la
 * `demanda_mes` del modelo, que en el Gran Santiago ya incluye el gasto de
 * la gente de paso (no solo el de los hogares). Devuelve una función para
 * armar la grilla una vez y consultar muchos puntos (el mapa de calor).
 */
export function demandaEnRadio(zonas: ZonaDemanda[], radioM: number): (p: Punto) => number {
  const g = new Grilla(zonas, radioM);
  return (p) => g.cerca(p, radioM).reduce((s, i) => s + zonas[i].demanda_mes, 0);
}

/**
 * Demanda mensual que captura cada tienda (mismo orden que `tiendas`).
 * `soloZonas`: si viene, reparte solo esos hexágonos (para recalcular el
 * entorno de un sitio sin rehacer el país).
 */
export function repartir(
  zonas: ZonaDemanda[],
  tiendas: Tienda[],
  m: Pick<ModeloVentas, "beta" | "piso_m" | "radio_m" | "vecinas_respaldo" | "lambda_marca">,
): number[] {
  const lam = m.lambda_marca ?? 1;
  const grilla = new Grilla(tiendas, m.radio_m);
  const captura = new Array(tiendas.length).fill(0);
  for (const z of zonas) {
    if (!(z.demanda_mes > 0)) continue;
    let idx = grilla.cerca(z, m.radio_m);
    if (idx.length === 0) {
      // sin farmacia en el radio: la demanda va a las más cercanas
      idx = tiendas
        .map((t, i) => [haversineM(z, t), i] as const)
        .sort((a, b) => a[0] - b[0])
        .slice(0, m.vecinas_respaldo)
        .map(([, i]) => i);
    }
    const cuotas = cuotasHuff(idx.map((i) => haversineM(z, tiendas[i])), idx.map((i) => tiendas[i].atractivo),
      m.beta, m.piso_m, idx.map((i) => tiendas[i].nido), lam);
    idx.forEach((i, j) => { captura[i] += z.demanda_mes * cuotas[j]; });
  }
  return captura;
}

/** Lo rural de cada comuna, en partes iguales entre sus farmacias. */
export function repartirRural(tiendas: Tienda[], rural: DemandaRural[]): number[] {
  const porComuna = new Map(rural.map((r) => [r.cod_comuna, r.demanda_rural_mes]));
  const n = new Map<number, number>();
  for (const t of tiendas) if (t.cod_comuna != null) n.set(t.cod_comuna, (n.get(t.cod_comuna) ?? 0) + 1);
  return tiendas.map((t) =>
    t.cod_comuna != null ? (porComuna.get(t.cod_comuna) ?? 0) / (n.get(t.cod_comuna) ?? 1) : 0,
  );
}

/** Farmacias que compiten: activas y comerciales (las coord dudosas ya vienen filtradas por la página). */
export function tiendasDe(farmacias: Farmacia[], m: ModeloVentas): { tiendas: Tienda[]; farmacias: Farmacia[] } {
  const compiten = farmacias.filter((f) => compite(f) && (f.estado ?? "activa") === "activa" && Number.isFinite(f.lat));
  return {
    farmacias: compiten,
    tiendas: compiten.map((f) => ({ id: f.id, lat: f.lat, lon: f.lon, atractivo: atractivoEn(f, f, m), cod_comuna: f.cod_comuna, nido: nidoDe(f) })),
  };
}

/** Venta mensual estimada de cada farmacia que compite (id → pesos). */
export function ventasBase(
  farmacias: Farmacia[], zonas: ZonaDemanda[], rural: DemandaRural[], m: ModeloVentas,
): Map<string, number> {
  const { tiendas } = tiendasDe(farmacias, m);
  const hex = repartir(zonas, tiendas, m);
  const rur = repartirRural(tiendas, rural);
  return new Map(tiendas.map((t, i) => [t.id, hex[i] + rur[i]]));
}

// ── Apertura ─────────────────────────────────────────────────────────────────

export interface ImpactoTienda {
  farmacia: Farmacia;
  distanciaM: number;
  ventaAntes: number;
  ventaDespues: number;
  pctCanibalizado: number; // (antes − después) / antes
}

export interface ResultadoApertura {
  ventaEstimadaMes: number;
  origen: { propia: number; otrasCadenas: number; independientes: number };
  /** Parte de la venta del sitio que sale de la red propia: lo que lee el score. */
  pctDesdePropias: number;
  propias: ImpactoTienda[];   // red propia afectada, de mayor a menor pérdida
  vecinas: ImpactoTienda[];   // todas las afectadas, de mayor a menor pérdida
  /** Lo que pierden las vecinas / lo que gana el sitio: ~1 si el cálculo cuadra. */
  conservacion: number;
  modelo: ModeloVentas;
}

export function simularApertura(
  sitio: Punto,
  cadena: Farmacia["cadena"],
  farmacias: Farmacia[],
  zonas: ZonaDemanda[],
  rural: DemandaRural[],
  m: ModeloVentas,
  base: Map<string, number>,
  formato: Farmacia["formato"] = "farmacia",
): ResultadoApertura {
  const { tiendas, farmacias: compiten } = tiendasDe(farmacias, m);
  // hexágonos donde el sitio entra a competir (y los rurales en respaldo
  // cercanos, que podrían tenerlo entre sus vecinas)
  const afectadas = zonas.filter((z) => haversineM(sitio, z) <= m.radio_m * 3);

  // comuna del sitio: la del hexágono más cercano
  let cut: number | undefined;
  let mejor = Infinity;
  for (const z of afectadas.length ? afectadas : zonas) {
    const d = haversineM(sitio, z);
    if (d < mejor) { mejor = d; cut = z.cod_comuna; }
  }
  const candidato: Tienda = { id: "__sitio__", lat: sitio.lat, lon: sitio.lon, cod_comuna: cut,
    atractivo: atractivoEn({ cadena, formato }, sitio, m),
    nido: tieneRed(cadena) ? cadena : "i:__sitio__" };

  const antes = repartir(afectadas, tiendas, m);
  const despues = repartir(afectadas, [...tiendas, candidato], m);
  const rurAntes = repartirRural(tiendas, rural);
  const rurDespues = repartirRural([...tiendas, candidato], rural);

  const delta = tiendas.map((_, i) => despues[i] - antes[i] + rurDespues[i] - rurAntes[i]);
  const ventaSitio = despues[tiendas.length] + rurDespues[tiendas.length];

  const impactos: ImpactoTienda[] = [];
  compiten.forEach((f, i) => {
    if (delta[i] >= -1) return; // sin efecto (tolerancia de un peso)
    const ventaAntes = base.get(f.id) ?? 0;
    impactos.push({
      farmacia: f,
      distanciaM: Math.round(haversineM(sitio, f)),
      ventaAntes,
      ventaDespues: ventaAntes + delta[i],
      pctCanibalizado: ventaAntes > 0 ? -delta[i] / ventaAntes : 0,
    });
  });
  impactos.sort((a, b) => (b.ventaAntes - b.ventaDespues) - (a.ventaAntes - a.ventaDespues));

  const perdida = (t: ImpactoTienda) => t.ventaAntes - t.ventaDespues;
  // una independiente no tiene red: las otras independientes son competencia
  const esPropia = (t: ImpactoTienda) => tieneRed(cadena) && t.farmacia.cadena === cadena;
  const esIndep = (t: ImpactoTienda) => t.farmacia.tipo !== "cadena" && !esPropia(t);
  const origen = {
    propia: impactos.filter(esPropia).reduce((s, t) => s + perdida(t), 0),
    otrasCadenas: impactos.filter((t) => !esPropia(t) && !esIndep(t)).reduce((s, t) => s + perdida(t), 0),
    independientes: impactos.filter(esIndep).reduce((s, t) => s + perdida(t), 0),
  };
  const totalPerdido = origen.propia + origen.otrasCadenas + origen.independientes;

  return {
    ventaEstimadaMes: ventaSitio,
    origen,
    pctDesdePropias: ventaSitio > 0 ? origen.propia / ventaSitio : 0,
    propias: impactos.filter(esPropia),
    vecinas: impactos,
    conservacion: ventaSitio > 0 ? totalPerdido / ventaSitio : 1,
    modelo: m,
  };
}
