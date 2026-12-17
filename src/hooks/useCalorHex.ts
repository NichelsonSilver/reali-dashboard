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
const cacheScore = new Map<string, { farmacias: Farmacia[]; res: Promise<Map<string, ScoreCelda>> }>();

// El Resumen es la página de inicio y calcula sin que nadie lo pida: ~22 ms por
// celda son 2 s en la muestra y 11 minutos en el país. Sobre este tope espera a
// que se elija una comuna.
const MAX_CELDAS_AUTO = 5_000;

interface Opciones {
  /** Comunas a mostrar (CUT): recorta celdas, lecturas y, con el país cargado, también el cálculo. */
  cuts?: Set<number>;
  /** Calcula el score aunque la capa no esté encendida (el Resumen lo muestra en cifras). */
  siempreScore?: boolean;
}

export function useCalorHex(
  modo: ModoCalor | null, farmacias: Farmacia[], cadena: CadenaFarmaceutica = CADENA_CLIENTE,
  { cuts, siempreScore = false }: Opciones = {},
) {
  const activo = modo !== null || siempreScore;
  // la capa de paso también lo usa: su "qué mirar" cruza el flujo con el score
  const pideScore = siempreScore || modo === "score" || modo === "paso";
  const { data: insumos, error: errorInsumos } = useModeloVentas(activo);
  const zonas = useMemo(
    () => (insumos ? (cuts ? insumos.zonas.filter((z) => cuts.has(z.cod_comuna)) : insumos.zonas) : null),
    [insumos, cuts],
  );
  const pais = !!insumos && insumos.zonas.length > MAX_CELDAS_AUTO;
  const faltaComuna = siempreScore && pais && !!zonas && zonas.length > MAX_CELDAS_AUTO;
  const conScore = pideScore && !faltaComuna;
  // con el país cargado se calcula solo lo recortado; si no, todo, una vez
  const cutsCalculo = pais ? cuts : undefined;
  const { data: capaNSE, error: errorNSE } = useCapaNSE(conScore);
  const [scores, setScores] = useState<Map<string, ScoreCelda> | null>(null);
  const [errorScore, setErrorScore] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<{ hechas: number; total: number } | null>(null);

  useEffect(() => {
    if (!conScore || !insumos || !capaNSE || farmacias.length === 0) return;
    let vivo = true;
    setScores(null);
    setErrorScore(null);
    const clave = cutsCalculo ? `${cadena}|${[...cutsCalculo].sort().join()}` : cadena;
    let c = cacheScore.get(clave);
    if (!c || c.farmacias !== farmacias) {
      const res = scorePorHex(farmacias, capaNSE, insumos, cadena, (hechas, total) => {
        if (vivo) setProgreso({ hechas, total });
      }, cutsCalculo);
      c = { farmacias, res };
      cacheScore.set(clave, c);
    }
    c.res
      .then((m) => { if (vivo) { setScores(m); setProgreso(null); } })
      .catch((e) => {
        cacheScore.delete(clave);
        if (vivo) setErrorScore(e instanceof Error ? e.message : "Error al calcular el score");
      });
    return () => { vivo = false; };
  }, [conScore, insumos, capaNSE, farmacias, cadena, cutsCalculo]);

  const poligonos = useMemo(() => (insumos ? poligonosHex(insumos.zonas) : null), [insumos]);

  const geojson = useMemo((): FeatureCollection<Polygon, PropsCeldaCalor> | null => {
    if (!zonas || !poligonos || !modo) return null;
    if (modo === "score" && !scores) return null;
    const features = zonas.flatMap((z) => {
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
  }, [zonas, poligonos, scores, modo]);

  const cortesDemanda = useMemo(
    () => (insumos ? cortesQuintil(insumos.zonas.map((z) => z.demanda_mes).filter((d) => d > 0)) : []),
    [insumos],
  );
  const cortesPaso = useMemo(
    () => (insumos ? cortesSaldo(insumos.zonas.map(saldoPaso).filter((s): s is number => s != null)) : []),
    [insumos],
  );

  const insight = useMemo(() => {
    if (!zonas) return null;
    return {
      demanda: insightDemanda(zonas),
      score: scores ? insightScore(zonas, scores, CLASES_SCORE[2].desde) : null,
      paso: insightPaso(zonas, scores),
    };
  }, [zonas, scores]);

  return {
    geojson,
    /** Celdas del recorte y sus scores: los lee el Resumen. */
    zonas,
    scores,
    insumos,
    faltaComuna,
    cortesDemanda,
    cortesPaso,
    insight,
    modelo: insumos?.modelo ?? null,
    progreso,
    cargando: modo !== null && !geojson && !faltaComuna && !errorInsumos && !errorNSE && !errorScore,
    error: errorInsumos ?? errorNSE ?? errorScore,
  };
}
