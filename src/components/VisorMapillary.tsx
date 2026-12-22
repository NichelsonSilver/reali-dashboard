// Visor de fotos a nivel de calle (MapillaryJS) en un panel sobre el mapa.
// La librería pesa ~1 MB: se importa recién al abrir el visor la primera vez,
// así el mapa no la baja si nadie la usa.

import { useEffect, useRef, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import type { Viewer } from "mapillary-js";
import {
  TOKEN_MAPILLARY, RADIO_FOTO_M, buscarImagenes, elegirImagen, distanciaM, rumboHacia,
} from "../utils/mapillary";
import { COLOR_MAPILLARY } from "./CapaCoberturaMapillary";

export interface ObjetivoVisor {
  lat: number;
  lon: number;
  /** Nombre del local; sin él, el objetivo es un clic en la cobertura. */
  titulo?: string;
}

export interface PosicionCamara { lat: number; lon: number; rumbo: number | null }

interface Props {
  objetivo: ObjetivoVisor;
  onCerrar: () => void;
  onCamara: (c: PosicionCamara | null) => void;
}

type Estado =
  | { tipo: "buscando" }
  | { tipo: "sin_foto" }
  | { tipo: "error"; msg: string }
  | { tipo: "ok"; id: string; capturada: number; distancia: number };

const C = { bg: "#FDFCFA", border: "#E3DFD3", text: "#0B1A2E", text3: "#5D6880", accentText: "#9A6206" };

const fmtFecha = (ms: number) =>
  new Date(ms).toLocaleDateString("es-CL", { month: "short", year: "numeric" });

export default function VisorMapillary({ objetivo, onCerrar, onCamara }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const visor = useRef<Viewer | null>(null);
  const [estado, setEstado] = useState<Estado>({ tipo: "buscando" });
  const onCamaraRef = useRef(onCamara);
  onCamaraRef.current = onCamara;

  // Un solo Viewer por apertura del panel; se destruye al cerrarlo.
  useEffect(() => () => {
    visor.current?.remove();
    visor.current = null;
    onCamaraRef.current(null);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    setEstado({ tipo: "buscando" });
    (async () => {
      try {
        // Un clic en la cobertura cae sobre la línea: basta un radio corto.
        const radio = objetivo.titulo ? RADIO_FOTO_M : 30;
        const candidatas = await buscarImagenes(objetivo, radio, ctrl.signal);
        const img = objetivo.titulo
          ? elegirImagen(candidatas, objetivo)
          : candidatas.sort((a, b) => distanciaM(a, objetivo) - distanciaM(b, objetivo))[0] ?? null;
        if (ctrl.signal.aborted) return;
        if (!img) { setEstado({ tipo: "sin_foto" }); onCamaraRef.current(null); return; }

        if (!visor.current) {
          const [{ Viewer }] = await Promise.all([
            import("mapillary-js"),
            import("mapillary-js/dist/mapillary.css"),
          ]);
          if (ctrl.signal.aborted || !contenedor.current) return;
          const v = new Viewer({
            accessToken: TOKEN_MAPILLARY,
            container: contenedor.current,
            imageId: img.id,
            component: { cover: false },
          });
          v.on("image", (e) => {
            const im = e.image;
            if (!im) return;
            setEstado((s) => s.tipo === "ok" ? { ...s, id: im.id, capturada: im.capturedAt } : s);
            onCamaraRef.current({ lat: im.lngLat.lat, lon: im.lngLat.lng, rumbo: im.computedCompassAngle ?? null });
          });
          v.on("bearing", (e) => {
            v.getPosition().then((p) => onCamaraRef.current({ lat: p.lat, lon: p.lng, rumbo: e.bearing }));
          });
          visor.current = v;
        } else {
          await visor.current.moveTo(img.id);
        }
        setEstado({ tipo: "ok", id: img.id, capturada: img.capturada, distancia: distanciaM(img, objetivo) });

        // En una panorámica se gira la vista hacia el local: el centro [0.5, 0.5]
        // mira en el rumbo de la cámara y x recorre los 360°.
        if (objetivo.titulo && img.panoramica && img.rumbo != null) {
          const giro = (rumboHacia(img, objetivo) - img.rumbo) / 360;
          visor.current.setCenter([(((0.5 + giro) % 1) + 1) % 1, 0.5]);
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setEstado({ tipo: "error", msg: e instanceof Error ? e.message : "Error" });
      }
    })();
    return () => ctrl.abort();
  }, [objetivo]);

  const googleUrl = `https://maps.google.com/maps?q=&layer=c&cbll=${objetivo.lat},${objetivo.lon}`;

  return (
    <div style={{
      position: "absolute", right: 12, bottom: 14, zIndex: 450,
      width: "min(440px, calc(100% - 24px))", background: C.bg,
      border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden",
      boxShadow: "0 6px 20px rgba(11,26,46,0.18)",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderBottom: `1px solid ${C.border}` }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: COLOR_MAPILLARY, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {objetivo.titulo ?? "Vista de calle"}
          </div>
          <div style={{ fontSize: 9.5, color: C.text3 }}>
            {estado.tipo === "ok"
              ? <>Foto de <span className="num">{fmtFecha(estado.capturada)}</span>
                  {objetivo.titulo && <> · a <span className="num">{Math.round(estado.distancia)}</span> m del punto</>}</>
              : estado.tipo === "buscando" ? "Buscando fotos cercanas…" : "Mapillary"}
          </div>
        </div>
        <button onClick={onCerrar} title="Cerrar"
          style={{ border: "none", background: "transparent", color: C.text3, fontSize: 16, cursor: "pointer", lineHeight: 1, padding: 2 }}>×</button>
      </div>

      <div style={{ position: "relative", height: 270, background: "#0B1A2E" }}>
        <div ref={contenedor} style={{ position: "absolute", inset: 0, visibility: estado.tipo === "ok" ? "visible" : "hidden" }} />
        {estado.tipo !== "ok" && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center", color: "#F4F1EA", fontSize: 11.5, lineHeight: 1.5 }}>
            {estado.tipo === "buscando" && "Cargando…"}
            {estado.tipo === "sin_foto" && <>
              Mapillary no tiene fotos a menos de {objetivo.titulo ? RADIO_FOTO_M : 30} m.<br />
              <a href={googleUrl} target="_blank" rel="noreferrer" style={{ color: "#F5A524" }}>Ver en Google Street View ↗</a>
            </>}
            {estado.tipo === "error" && <>No se pudo consultar Mapillary ({estado.msg}).</>}
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 10px", fontSize: 9.5, color: C.text3 }}>
        <span>Fotos de la comunidad Mapillary, CC-BY-SA. La fecha importa: la fachada pudo cambiar.</span>
        <a href={googleUrl} target="_blank" rel="noreferrer" style={{ color: C.accentText, whiteSpace: "nowrap" }}>Google ↗</a>
      </div>
    </div>
  );
}

/** Dónde está la cámara del visor y hacia dónde mira, dibujado en el mapa. */
export function MarcadorCamara({ camara }: { camara: PosicionCamara | null }) {
  const map = useMap();
  const marcador = useRef<L.Marker | null>(null);
  useEffect(() => {
    if (!camara) {
      if (marcador.current) { map.removeLayer(marcador.current); marcador.current = null; }
      return;
    }
    const html = `<div style="transform:rotate(${camara.rumbo ?? 0}deg);width:34px;height:34px">
      <svg width="34" height="34" viewBox="0 0 34 34">
        ${camara.rumbo != null ? `<path d="M17 17 L9 2 A16 16 0 0 1 25 2 Z" fill="${COLOR_MAPILLARY}" fill-opacity="0.45"/>` : ""}
        <circle cx="17" cy="17" r="5.5" fill="${COLOR_MAPILLARY}" stroke="#fff" stroke-width="2"/>
      </svg></div>`;
    const icono = L.divIcon({ html, className: "", iconSize: [34, 34], iconAnchor: [17, 17] });
    if (marcador.current) {
      marcador.current.setLatLng([camara.lat, camara.lon]).setIcon(icono);
    } else {
      marcador.current = L.marker([camara.lat, camara.lon], { icon: icono, interactive: false, zIndexOffset: 1000 }).addTo(map);
    }
  }, [map, camara]);
  useEffect(() => () => { marcador.current?.remove(); }, []);
  return null;
}
