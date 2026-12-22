// Capa de cobertura de Mapillary: dónde hay fotos a nivel de calle. Las
// teselas son vectoriales (MVT) y Leaflet no las lee solo: cada tesela se
// baja, se decodifica con @mapbox/vector-tile y se pinta en un canvas.
// Desde z6 dibuja las secuencias (los recorridos fotografiados) y desde z14
// también cada foto. Sobre z14 Leaflet escala la tesela nativa.

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { PbfReader } from "pbf";
import { VectorTile } from "@mapbox/vector-tile";
import { TOKEN_MAPILLARY, URL_COBERTURA, ZOOM_NATIVO_COBERTURA } from "../utils/mapillary";

export const COLOR_MAPILLARY = "#05CB63";

const CapaVectorial = L.GridLayer.extend({
  createTile(coords: L.Coords, done: L.DoneCallback) {
    const tam = this.getTileSize() as L.Point;
    const ratio = window.devicePixelRatio || 1;
    const canvas = document.createElement("canvas");
    canvas.width = tam.x * ratio;
    canvas.height = tam.y * ratio;
    const url = L.Util.template(URL_COBERTURA, coords) + `?access_token=${TOKEN_MAPILLARY}`;
    fetch(url)
      .then((r) => (r.ok && r.status !== 204 ? r.arrayBuffer() : null))
      .then((buf) => {
        if (buf) pintar(canvas, new VectorTile(new PbfReader(new Uint8Array(buf))), coords.z);
        done(undefined, canvas);
      })
      // Una tesela que falla queda vacía: no rompe la capa ni el mapa.
      .catch((e: Error) => done(e, canvas));
    return canvas;
  },
});

function pintar(canvas: HTMLCanvasElement, tesela: VectorTile, z: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.strokeStyle = COLOR_MAPILLARY;
  ctx.fillStyle = COLOR_MAPILLARY;
  ctx.lineCap = "round";
  const lado = canvas.width;

  const secuencias = tesela.layers.sequence;
  if (secuencias) {
    const k = lado / secuencias.extent;
    ctx.lineWidth = Math.max(1, (z >= 12 ? 2 : 1.2) * (window.devicePixelRatio || 1));
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    for (let i = 0; i < secuencias.length; i++) {
      for (const linea of secuencias.feature(i).loadGeometry()) {
        linea.forEach((p, j) => (j ? ctx.lineTo(p.x * k, p.y * k) : ctx.moveTo(p.x * k, p.y * k)));
      }
    }
    ctx.stroke();
  }

  // Lejos (z0-5) Mapillary solo trae "overview": un punto por zona con fotos.
  const puntos = tesela.layers.image ?? (secuencias ? undefined : tesela.layers.overview);
  if (puntos) {
    const k = lado / puntos.extent;
    const r = (tesela.layers.image ? 2.2 : 1.5) * (window.devicePixelRatio || 1);
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let i = 0; i < puntos.length; i++) {
      for (const anillo of puntos.feature(i).loadGeometry()) {
        for (const p of anillo) {
          ctx.moveTo(p.x * k + r, p.y * k);
          ctx.arc(p.x * k, p.y * k, r, 0, Math.PI * 2);
        }
      }
    }
    ctx.fill();
  }
}

interface Props {
  /** Clic en el mapa con la capa encendida: se abre la foto más cercana. */
  onClic: (lat: number, lon: number) => void;
}

export default function CapaCoberturaMapillary({ onClic }: Props) {
  const map = useMap();
  useEffect(() => {
    if (!TOKEN_MAPILLARY) return;
    const capa = new (CapaVectorial as unknown as new (o: L.GridLayerOptions) => L.GridLayer)({
      maxNativeZoom: ZOOM_NATIVO_COBERTURA,
      maxZoom: 19,
      zIndex: 5, // sobre el fondo, debajo de los marcadores (pane de overlays)
      attribution: '© <a href="https://www.mapillary.com" target="_blank" rel="noreferrer">Mapillary</a>, CC-BY-SA',
    }).addTo(map);
    const clic = (e: L.LeafletMouseEvent) => onClic(e.latlng.lat, e.latlng.lng);
    map.on("click", clic);
    map.getContainer().style.cursor = "crosshair";
    return () => {
      map.off("click", clic);
      map.removeLayer(capa);
      map.getContainer().style.cursor = "";
    };
  }, [map, onClic]);
  return null;
}
