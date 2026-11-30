// Venta ESTIMADA de cada farmacia y de un sitio candidato, con el Huff
// calibrado del pipeline (SCRAPER/TERRITORIO/ventas_estimadas.py): cada
// hexágono reparte su demanda entre las farmacias a menos de `radio_m` en
// proporción a atractivo / distancia^β. Una apertura es el mismo cálculo con
// un local más: lo que el candidato captura es lo que pierden sus vecinas,
// así que su venta y la canibalización de la red propia salen de una sola
// cuenta y cuadran.
//
// El navegador usa un radio en metros donde el pipeline usa 12 anillos H3:
// las ventas base difieren un poco de las del CSV privado, pero dentro de
// la app todo sale del mismo cálculo. La demanda no crece con una apertura.

import { Farmacia, ZonaDemanda, DemandaRural, ModeloVentas } from "../types";
import { Punto, haversineM } from "./territorio";

export interface Tienda {
  id: string;
  lat: number;
  lon: number;
  atractivo: number;
  cod_comuna?: number;
}

/** Atractivo de un local: el de su cadena (o 1, el de una independiente) por el de su formato. */
export function atractivoDe(
  f: Pick<Farmacia, "cadena" | "formato">,
  m: Pick<ModeloVentas, "atractivo_cadena" | "atractivo_formato">,
): number {
  return (m.atractivo_cadena[f.cadena] ?? 1) * (m.atractivo_formato[f.formato] ?? 1);
}

/** Parte de la demanda de un origen que se lleva cada tienda. */
export function cuotasHuff(distM: number[], atractivo: number[], beta: number, pisoM: number): number[] {
  const pesos = distM.map((d, i) => atractivo[i] / Math.max(d, pisoM) ** beta);
  const total = pesos.reduce((s, w) => s + w, 0);
  return total > 0 ? pesos.map((w) => w / total) : pesos.map(() => 0);
}

// Índice de grilla: celdas de ~radio para no medir contra todo el país.
const GRADO_M = 111_320;

class Grilla {
  private celdas = new Map<string, number[]>();
  constructor(private tiendas: Tienda[], private tamM: number) {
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
 * Demanda mensual que captura cada tienda (mismo orden que `tiendas`).
 * `soloZonas`: si viene, reparte solo esos hexágonos (para recalcular el
 * entorno de un sitio sin rehacer el país).
 */
export function repartir(
  zonas: ZonaDemanda[],
  tiendas: Tienda[],
  m: Pick<ModeloVentas, "beta" | "piso_m" | "radio_m" | "vecinas_respaldo">,
): number[] {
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
    const cuotas = cuotasHuff(idx.map((i) => haversineM(z, tiendas[i])), idx.map((i) => tiendas[i].atractivo), m.beta, m.piso_m);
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

/** Farmacias que compiten: activas (las coord dudosas ya vienen filtradas por la página). */
export function tiendasDe(farmacias: Farmacia[], m: ModeloVentas): { tiendas: Tienda[]; farmacias: Farmacia[] } {
  const compiten = farmacias.filter((f) => (f.estado ?? "activa") === "activa" && Number.isFinite(f.lat));
  return {
    farmacias: compiten,
    tiendas: compiten.map((f) => ({ id: f.id, lat: f.lat, lon: f.lon, atractivo: atractivoDe(f, m), cod_comuna: f.cod_comuna })),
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
    atractivo: atractivoDe({ cadena, formato }, m) };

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
  const esPropia = (t: ImpactoTienda) => t.farmacia.cadena === cadena;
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
