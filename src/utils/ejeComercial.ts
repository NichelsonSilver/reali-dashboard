// Eje comercial del sitio: qué tipos de ancla tiene a menos de 300 m.
//
// Tiene dos usos que leen lo mismo: el Huff (un local en un eje atrae más,
// `conEje` → `gamma_eje`), que mueve la venta y la canibalización, y el
// componente "Eje comercial" del score. Espejo de
// SCRAPER/TERRITORIO/eje_comercial.py: las reglas cambian en los dos.
//
// Entró al score en 2026-12 en lugar de "Competencia", que restaba por cada
// farmacia cercana. Medido contra las aperturas reales de las cadenas, el score
// anterior las ordenaba peor que el azar dentro de su comuna; el conteo de
// tipos de ancla es lo que mejor las separa (ver CLAUDE.md, "Motor
// territorial"). Se cuentan tipos y no locales: cinco bancos en una cuadra no
// son cinco razones para ir, y por tipo separa igual que por cantidad.

import { Punto } from "./territorio";
import { Grilla } from "./ventasHuff";
import { ModeloVentas } from "../types";

export const TIPOS_ANCLA = [
  "supermercados", "bancos", "bencineras", "gimnasios", "conveniencia", "salud",
] as const;
export type TipoAncla = (typeof TIPOS_ANCLA)[number];

export const NOMBRE_ANCLA: Record<TipoAncla, string> = {
  supermercados: "supermercado",
  bancos: "banco",
  bencineras: "bencinera",
  gimnasios: "gimnasio",
  conveniencia: "tienda de conveniencia",
  salud: "clínica/hospital/centro médico",
};

/** De la capa de salud solo cuenta esto: un CESFAM o una posta no atraen
 * farmacias de cadena (medido 2026-12). */
const SALUD_ANCLA = new Set(["centro_medico", "clinica", "hospital"]);

export const RADIO_EJE_M = 300;
/** Con esta cantidad de tipos distintos el componente ya vale 1. */
export const ANCLAS_SATURA = 3;

export interface Ancla extends Punto {
  tipo: TipoAncla;
}

type Fila = Record<string, string | undefined>;

/** Anclas de las filas del CSV de un vertical: solo activas y con punto confiable. */
export function anclasDeFilas(tipo: TipoAncla, filas: Fila[]): Ancla[] {
  return filas
    .filter((r) => r.lat?.trim() && r.lon?.trim()
      && r.coord_dudosa?.trim() !== "1" && r.estado?.trim() === "activa"
      && (tipo !== "salud" || SALUD_ANCLA.has(r.formato?.trim() ?? "")))
    .map((r) => ({ tipo, lat: Number(r.lat), lon: Number(r.lon) }));
}

/** Prepara la búsqueda: devuelve los tipos de ancla a ≤ RADIO_EJE_M de un punto. */
export function preparaEje(anclas: Ancla[]): (p: Punto) => TipoAncla[] {
  const grilla = new Grilla(anclas, RADIO_EJE_M);
  return (p) => {
    const hay = new Set(grilla.cerca(p, RADIO_EJE_M).map((i) => anclas[i].tipo));
    return TIPOS_ANCLA.filter((t) => hay.has(t));
  };
}

/** Eje comercial de 0 a 1. */
export const valorEje = (tipos: TipoAncla[]): number => Math.min(tipos.length / ANCLAS_SATURA, 1);

/** El modelo con el eje de cada punto, que es lo que le falta al JSON para repartir. */
export function conEje(m: ModeloVentas, eje: (p: Punto) => TipoAncla[]): ModeloVentas {
  return { ...m, valorEje: (p) => valorEje(eje(p)) };
}
