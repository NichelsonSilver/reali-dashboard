// Modelo de análogos: las tiendas propias más parecidas al sitio (mismo
// perfil de entorno) y su venta. Es la referencia del dosier, no la cifra
// principal: la venta del sitio la estima el Huff calibrado (ventasHuff.ts).
//
// Mientras la cadena cliente no entregue ventas reales, la venta de cada
// tienda es la ESTIMADA por el mismo Huff (ventasBase). Hasta 2026-11 era
// simulada (40-120 M CLP con ruido por id); el reemplazo por datos reales
// sigue siendo un cambio de fuente, no de arquitectura (aplicarVentasReales).

import { Farmacia, CadenaFarmaceutica } from "../types";
import { tieneRed } from "../constants";
import {
  CapaNSE,
  VectorSitio,
  calcularVectorSitio,
  GrupoNSE,
} from "./territorio";

// ── Rasgos numéricos del sitio (features del modelo) ─────────────────────────

export interface RasgosSitio {
  hogares1km: number;
  pctNSEAlto: number;  // AB + C1a + C1b
  pctNSEMedio: number; // C2 + C3
  pctNSEBajo: number;  // D + E
  competidores500: number;  // farmacias de OTRAS cadenas a ≤ 500 m
  competidores1000: number;
  propias1000: number;      // tiendas de la cadena propia a ≤ 1 km
}

const ALTO: GrupoNSE[] = ["AB", "C1a", "C1b"];
const MEDIO: GrupoNSE[] = ["C2", "C3"];
const BAJO: GrupoNSE[] = ["D", "E"];

export function rasgosDesdeVector(v: VectorSitio, cadenaPropia: CadenaFarmaceutica): RasgosSitio {
  const suma = (grupos: GrupoNSE[]) => grupos.reduce((s, g) => s + v.mixNSE[g], 0);
  const cuenta = (radioM: number, propia: boolean) =>
    v.cercanas.filter(
      (c) => c.distanciaM <= radioM
        // una independiente no tiene red: toda farmacia vecina es competencia
        && (tieneRed(cadenaPropia) && c.farmacia.cadena === cadenaPropia) === propia,
    ).length;
  return {
    hogares1km: v.hogares1km,
    pctNSEAlto: suma(ALTO),
    pctNSEMedio: suma(MEDIO),
    pctNSEBajo: suma(BAJO),
    competidores500: cuenta(500, false),
    competidores1000: cuenta(1000, false),
    propias1000: cuenta(1000, true),
  };
}

// ── Ventas de la red propia ──────────────────────────────────────────────────

export interface TiendaConVenta {
  farmacia: Farmacia;
  rasgos: RasgosSitio;
  ventaMensualCLP: number;
  /** estimada = Huff calibrado (ventasHuff.ts); real = la entregó la cadena. */
  origenVenta: "estimada" | "real";
}

// Rasgos y venta estimada de todas las tiendas de una cadena. Las que no
// tienen venta en `ventas` (no compiten: cerradas temporalmente) quedan fuera.
// Costo O(tiendas × farmacias) + O(tiendas × UVs): cachear por sesión.
export function ventasEstimadasCadena(
  farmacias: Farmacia[],
  capaNSE: CapaNSE,
  ventas: Map<string, number>,
  cadena: CadenaFarmaceutica = "Cruz Verde",
): TiendaConVenta[] {
  return farmacias
    .filter((f) => f.cadena === cadena && ventas.has(f.id))
    .map((t) => {
      const v = calcularVectorSitio({ lat: t.lat, lon: t.lon }, farmacias, capaNSE, null);
      return {
        farmacia: t,
        rasgos: rasgosDesdeVector(v, cadena),
        ventaMensualCLP: Math.round(ventas.get(t.id)!),
        origenVenta: "estimada" as const,
      };
    });
}

// Cuando lleguen las ventas reales de la cadena (id de farmacia → venta mensual),
// se inyectan aquí y el resto del sistema no cambia.
export function aplicarVentasReales(
  tiendas: TiendaConVenta[],
  ventasReales: Map<string, number>,
): TiendaConVenta[] {
  return tiendas.map((t) => {
    const real = ventasReales.get(t.farmacia.id);
    return real !== undefined
      ? { ...t, ventaMensualCLP: real, origenVenta: "real" as const }
      : t;
  });
}

// ── Selección de análogos y predicción ───────────────────────────────────────

export interface Analogo {
  tienda: TiendaConVenta;
  similitud: number; // 1 = idéntico, → 0 mientras más distinto
}

const CLAVES_RASGOS: (keyof RasgosSitio)[] = [
  "hogares1km",
  "pctNSEAlto",
  "pctNSEMedio",
  "pctNSEBajo",
  "competidores500",
  "competidores1000",
  "propias1000",
];

// Distancia euclidiana sobre rasgos normalizados min-max dentro del pool.
export function seleccionarAnalogos(
  objetivo: RasgosSitio,
  pool: TiendaConVenta[],
  k = 5,
): Analogo[] {
  if (pool.length === 0) return [];
  const rangos = CLAVES_RASGOS.map((clave) => {
    const vals = pool.map((t) => t.rasgos[clave]).concat(objetivo[clave]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { clave, min, span: max - min || 1 };
  });
  const norm = (r: RasgosSitio) => rangos.map(({ clave, min, span }) => (r[clave] - min) / span);
  const vObj = norm(objetivo);
  return pool
    .map((tienda) => {
      const vT = norm(tienda.rasgos);
      const d = Math.sqrt(vT.reduce((s, x, i) => s + (x - vObj[i]) ** 2, 0));
      return { tienda, similitud: 1 / (1 + d) };
    })
    .sort((a, b) => b.similitud - a.similitud)
    .slice(0, k);
}

export interface PrediccionVenta {
  ventaEstimadaCLP: number; // promedio ponderado por similitud
  rangoCLP: [number, number]; // min–max de los análogos
  analogos: Analogo[];
}

export function predecirVenta(analogos: Analogo[]): PrediccionVenta | null {
  if (analogos.length === 0) return null;
  const pesoTotal = analogos.reduce((s, a) => s + a.similitud, 0);
  const estimada =
    analogos.reduce((s, a) => s + a.tienda.ventaMensualCLP * a.similitud, 0) / pesoTotal;
  const ventas = analogos.map((a) => a.tienda.ventaMensualCLP);
  return {
    ventaEstimadaCLP: Math.round(estimada),
    rangoCLP: [Math.min(...ventas), Math.max(...ventas)],
    analogos,
  };
}
