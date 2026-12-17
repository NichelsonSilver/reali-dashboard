// Mapa de Análisis Demográfico: las manzanas del censo pintadas por distancia a
// la farmacia más cercana, NSE de su barrio o densidad.

import { useEffect, useMemo, useState } from "react";
import { CircleMarker, GeoJSON, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import L from "leaflet";
import type { Manzanas } from "../hooks/useGeoCapas";
import { Farmacia } from "../types";
import { COLOR_NSE, TILES } from "../constants";
import { GRUPOS_NSE } from "../utils/territorio";
import { claseDe } from "../utils/calorHex";
import type { Barrio, ManzanaMedida } from "../utils/acceso";
import { C, fmt } from "./PiezasResumen";
import { useEsMovil } from "../hooks/useEsMovil";

export type CapaDemo = "distancia" | "nse" | "densidad";

// Un tono de claro a oscuro: oscuro = más lejos. 500 m es el corte de "cerca".
export const CORTES_DISTANCIA = [150, 300, 500, 800];
export const PALETA_DISTANCIA = ["#FDE7C7", "#FBC77E", "#F0962E", "#B85A0B", "#6B2A04"];
const CORTES_DENSIDAD = [75, 150, 300, 600];
const PALETA_DENSIDAD = ["#E3E9F1", "#B4C4D9", "#7D97B8", "#466489", "#1B3556"];
const SIN_DATO = "#D9D5CA";

const CAPAS: { id: CapaDemo; label: string }[] = [
  { id: "distancia", label: "Distancia a la farmacia" },
  { id: "nse", label: "NSE del barrio" },
  { id: "densidad", label: "Densidad de población" },
];

function color(m: ManzanaMedida, capa: CapaDemo): string {
  if (capa === "distancia") return PALETA_DISTANCIA[claseDe(m.distanciaM, CORTES_DISTANCIA)];
  if (capa === "nse") return m.nse ? COLOR_NSE[m.nse] : SIN_DATO;
  return m.habHa != null ? PALETA_DENSIDAD[claseDe(m.habHa, CORTES_DENSIDAD)] : SIN_DATO;
}

const tooltip = (m: ManzanaMedida) =>
  `<b>${fmt(m.distanciaM)} m</b> a la farmacia más cercana${m.borde ? " cargada" : ""}<br/>`
  + `${fmt(m.pob)} personas · ${fmt(m.hog)} hogares${m.habHa != null ? ` · ${fmt(m.habHa)} hab/ha` : ""}<br/>`
  + `<span style="color:#6b7280">Barrio NSE ${m.nse ?? "s/d"} (estimado)`
  + `${m.borde ? " · junto al límite: puede haber una al otro lado" : ""}</span>`;

const caja: React.CSSProperties = {
  position: "absolute", zIndex: 400, background: "rgba(253,252,250,0.95)", border: `1px solid ${C.border}`,
  borderRadius: 8, boxShadow: "0 2px 8px rgba(0,0,0,0.08)", padding: "8px 10px",
};

function Encuadre({ medidas }: { medidas: ManzanaMedida[] }) {
  const map = useMap();
  useEffect(() => {
    if (medidas.length) map.fitBounds(L.latLngBounds(medidas.map((m) => [m.centro.lat, m.centro.lon])), { padding: [10, 10] });
  }, [medidas, map]);
  return null;
}

function IrABarrio({ barrio }: { barrio: Barrio | null }) {
  const map = useMap();
  useEffect(() => { if (barrio) map.flyTo([barrio.centro.lat, barrio.centro.lon], 15.5, { duration: 0.8 }); }, [barrio, map]);
  return null;
}

function Leyenda({ capa, movil }: { capa: CapaDemo; movil: boolean }) {
  const { paleta, marcas, texto } = {
    distancia: { paleta: PALETA_DISTANCIA, marcas: ["0", ...CORTES_DISTANCIA.map(String), "+"], texto: "Metros en línea recta desde cada manzana" },
    nse: { paleta: GRUPOS_NSE.map((g) => COLOR_NSE[g]), marcas: GRUPOS_NSE as string[], texto: "Grupo mayoritario de la unidad vecinal, estimado" },
    densidad: { paleta: PALETA_DENSIDAD, marcas: ["0", ...CORTES_DENSIDAD.map(String), "+"], texto: "Habitantes por hectárea de manzana" },
  }[capa];
  return (
    <div style={{ ...caja, left: 10, bottom: 10, width: 230 }}>
      <div style={{ fontSize: 10.5, color: C.text2, lineHeight: 1.35, marginBottom: 5 }}>{texto}</div>
      <div style={{ display: "flex", height: 8, borderRadius: 3, overflow: "hidden" }}>
        {paleta.map((c) => <div key={c} style={{ flex: 1, background: c }} />)}
      </div>
      <div className="num" style={{ display: "flex", justifyContent: capa === "nse" ? "space-around" : "space-between", fontSize: 9, color: C.text3, marginTop: 2 }}>
        {marcas.map((m) => <span key={m}>{m}</span>)}
      </div>
      {movil && <div style={{ fontSize: 10, color: C.text3, marginTop: 5 }}>Mueve el mapa con dos dedos</div>}
    </div>
  );
}

interface Props { manzanas: Manzanas; medidas: ManzanaMedida[]; farmacias: Farmacia[]; barrio: Barrio | null; clave: string }

export default function MapaDemografia({ manzanas, medidas, farmacias, barrio, clave }: Props) {
  const [capa, setCapa] = useState<CapaDemo>("distancia");
  const movil = useEsMovil(); // un dedo recorre la página, dos mueven el mapa
  const [verFarmacias, setVerFarmacias] = useState(true);
  const porId = useMemo(() => new Map(medidas.map((m) => [m.id, m])), [medidas]);
  const geo = useMemo(() => ({
    type: "FeatureCollection", features: manzanas.features.filter((f) => porId.has(f.properties.id)),
  }) as FeatureCollection<Polygon | MultiPolygon, { id: string }>, [manzanas, porId]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <MapContainer center={[-33.4489, -70.6693]} zoom={12} zoomSnap={0.25} dragging={!movil} zoomControl={false} attributionControl={false} preferCanvas style={{ width: "100%", height: "100%" }}>
        <TileLayer url={TILES.claro.url} maxZoom={19} maxNativeZoom={TILES.claro.maxNativeZoom} />
        <Encuadre medidas={medidas} />
        <GeoJSON key={`${clave}-${capa}-${barrio?.uv ?? ""}-${geo.features.length}`} data={geo}
          eventHandlers={{ add: (e) => (e.target as L.GeoJSON).bringToBack() }}
          style={(f) => {
            const m = porId.get(f!.properties.id)!;
            const elegido = barrio != null && m.uv === barrio.uv;
            return { fillColor: color(m, capa), fillOpacity: barrio && !elegido ? 0.35 : 0.85, color: elegido ? C.text : "#ffffff", weight: elegido ? 1.4 : 0.4 };
          }}
          onEachFeature={(f, l) => { l.bindTooltip(tooltip(porId.get(f.properties.id)!), { sticky: true, direction: "top" }); }} />
        {verFarmacias && farmacias.map((f) => (
          <CircleMarker key={f.id} center={[f.lat, f.lon]} radius={2.8} pathOptions={{ color: "#fff", weight: 0.8, fillColor: "#0B1A2E", fillOpacity: 1 }}>
            <Tooltip direction="top">{f.nombre}</Tooltip>
          </CircleMarker>
        ))}
        <IrABarrio barrio={barrio} />
      </MapContainer>
      <div style={{ ...caja, top: 10, left: 10 }}>
        {CAPAS.map(({ id, label }) => (
          <label key={id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.text, padding: "2px 0", cursor: "pointer" }}>
            <input type="radio" name="capa-demografia" checked={capa === id} onChange={() => setCapa(id)} /> {label}
          </label>
        ))}
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.text, marginTop: 4, paddingTop: 5, borderTop: `1px solid ${C.border}`, cursor: "pointer" }}>
          <input type="checkbox" checked={verFarmacias} onChange={(e) => setVerFarmacias(e.target.checked)} /> Farmacias
        </label>
      </div>
      <Leyenda capa={capa} movil={movil} />
    </div>
  );
}
