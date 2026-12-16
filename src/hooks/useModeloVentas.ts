import { useEffect, useState } from "react";
import Papa from "papaparse";
import { DemandaRural, ModeloVentas, ZonaDemanda } from "../types";
import { Punto } from "../utils/territorio";
import { TipoAncla, conEje, preparaEje } from "../utils/ejeComercial";
import { cargarAnclas } from "./useCapasVerticales";

// Insumos del Huff calibrado (SCRAPER/TERRITORIO/exportar_modelo_app.py,
// recortados por tools/generar_demo.py). En la demo pública traen solo la
// muestra; en la entrega al cliente, el país.
export interface InsumosVentas {
  modelo: ModeloVentas;
  zonas: ZonaDemanda[];
  rural: DemandaRural[];
  /** Tipos de ancla a 300 m de un punto: los lee el score; el modelo ya los trae (`valorEje`). */
  eje: (p: Punto) => TipoAncla[];
}

let cache: Promise<InsumosVentas> | null = null;

async function csv<T>(url: string): Promise<T[]> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const res = Papa.parse<T>(await r.text(), { header: true, dynamicTyping: true, skipEmptyLines: true });
  return res.data;
}

function cargar(): Promise<InsumosVentas> {
  if (!cache) {
    cache = Promise.all([
      fetch("/data/modelo_ventas.json").then((r) => {
        if (!r.ok) throw new Error(`modelo_ventas.json: ${r.status}`);
        return r.json() as Promise<ModeloVentas>;
      }),
      csv<ZonaDemanda>("/data/demanda_hex.csv"),
      csv<DemandaRural>("/data/demanda_rural.csv"),
      cargarAnclas(),
    ]).then(([modelo, zonas, rural, anclas]) => {
      const eje = preparaEje(anclas);
      return { modelo: conEje(modelo, eje), zonas, rural, eje };
    });
    cache.catch(() => { cache = null; }); // un fallo de red se puede reintentar
  }
  return cache;
}

export function useModeloVentas(enabled = true) {
  const [data, setData] = useState<InsumosVentas | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let vivo = true;
    cargar().then((d) => { if (vivo) setData(d); }).catch((e) => { if (vivo) setError(e.message); });
    return () => { vivo = false; };
  }, [enabled]);
  return { data, error };
}
