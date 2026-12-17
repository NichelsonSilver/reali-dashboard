import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { CadenaFarmaceutica, Farmacia } from "../types";
import { COLORES_CADENA, TILES } from "../constants";
import type { ModoCalor, useCalorHex } from "../hooks/useCalorHex";
import { CLASES_SCORE } from "../utils/scoring";
import { FORMA_CADENA, esPunto, logoMarca } from "../utils/marcasMapa";
import CapaMarcas, { type Aspecto } from "./CapaMarcas";
import CapaCalor, { PALETA_DEMANDA, PALETA_PASO, PALETA_SCORE, pct } from "./CapaCalor";
import { useEsMovil } from "../hooks/useEsMovil";

// El mapa del resumen se lee de un vistazo: logos chicos desde el encuadre de
// comunas (zoom 11+). Con una capa de potencial encendida los locales pasan a
// formas: los logos taparían los hexágonos.
const ZOOM_LOGOS_RESUMEN = 11;
const aspectoResumen = (f: Farmacia): Aspecto => ({
  colorMarca: COLORES_CADENA[f.cadena] ?? "#64748b",
  forma: FORMA_CADENA[f.cadena] ?? "circulo",
  logo: logoMarca(f.cadena),
  atenuada: f.estado === "cerrada_temporal",
  punto: esPunto(f.cadena),
});
// Con los hexágonos encendidos, un punto chico: lo que se lee es la celda.
const aspectoPunto = (f: Farmacia): Aspecto => ({ ...aspectoResumen(f), punto: true });

const C = { border: "#E3DFD3", text: "#0B1A2E", text2: "#3E4A61", text3: "#5D6880", accent: "#F5A524" };
const caja: React.CSSProperties = {
  position: "absolute", zIndex: 400, background: "rgba(253,252,250,0.95)", border: `1px solid ${C.border}`,
  borderRadius: 8, boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
};

const CAPAS: { modo: ModoCalor; label: string }[] = [
  { modo: "score", label: "Score de apertura" },
  { modo: "demanda", label: "Demanda de farmacia" },
  { modo: "paso", label: "Vecinos o de paso" },
];

export interface Foco { lat: number; lon: number; etiqueta: string }

function Encuadre({ farmacias }: { farmacias: Farmacia[] }) {
  const map = useMap();
  useEffect(() => {
    if (farmacias.length === 0) return;
    const b = L.latLngBounds(farmacias.map((f) => [f.lat, f.lon] as [number, number]));
    if (b.isValid()) map.fitBounds(b, { padding: [12, 12], maxZoom: 14 });
  }, [farmacias, map]);
  return null;
}

function IrAFoco({ foco }: { foco: Foco | null }) {
  const map = useMap();
  useEffect(() => { if (foco) map.flyTo([foco.lat, foco.lon], 16, { duration: 0.8 }); }, [foco, map]);
  return null;
}

interface Props {
  puntos: Farmacia[];
  encuadre: Farmacia[];
  sinPunto: number;
  modo: ModoCalor | null;
  onModo: (m: ModoCalor | null) => void;
  cadena: CadenaFarmaceutica;
  calor: ReturnType<typeof useCalorHex>;
  clave: string;
  foco: Foco | null;
}

function Leyenda({ modo, cadena, calor }: Pick<Props, "cadena" | "calor"> & { modo: ModoCalor }) {
  const paleta = { score: PALETA_SCORE, demanda: PALETA_DEMANDA, paso: PALETA_PASO }[modo];
  const texto = {
    score: `Score 0-100 de abrir ${cadena === "Independiente" ? "una farmacia independiente" : `una ${cadena}`} en cada celda`,
    demanda: "Gasto en farmacia de cada celda, millones de $ al mes",
    paso: "Azul: sus vecinos compran afuera. Rojo: atrae gasto de gente de paso",
  }[modo];
  const cortes = {
    score: [...CLASES_SCORE.map((c) => String(c.desde)), "100"],
    demanda: ["0", ...calor.cortesDemanda.map((v) => String(Math.round(v / 1e6))), "+"],
    paso: ["dormitorio", ...calor.cortesPaso.map((v) => (v === 0 ? "0" : `${v > 0 ? "+" : "−"}${pct(Math.abs(v))}`)), "destino"],
  }[modo];
  return (
    <div style={{ ...caja, position: "static", padding: "8px 10px", width: 236 }}>
      <div style={{ fontSize: 10.5, color: C.text2, lineHeight: 1.35, marginBottom: 5 }}>{texto}</div>
      <div style={{ display: "flex", height: 8, borderRadius: 3, overflow: "hidden" }}>
        {paleta.map((c) => <div key={c} style={{ flex: 1, background: c }} />)}
      </div>
      <div className="num" style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.text3, marginTop: 2 }}>
        {cortes.map((c, i) => <span key={i}>{c}</span>)}
      </div>
    </div>
  );
}

export default function MapaResumen({ puntos, encuadre, sinPunto, modo, onModo, cadena, calor, clave, foco }: Props) {
  const [satelite, setSatelite] = useState(false);
  // En celular un dedo recorre la página y dos mueven el mapa: si no, el mapa atrapa el scroll.
  const movil = useEsMovil();
  const tile = satelite ? "satelite" : "claro";
  const estado = calor.faltaComuna && modo !== "demanda" ? "elige una comuna"
    : calor.error ? "error"
    : calor.cargando ? (calor.progreso ? `${calor.progreso.hechas}/${calor.progreso.total}` : "calculando…") : null;
  const conteo = useMemo(() => puntos.length.toLocaleString("es-CL"), [puntos]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <MapContainer center={[-33.4489, -70.6693]} zoom={11} style={{ width: "100%", height: "100%" }} zoomControl={false} zoomSnap={0.25} dragging={!movil} attributionControl={false} preferCanvas>
        <TileLayer key={tile} url={TILES[tile].url} maxZoom={19} maxNativeZoom={TILES[tile].maxNativeZoom} />
        <Encuadre farmacias={encuadre} />
        {modo && calor.geojson && (
          <CapaCalor modo={modo} cadena={cadena} geojson={calor.geojson} clave={clave} opacidad={satelite ? 0.45 : 0.75}
            cortesDemanda={calor.cortesDemanda} cortesPaso={calor.cortesPaso} />
        )}
        <CapaMarcas puntos={puntos} aspecto={modo ? aspectoPunto : aspectoResumen} logos={!modo} zoomLogos={ZOOM_LOGOS_RESUMEN} radioLogo={7} />
        {foco && (
          <CircleMarker key={`${foco.lat},${foco.lon}`} center={[foco.lat, foco.lon]} radius={16}
            pathOptions={{ color: C.text, weight: 3, fillColor: C.accent, fillOpacity: 0.25 }}>
            <Tooltip permanent direction="top" offset={[0, -14]}>{foco.etiqueta}</Tooltip>
          </CircleMarker>
        )}
        <IrAFoco foco={foco} />
      </MapContainer>

      <div style={{ ...caja, top: 10, left: 10, padding: "8px 10px" }}>
        {CAPAS.map(({ modo: m, label }) => (
          <label key={m} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: C.text2, cursor: "pointer", padding: "2px 0", fontWeight: modo === m ? 600 : 400 }}>
            <input type="checkbox" checked={modo === m} onChange={(e) => onModo(e.target.checked ? m : null)} />
            {label}
            {modo === m && estado && <span style={{ color: calor.error ? "#C13B3B" : C.text3, fontWeight: 400 }}>· {estado}</span>}
          </label>
        ))}
      </div>

      <div style={{ ...caja, top: 10, right: 10, padding: 3, display: "flex" }}>
        {([[false, "Mapa"], [true, "Satélite"]] as const).map(([v, lbl]) => (
          <button key={lbl} onClick={() => setSatelite(v)} aria-pressed={satelite === v}
            style={{ padding: "4px 10px", borderRadius: 5, border: "none", cursor: "pointer", fontSize: 11, fontWeight: satelite === v ? 700 : 500, background: satelite === v ? C.accent : "transparent", color: satelite === v ? C.text : C.text3 }}>
            {lbl}
          </button>
        ))}
      </div>

      {/* si no caben lado a lado, el conteo sube sobre la leyenda */}
      <div style={{ position: "absolute", zIndex: 400, left: 10, right: 10, bottom: 10, display: "flex", flexWrap: "wrap-reverse", justifyContent: "space-between", alignItems: "flex-start", gap: 6, pointerEvents: "none" }}>
      {modo && calor.geojson && <Leyenda modo={modo} cadena={cadena} calor={calor} />}
      <div style={{ ...caja, position: "static", marginLeft: "auto", padding: "3px 8px", fontSize: 10, fontWeight: 600, color: C.text2 }}>
        <span className="num">{conteo}</span> locales{sinPunto > 0 && ` · ${sinPunto} sin ubicación confiable`}{movil && " · mueve el mapa con dos dedos"}
      </div>
      </div>
    </div>
  );
}
