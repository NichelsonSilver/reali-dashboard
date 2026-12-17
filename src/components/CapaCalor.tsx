// Capas de calor por hexágono H3 (score, demanda, vecinos o de paso): paletas,
// tooltip y el GeoJSON. Las usan el Mapa y el Resumen, para que un mismo color
// diga lo mismo en las dos páginas.

import { GeoJSON } from "react-leaflet";
import type { FeatureCollection, Polygon } from "geojson";
import type L from "leaflet";
import type { CadenaFarmaceutica } from "../types";
import type { ModoCalor, PropsCeldaCalor } from "../hooks/useCalorHex";
import { claseDe } from "../utils/calorHex";
import { CLASES_SCORE } from "../utils/scoring";
import { tieneRed } from "../constants";

// Escalas con contraste contra el gris de los tiles.
// Score: un tono por banda (gris descartable → rojo alto potencial), para
// que las bandas de CLASES_SCORE se lean sin la leyenda. Demanda: YlGnBu de
// ColorBrewer, secuencial, del amarillo (poco gasto) al azul profundo.
export const PALETA_SCORE = ["#B8BEC8", "#FFD23F", "#F7831E", "#C8102E"];
export const PALETA_DEMANDA = ["#FFFFB2", "#A1DAB4", "#41B6C4", "#2C7FB8", "#253494"];
// Vecinos o de paso: divergente (RdBu de ColorBrewer). Azul = dormitorio (sus
// vecinos compran afuera), rojo = destino (atrae gasto de gente de paso).
export const PALETA_PASO = ["#2166AC", "#92C5DE", "#F4A582", "#B2182B"];

export const pct = (v: number) => `${Math.round(v * 100)}%`;

export const fmtMM = (v: number) => `$${(v / 1e6).toLocaleString("es-CL", { maximumFractionDigits: v >= 1e8 ? 0 : 1 })} M`;

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function tooltipCalor(p: PropsCeldaCalor, modo: ModoCalor, cadena: CadenaFarmaceutica): string {
  const pie = `<div style="font-size:9.5px;color:#6b7280;margin-top:3px">Estimación del modelo REALI · celda H3 ${escapeHtml(p.h3)}</div>`;
  if (modo === "score") {
    return `<b>Score ${p.score} · ${escapeHtml(p.clasificacion ?? "")}</b><br/>`
      + `${tieneRed(cadena) ? `Una ${escapeHtml(cadena)}` : "Una farmacia independiente"} nueva en el centro de esta celda<br/>`
      + `Venta estimada: <b>${fmtMM(p.ventaSitio ?? 0)}/mes</b>`
      + (tieneRed(cadena) ? ` · ${Math.round((p.pctPropias ?? 0) * 100)}% desde la red propia` : "") + "<br/>"
      + `<span style="color:#6b7280">${escapeHtml(p.comuna)}</span>${pie}`;
  }
  if (modo === "paso" && p.saldo != null && p.residente != null) {
    const cabeza = p.saldo > 0
      ? `<b>Destino · ${pct(p.saldo)} del gasto es de gente de paso</b><br/>`
        + `Atrae ${fmtMM(p.demanda - p.residente)}/mes sobre lo que gastan sus vecinos<br/>`
      : `<b>Dormitorio · sus vecinos gastan ${pct(-p.saldo)} afuera</b><br/>`
        + `${fmtMM(p.residente - p.demanda)}/mes de sus residentes se va a otras celdas<br/>`;
    return cabeza
      + `Gasto en la celda ${fmtMM(p.demanda)}/mes · de sus residentes ${fmtMM(p.residente)}/mes<br/>`
      + `<span style="color:#6b7280">${escapeHtml(p.comuna)}</span>${pie}`;
  }
  return `<b>${fmtMM(p.demanda)}/mes</b> de gasto en farmacia<br/>`
    + `<span style="color:#6b7280">Residentes y flujo de esta celda · ${escapeHtml(p.comuna)}</span>${pie}`;
}

interface Props {
  modo: ModoCalor;
  cadena: CadenaFarmaceutica;
  geojson: FeatureCollection<Polygon, PropsCeldaCalor>;
  cortesDemanda: number[];
  cortesPaso: number[];
  /** Cambia cuando cambia el recorte de celdas: react-leaflet no relee `data`. */
  clave?: string;
  /** Más baja sobre la foto satelital, para que se vea la calle. */
  opacidad?: number;
}

export default function CapaCalor({ modo, cadena, geojson, cortesDemanda, cortesPaso, clave = "", opacidad = 0.75 }: Props) {
  return (
    <GeoJSON
      key={`calor-${modo}-${cadena}-${clave}-${opacidad}-${geojson.features.length}`}
      data={geojson}
      // encendida después de los locales, quedaría pintada encima de ellos
      eventHandlers={{ add: (e) => (e.target as L.GeoJSON).bringToBack() }}
      style={(feat) => {
        const p = feat?.properties as PropsCeldaCalor;
        const fill = modo === "score"
          ? PALETA_SCORE[claseDe(p.score ?? 0, CLASES_SCORE.slice(1).map((c) => c.desde))]
          : modo === "paso"
            ? PALETA_PASO[claseDe(p.saldo ?? 0, cortesPaso)]
            : PALETA_DEMANDA[claseDe(p.demanda, cortesDemanda)];
        return { fillColor: fill, fillOpacity: opacidad, color: "#ffffff", weight: 0.6, opacity: 0.8 };
      }}
      onEachFeature={(feat, layer) => {
        layer.bindTooltip(tooltipCalor(feat.properties as PropsCeldaCalor, modo, cadena), { sticky: true, direction: "top" });
      }}
    />
  );
}
