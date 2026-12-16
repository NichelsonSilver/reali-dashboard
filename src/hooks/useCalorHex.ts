import { useEffect, useMemo, useState } from "react";
import type { FeatureCollection, Polygon } from "geojson";
import { CadenaFarmaceutica, Farmacia } from "../types";
import { CADENA_CLIENTE } from "../constants";
import { CLASES_SCORE } from "../utils/scoring";
import { useModeloVentas } from "./useModeloVentas";
import { useCapaNSE } from "./useGeoCapas";
import {
  ScoreCelda, cortesQuintil, cortesSaldo, insightDemanda, insightPaso, insightScore,
  poligonosHex, saldoPaso, scorePorHex,
} from "../utils/calorHex";

export type ModoCalor = "score" | "demanda" | "paso";

export interface PropsCeldaCalor {
  h3: string;
  comuna: string;
  demanda: number;
  residente: number | null;
  saldo: number | null;
  score: number | null;
  clasificacion: string | null;
  ventaSitio: number | null;
  pctPropias: number | null;
}

// El score de las celdas no depende de los filtros del panel: se calcula una
// vez por sesión y por marca evaluada, con todas las farmacias de punto confiable.
const cacheScore = new Map<CadenaFarmaceutica, { farmacias: Farmacia[]; res: Promise<Map<string, ScoreCelda>> }>();

export function useCalorHex(modo: ModoCalor | null, farmacias: Farmacia[], cadena: CadenaFarmaceutica = CADENA_CLIENTE) {
  const activo = modo !== null;
  // la capa de paso también lo usa: su "qué mirar" cruza el flujo con el score
  const conScore = modo === "score" || modo === "paso";
  const { data: insumos, error: errorInsumos } = useModeloVentas(activo);
  const { data: capaNSE, error: errorNSE } = useCapaNSE(conScore);
  const [scores, setScores] = useState<Map<string, ScoreCelda> | null>(null);
  const [errorScore, setErrorScore] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<{ hechas: number; total: number } | null>(null);

  useEffect(() => {
    if (!conScore || !insumos || !capaNSE || farmacias.length === 0) return;
    let vivo = true;
    setScores(null);
    setErrorScore(null);
    let c = cacheScore.get(cadena);
    if (!c || c.farmacias !== farmacias) {
      const res = scorePorHex(farmacias, capaNSE, insumos, cadena, (hechas, total) => {
        if (vivo) setProgreso({ hechas, total });
      });
      c = { farmacias, res };
      cacheScore.set(cadena, c);
    }
    c.res
      .then((m) => { if (vivo) { setScores(m); setProgreso(null); } })
      .catch((e) => {
        cacheScore.delete(cadena);
        if (vivo) setErrorScore(e instanceof Error ? e.message : "Error al calcular el score");
      });
    return () => { vivo = false; };
  }, [conScore, insumos, capaNSE, farmacias, cadena]);

  const poligonos = useMemo(() => (insumos ? poligonosHex(insumos.zonas) : null), [insumos]);

  const geojson = useMemo((): FeatureCollection<Polygon, PropsCeldaCalor> | null => {
    if (!insumos || !poligonos || !modo) return null;
    if (modo === "score" && !scores) return null;
    const features = insumos.zonas.flatMap((z) => {
      const anillo = poligonos.get(z.h3);
      const s = scores?.get(z.h3) ?? null;
      const saldo = saldoPaso(z);
      // sin dato para la capa encendida, no hay celda que pintar
      if (!anillo || !(z.demanda_mes > 0)) return [];
      if (modo === "score" && !s) return [];
      if (modo === "paso" && saldo == null) return [];
      const coords = anillo.map(([lat, lon]) => [lon, lat]);
      coords.push(coords[0]);
      return [{
        type: "Feature" as const,
        geometry: { type: "Polygon" as const, coordinates: [coords] },
        properties: {
          h3: z.h3, comuna: z.comuna, demanda: z.demanda_mes,
          residente: z.demanda_residente_mes ?? null,
          saldo,
          score: s?.score.score ?? null,
          clasificacion: s?.score.clasificacion ?? null,
          ventaSitio: s?.apertura.ventaEstimadaMes ?? null,
          pctPropias: s?.apertura.pctDesdePropias ?? null,
        },
      }];
    });
    return { type: "FeatureCollection", features };
  }, [insumos, poligonos, scores, modo]);

  const cortesDemanda = useMemo(
    () => (insumos ? cortesQuintil(insumos.zonas.map((z) => z.demanda_mes).filter((d) => d > 0)) : []),
    [insumos],
  );
  const cortesPaso = useMemo(
    () => (insumos ? cortesSaldo(insumos.zonas.map(saldoPaso).filter((s): s is number => s != null)) : []),
    [insumos],
  );

  const insight = useMemo(() => {
    if (!insumos) return null;
    return {
      demanda: insightDemanda(insumos.zonas),
      score: scores ? insightScore(insumos.zonas, scores, CLASES_SCORE[2].desde) : null,
      paso: insightPaso(insumos.zonas, scores),
    };
  }, [insumos, scores]);

  return {
    geojson,
    cortesDemanda,
    cortesPaso,
    insight,
    modelo: insumos?.modelo ?? null,
    progreso,
    cargando: activo && !geojson && !errorInsumos && !errorNSE && !errorScore,
    error: errorInsumos ?? errorNSE ?? errorScore,
  };
}
