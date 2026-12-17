import { useMemo } from "react";
import Papa from "papaparse";
import igvustRaw from "../data/igvust_comuna.csv?raw";

// Cuartil nacional de vulnerabilidad por comuna (IGVUST, Ministerio de
// Desarrollo Social, junio 2026; 1 = más vulnerable, 4 = menos). Dato publicado;
// lo saca SCRAPER/TERRITORIO/acceso_vulnerabilidad.py del Excel oficial.
export interface Igvust { cuartil: number; ranking: number }

export function useIgvust(): Map<number, Igvust> {
  return useMemo(() => {
    const { data } = Papa.parse<{ cod_comuna: number; cuartil: number; ranking: number }>(
      igvustRaw, { header: true, dynamicTyping: true, skipEmptyLines: true });
    return new Map(data.map((r) => [r.cod_comuna, { cuartil: r.cuartil, ranking: r.ranking }]));
  }, []);
}
