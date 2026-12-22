// Mapillary: fotos a nivel de calle con licencia abierta (CC-BY-SA), pensadas
// para usarse sobre mapas de terceros. A diferencia de Street View, sus
// términos permiten mostrarlas junto al mapa Leaflet con teselas de Esri.
//
// El token es de cliente (se crea gratis en mapillary.com/dashboard/developers)
// y viaja en el bundle a propósito: Mapillary lo trata como público. Sin token,
// la capa y el visor no aparecen y el popup queda con el link a Google.

export const TOKEN_MAPILLARY = import.meta.env.VITE_MAPILLARY_TOKEN as string | undefined;

/** Teselas vectoriales de cobertura: nativas hasta z14, Leaflet escala encima. */
export const URL_COBERTURA = "https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}";
export const ZOOM_NATIVO_COBERTURA = 14;

export interface ImagenCalle {
  id: string;
  lat: number;
  lon: number;
  /** Epoch en ms. */
  capturada: number;
  /** Rumbo de la cámara, grados desde el norte. */
  rumbo: number | null;
  panoramica: boolean;
}

interface RespuestaGraph {
  data?: Array<{
    id: string;
    captured_at: number;
    computed_geometry?: { coordinates: [number, number] };
    geometry?: { coordinates: [number, number] };
    computed_compass_angle?: number;
    compass_angle?: number;
    is_pano?: boolean;
  }>;
}

/** Distancia en metros (equirrectangular: de sobra a esta escala). */
export function distanciaM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/** Rumbo de `desde` hacia `hacia`, grados desde el norte (0-360). */
export function rumboHacia(desde: { lat: number; lon: number }, hacia: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const x = (hacia.lon - desde.lon) * Math.cos(((desde.lat + hacia.lat) / 2) * rad);
  const y = hacia.lat - desde.lat;
  return ((Math.atan2(x, y) / rad) + 360) % 360;
}

/** Radio dentro del que una foto todavía muestra la fachada del local. */
export const RADIO_FOTO_M = 60;
/** Cuánto pesa la antigüedad: un año de diferencia equivale a 15 m más lejos. */
const M_POR_AÑO = 15;
/** Una foto plana que no mira al local equivale a 40 m más lejos. */
const M_SI_NO_MIRA = 40;

/**
 * Elige, entre las fotos alrededor de un local, la que se muestra al abrir el
 * visor: la que minimiza distancia + castigo por antigüedad + castigo si es
 * una foto plana que no apunta al local (una panorámica mira a todos lados).
 * Devuelve null si ninguna cae dentro de `RADIO_FOTO_M`.
 */
export function elegirImagen(
  candidatas: ImagenCalle[],
  objetivo: { lat: number; lon: number },
): ImagenCalle | null {
  if (!candidatas.length) return null;
  const masNueva = Math.max(...candidatas.map((c) => c.capturada));
  let mejor: ImagenCalle | null = null;
  let mejorCosto = Infinity;
  for (const c of candidatas) {
    const d = distanciaM(c, objetivo);
    if (d > RADIO_FOTO_M) continue;
    const años = (masNueva - c.capturada) / (365.25 * 86_400_000);
    let costo = d + años * M_POR_AÑO;
    if (!c.panoramica && c.rumbo != null) {
      const desvio = Math.abs(((rumboHacia(c, objetivo) - c.rumbo + 540) % 360) - 180);
      if (desvio > 60) costo += M_SI_NO_MIRA;
    }
    if (costo < mejorCosto) { mejorCosto = costo; mejor = c; }
  }
  return mejor;
}

/** Fotos de Mapillary en un radio de `radioM` alrededor del punto. */
export async function buscarImagenes(
  punto: { lat: number; lon: number },
  radioM = 60,
  señal?: AbortSignal,
): Promise<ImagenCalle[]> {
  if (!TOKEN_MAPILLARY) return [];
  const dLat = radioM / 111_320;
  const dLon = dLat / Math.cos((punto.lat * Math.PI) / 180);
  const bbox = [punto.lon - dLon, punto.lat - dLat, punto.lon + dLon, punto.lat + dLat]
    .map((v) => v.toFixed(6)).join(",");
  const campos = "id,captured_at,computed_geometry,geometry,computed_compass_angle,compass_angle,is_pano";
  // El tope es el máximo de la API. Mapillary corta la lista sin orden: con
  // 100, en Tobalaba 4507 (1.504 fotos a 60 m) cada consulta traía otra
  // muestra, y en Ricardo Lyon 3154 se perdía la foto a 7 m y quedaba una a 29.
  const r = await fetch(
    `https://graph.mapillary.com/images?access_token=${TOKEN_MAPILLARY}&bbox=${bbox}&fields=${campos}&limit=2000`,
    { signal: señal },
  );
  if (!r.ok) throw new Error(`Mapillary respondió ${r.status}`);
  const j = (await r.json()) as RespuestaGraph;
  return (j.data ?? []).flatMap((d) => {
    const c = d.computed_geometry?.coordinates ?? d.geometry?.coordinates;
    if (!c) return [];
    return [{
      id: d.id,
      lon: c[0],
      lat: c[1],
      capturada: d.captured_at,
      rumbo: d.computed_compass_angle ?? d.compass_angle ?? null,
      panoramica: !!d.is_pano,
    }];
  });
}
