import { useEffect, useState } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import { MarcaCanvas, ZOOM_LOGOS, radioMarca, type Forma, type ModoMarca } from "../utils/marcasMapa";

export interface Aspecto {
  colorMarca: string;
  forma: Forma;
  logo?: string;
  icono?: string;
  fondoIcono?: string;
  atenuada?: boolean;
  /** Punto chico (independientes): no compite como red. */
  punto?: boolean;
}

interface Props<T> {
  puntos: T[];
  aspecto: (p: T) => Aspecto;
  popup?: (p: T) => string;
  /** false: siempre formas/íconos, nunca logos. */
  logos: boolean;
  /** Entorno: se dibuja debajo de las farmacias aunque se encienda después. */
  alFondo?: boolean;
  /** Zoom desde el que hay logos (por defecto ZOOM_LOGOS). */
  zoomLogos?: number;
  /** Radio del logo en px bajo ZOOM_LOGOS: un mapa chico usa logos chicos de lejos. */
  radioLogo?: number;
}

/** Puntos en el canvas del mapa: formas lejos, logos desde ZOOM_LOGOS. */
export default function CapaMarcas<T extends { lat: number; lon: number }>({
  puntos, aspecto, popup, logos, alFondo, zoomLogos = ZOOM_LOGOS, radioLogo,
}: Props<T>) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const modo: ModoMarca = logos && zoom >= zoomLogos ? "logo" : "forma";

  useEffect(() => {
    const grupo = L.layerGroup();
    for (const p of puntos) {
      const a = aspecto(p);
      const conImagen = modo === "logo" ? !!(a.logo ?? a.icono) : !!a.icono;
      const m = new MarcaCanvas([p.lat, p.lon], {
        ...a,
        modo,
        radius: modo === "logo" && conImagen && radioLogo && !a.punto && zoom < ZOOM_LOGOS
          ? radioLogo : radioMarca(modo, !!a.punto, conImagen),
        // El clic se mide con el radio; un poco más de margen para el dedo.
        weight: 0, fill: true, bubblingMouseEvents: false,
      });
      if (popup) m.bindPopup(() => popup(p), { maxWidth: 270, minWidth: 220 });
      m.addTo(grupo);
    }
    grupo.addTo(map);
    if (alFondo) grupo.eachLayer((l) => (l as L.CircleMarker).bringToBack());
    return () => { map.removeLayer(grupo); };
  // El zoom solo cambia algo al cruzar ZOOM_LOGOS: el grupo no se rehace en cada zoom.
  }, [map, puntos, aspecto, popup, modo, alFondo, radioLogo, zoom >= ZOOM_LOGOS]);

  return null;
}
