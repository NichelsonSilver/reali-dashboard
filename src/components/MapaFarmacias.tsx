import { useState, useMemo, useEffect, useRef } from "react";
import { MapContainer, TileLayer, GeoJSON, useMap } from "react-leaflet";
import type { Feature } from "geojson";
import L from "leaflet";
import { Bencinera, Farmacia, Ferreteria, Gimnasio, TiendaConveniencia, TiendaMascotas } from "../types";
import type { SucursalBancaria, Supermercado } from "../types";
import {
  COLORES_CADENA, ETIQUETA_SEGMENTO, LOGO_CADENA, EMAIL_REPORTES, TILES, type TileKey,
  COLORES_BANDERA, COLOR_BANDERA_OTRA, ETIQUETA_SEGMENTO_BENCINERA, ETIQUETA_FORMATO_BENCINERA,
  COLORES_CONVENIENCIA, ETIQUETA_FORMATO_CONVENIENCIA, MARCAS_CONVENIENCIA,
  COLORES_FERRETERIA, ETIQUETA_FORMATO_FERRETERIA, MARCAS_FERRETERIA,
  COLORES_MASCOTAS, MARCAS_MASCOTAS,
  COLORES_SUPERMERCADO, ETIQUETA_FORMATO_SUPERMERCADO, MARCAS_SUPERMERCADO,
  COLORES_GIMNASIO, MARCAS_GIMNASIO,
  COLORES_BANCO, ETIQUETA_FORMATO_BANCO, ETIQUETA_SEGMENTO_BANCO, MARCAS_BANCO,
} from "../constants";
import { useManzanasRM, type ManzanaProps } from "../hooks/useGeoCapas";
import { useBencineras, useConveniencia, useFerreterias, useGimnasios, useMascotas } from "../hooks/useCapasVerticales";
import { useBancos, useSupermercados } from "../hooks/useCapasVerticales";
import { dibujables } from "../utils/coordenadas";
import {
  colorParaValor, CORTES, PALETA, ETIQUETA_VARIABLE, type VariableCoropleta,
} from "../utils/coropleta";

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function mailtoReporte(f: Farmacia): string {
  const asunto = `Pin mal ubicado — ${f.nombre}`;
  const cuerpo =
`Hola,

El siguiente local parece tener coordenadas incorrectas:

ID: ${f.id}
Nombre: ${f.nombre}
Cadena: ${f.cadena}
Dirección declarada: ${f.direccion}
Comuna: ${f.comuna}, ${f.region}
Coordenadas actuales: ${f.lat}, ${f.lon}
Google Maps: https://www.google.com/maps?q=${f.lat},${f.lon}

Ubicación correcta / comentario:
(describa el problema o pegue la lat,lon correcta)

— Reportado desde REALI`;
  return `mailto:${EMAIL_REPORTES}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

function popupHTML(f: Farmacia, col: string): string {
  const svUrl = `https://maps.google.com/maps?q=&layer=c&cbll=${f.lat},${f.lon}`;
  const row = (lbl: string, val: string, color?: string) =>
    `<span class="lbl">${lbl}</span><span class="val"${color ? ` style="color:${color}"` : ""}>${escapeHtml(val)}</span>`;
  return `<div class="fpopup">
    <h4>${escapeHtml(f.nombre)}</h4>
    <div class="addr">${escapeHtml(f.direccion)}</div>
    ${f.estado === "cerrada_temporal"
      ? `<div class="addr" style="color:#C13B3B;font-weight:600">Cerrada temporalmente${f.cerrada_desde ? ` desde ${escapeHtml(f.cerrada_desde)}` : ""} · se confirma como cierre a los 3 meses</div>`
      : ""}
    <div class="grid2">
      ${row("Cadena", f.cadena, col)}
      ${row("Comuna", f.comuna)}
      ${row("Región", f.region)}
      ${row("Segmento", ETIQUETA_SEGMENTO[f.tipo] ?? f.tipo)}
      ${f.formato === "perfumeria" ? row("Formato", "Perfumería") : ""}
      ${f.modalidad ? row("Modalidad", f.modalidad) : ""}
      ${f.horario ? row("Horario", f.horario) : ""}
      ${f.telefono ? row("Teléfono", f.telefono) : ""}
    </div>
    <a href="${svUrl}" target="_blank" rel="noreferrer" class="sv">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="5" r="2"/><path d="M12 7v6"/><path d="M8 11l4 2 4-2"/><path d="M6 20c1.5-1.5 6-2 6-2s4.5.5 6 2"/>
      </svg>
      Ver en Street View
    </a>
    <a href="${mailtoReporte(f)}" class="rep" title="Abre tu cliente de correo con el reporte prearmado">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
      Reportar ubicación incorrecta
    </a>
  </div>`;
}

function FarmaciasLayer({ farmacias, logosOn }: { farmacias: Farmacia[]; logosOn: boolean }) {
  const map = useMap();

  useEffect(() => {
    const group = L.layerGroup();

    for (const f of farmacias) {
      const col = COLORES_CADENA[f.cadena] ?? "#64748b";
      // Cerrada temporal: se dibuja atenuada y punteada, no desaparece.
      const temporal = f.estado === "cerrada_temporal";
      let layer: L.Layer;

      if (logosOn) {
        const logo = LOGO_CADENA[f.cadena];
        const html = logo
          ? `<div class="farm-icon" style="border-color:${col}${temporal ? ";opacity:.4;border-style:dashed" : ""}"><img src="${logo}" alt=""/></div>`
          : `<div class="farm-icon" style="border-color:${col};background:${col}${temporal ? ";opacity:.4" : ""}"><div class="farm-dot" style="background:${col};border-color:#fff"></div></div>`;
        const icon = L.divIcon({
          html, className: "", iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -13],
        });
        layer = L.marker([f.lat, f.lon], { icon });
      } else {
        layer = L.circleMarker([f.lat, f.lon], {
          radius: 7, color: temporal ? col : "rgba(255,255,255,0.8)", weight: 1.5,
          fillColor: col, fillOpacity: temporal ? 0.25 : 0.9,
          dashArray: temporal ? "2 3" : undefined,
        });
      }

      layer.bindPopup(popupHTML(f, col), { maxWidth: 270, minWidth: 220 }).addTo(group);
    }

    group.addTo(map);
    return () => { map.removeLayer(group); };
  }, [map, farmacias, logosOn]);

  return null;
}

// ── Capas de otros verticales ────────────────────────────────────────────────
// Forma propia por vertical para que no se confundan con las farmacias (círculos)
// aunque compartan color: estación = cuadrado, tienda de conveniencia = rombo,
// ferretería = triángulo, tienda de mascotas = pentágono, gimnasio = estrella,
// supermercado = hexágono, banco = billete (rectángulo apaisado).

const COMBUSTIBLE: Record<string, string> = {
  DI: "Diésel", KE: "Kerosene", GLP: "GLP", GNC: "GNC",
};

function fila(lbl: string, val: string, color?: string) {
  return `<span class="lbl">${lbl}</span><span class="val"${color ? ` style="color:${color}"` : ""}>${escapeHtml(val)}</span>`;
}

function avisoTemporal(estado?: string, desde?: string) {
  return estado === "cerrada_temporal"
    ? `<div class="addr" style="color:#C13B3B;font-weight:600">Cerrada temporalmente${desde ? ` desde ${escapeHtml(desde)}` : ""} · se confirma como cierre a los 3 meses</div>`
    : "";
}

const colorBandera = (b: string) => COLORES_BANDERA[b] ?? COLOR_BANDERA_OTRA;

function popupBencinera(b: Bencinera, col: string): string {
  const combustibles = (b.combustibles ?? "").split("|").filter(Boolean)
    .map((c) => COMBUSTIBLE[c] ?? c).join(" · ");
  return `<div class="fpopup">
    <h4>${escapeHtml(b.nombre)}</h4>
    <div class="addr">${escapeHtml(b.direccion)}</div>
    ${avisoTemporal(b.estado, b.cerrada_desde)}
    <div class="grid2">
      ${fila("Bandera", b.cadena, col)}
      ${fila("Comuna", b.comuna)}
      ${fila("Segmento", ETIQUETA_SEGMENTO_BENCINERA[b.tipo] ?? b.tipo)}
      ${fila("Vende", ETIQUETA_FORMATO_BENCINERA[b.formato] ?? b.formato)}
      ${combustibles ? fila("Combustibles", combustibles) : ""}
      ${b.atencion ? fila("Atención", b.atencion.split("|").join(" · ")) : ""}
      ${b.electrolinera ? fila("Electrolinera", "Sí") : ""}
    </div>
    <div class="addr" style="margin-top:6px">Fuente: Bencina en Línea (CNE)</div>
  </div>`;
}

function popupConveniencia(t: TiendaConveniencia, col: string): string {
  // Un dato que no es del corte (Spid leído de un archivo) se dice en el popup.
  const fecha = t.fecha_dato ? t.fecha_dato.split("-").reverse().join("-") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(t.nombre)}</h4>
    <div class="addr">${escapeHtml(t.direccion)}</div>
    ${avisoTemporal(t.estado, t.cerrada_desde)}
    <div class="grid2">
      ${fila("Marca", t.cadena, col)}
      ${fila("Comuna", t.comuna)}
      ${fila("Formato", ETIQUETA_FORMATO_CONVENIENCIA[t.formato] ?? t.formato)}
      ${t.tipologia ? fila("Tipología", t.tipologia) : ""}
      ${t.servicios ? fila("Servicios", t.servicios.split("|").join(" · ")) : ""}
    </div>
    ${fecha ? `<div class="addr" style="margin-top:6px">Dato del buscador de la marca al ${fecha}</div>` : ""}
  </div>`;
}

function popupFerreteria(f: Ferreteria, col: string): string {
  const fecha = f.fecha_dato ? f.fecha_dato.split("-").reverse().join("-") : "";
  const sii = f.cadena === "Independiente";
  // El DOMICILIO de una sociedad chica suele ser la casa del dueño o el
  // contador: el punto ubica la empresa, no necesariamente el mesón.
  const domicilio = f.tipo_direccion === "DOMICILIO"
    ? `<div class="addr" style="color:#9A6206">Dirección tributaria de la sociedad: puede no ser el local</div>`
    : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(f.nombre)}</h4>
    <div class="addr">${escapeHtml(f.direccion)}</div>
    ${avisoTemporal(f.estado, f.cerrada_desde)}
    ${domicilio}
    <div class="grid2">
      ${fila("Marca", f.cadena, col)}
      ${fila("Comuna", f.comuna)}
      ${fila("Formato", ETIQUETA_FORMATO_FERRETERIA[f.formato] ?? f.formato)}
      ${f.rubros ? fila("Servicios", f.rubros.split("|").join(" · ")) : ""}
    </div>
    ${fecha ? `<div class="addr" style="margin-top:6px">${sii ? "Directorio SII" : "Dato del buscador de la marca"} al ${fecha}</div>` : ""}
  </div>`;
}

function popupMascotas(t: TiendaMascotas, col: string): string {
  const fecha = t.fecha_dato ? t.fecha_dato.split("-").reverse().join("-") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(t.nombre)}</h4>
    <div class="addr">${escapeHtml(t.direccion)}</div>
    ${avisoTemporal(t.estado, t.cerrada_desde)}
    <div class="grid2">
      ${fila("Marca", t.cadena, col)}
      ${fila("Comuna", t.comuna)}
      ${t.servicios ? fila("Servicios", t.servicios.split("|").join(" · ")) : ""}
    </div>
    ${fecha ? `<div class="addr" style="margin-top:6px">Dato del buscador de la marca al ${fecha}</div>` : ""}
  </div>`;
}

function popupGimnasio(g: Gimnasio, col: string): string {
  const fecha = g.fecha_dato ? g.fecha_dato.split("-").reverse().join("-") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(g.nombre)}</h4>
    <div class="addr">${escapeHtml(g.direccion)}</div>
    ${avisoTemporal(g.estado, g.cerrada_desde)}
    <div class="grid2">
      ${fila("Marca", g.cadena, col)}
      ${fila("Comuna", g.comuna)}
    </div>
    ${fecha ? `<div class="addr" style="margin-top:6px">Dato del buscador de la marca al ${fecha}</div>` : ""}
  </div>`;
}

function popupSupermercado(t: Supermercado, col: string): string {
  const fecha = t.fecha_dato ? t.fecha_dato.split("-").reverse().join("-") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(t.nombre)}</h4>
    <div class="addr">${escapeHtml(t.direccion)}</div>
    ${avisoTemporal(t.estado, t.cerrada_desde)}
    <div class="grid2">
      ${fila("Marca", t.cadena, col)}
      ${fila("Formato", ETIQUETA_FORMATO_SUPERMERCADO[t.formato] ?? t.formato)}
      ${fila("Comuna", t.comuna)}
      ${t.servicios ? fila("Servicios", t.servicios.split("|").join(" · ")) : ""}
    </div>
    ${t.fuente_punto === "google" ? `<div class="addr" style="margin-top:6px">Punto ubicado con Google: la marca no lo publica o publica el centro del pueblo</div>` : ""}
    ${fecha ? `<div class="addr" style="margin-top:6px">Dato del buscador de la marca al ${fecha}</div>` : ""}
  </div>`;
}

function popupBanco(s: SucursalBancaria, col: string): string {
  const fecha = s.fecha_dato ? s.fecha_dato.split("-").reverse().join("-") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(s.nombre)}</h4>
    <div class="addr">${escapeHtml(s.direccion)}</div>
    ${avisoTemporal(s.estado, s.cerrada_desde)}
    <div class="grid2">
      ${fila("Banco", s.cadena, col)}
      ${fila("Comuna", s.comuna)}
      ${fila("Segmento", ETIQUETA_SEGMENTO_BANCO[s.tipo] ?? s.tipo)}
      ${fila("Formato", ETIQUETA_FORMATO_BANCO[s.formato] ?? s.formato)}
    </div>
    <div class="addr" style="margin-top:6px">Directorio SII confirmado en Google Maps${fecha ? ` al ${fecha}` : ""} · conteo por comuna: CMF</div>
  </div>`;
}

type Forma = "cuadrado" | "rombo" | "triangulo" | "pentagono" | "estrella" | "hexagono" | "billete";

// Formas que se dibujan como polígono SVG de 13×12 px (las otras son un div).
const POLIGONO: Partial<Record<Forma, string>> = {
  triangulo: "6.5,1 12,11 1,11",
  pentagono: "6.5,0.8 12.2,4.9 10,11.4 3,11.4 0.8,4.9",
  hexagono: "3.6,0.8 9.4,0.8 12.4,6 9.4,11.2 3.6,11.2 0.6,6",
  billete: "0.8,2.8 12.2,2.8 12.2,9.2 0.8,9.2",
  estrella: "6.5,0.4 8.0,4.5 12.4,4.7 9.0,7.4 10.1,11.6 6.5,9.2 2.9,11.6 4.0,7.4 0.6,4.7 5.0,4.5",
};

function marcaForma(col: string, forma: Forma, temporal: boolean) {
  const puntos = POLIGONO[forma];
  if (puntos) {
    const relleno = temporal
      ? `fill="none" stroke="${col}" stroke-width="1.5" stroke-dasharray="2 1.5"`
      : `fill="${col}" stroke="#fff" stroke-width="1.5"`;
    return L.divIcon({
      html: `<svg width="13" height="12" viewBox="0 0 13 12" style="overflow:visible;filter:drop-shadow(0 0 0.5px rgba(0,0,0,.5))"><polygon points="${puntos}" ${relleno} stroke-linejoin="round"/></svg>`,
      className: "", iconSize: [13, 12], iconAnchor: [6.5, 7], popupAnchor: [0, -7],
    });
  }
  const giro = forma === "rombo" ? "transform:rotate(45deg);" : "";
  const relleno = temporal ? `border:1.5px dashed ${col};background:transparent` : `border:1.5px solid #fff;background:${col}`;
  return L.divIcon({
    html: `<div style="width:11px;height:11px;${giro}${relleno};box-shadow:0 0 0 0.5px rgba(0,0,0,.35)"></div>`,
    className: "", iconSize: [11, 11], iconAnchor: [5.5, 5.5], popupAnchor: [0, -6],
  });
}

function PuntosLayer<T extends { lat: number; lon: number; estado?: string }>({
  puntos, color, forma, popup,
}: {
  puntos: T[]; color: (p: T) => string; forma: Forma; popup: (p: T, col: string) => string;
}) {
  const map = useMap();
  useEffect(() => {
    const group = L.layerGroup();
    for (const p of puntos) {
      const col = color(p);
      L.marker([p.lat, p.lon], { icon: marcaForma(col, forma, p.estado === "cerrada_temporal") })
        .bindPopup(popup(p, col), { maxWidth: 270, minWidth: 220 })
        .addTo(group);
    }
    group.addTo(map);
    return () => { map.removeLayer(group); };
  }, [map, puntos, color, forma, popup]);
  return null;
}

const colorTienda = (t: TiendaConveniencia) => COLORES_CONVENIENCIA[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorEstacion = (b: Bencinera) => colorBandera(b.cadena);
const colorFerreteria = (f: Ferreteria) => COLORES_FERRETERIA[f.cadena] ?? COLOR_BANDERA_OTRA;
const colorMascotas = (t: TiendaMascotas) => COLORES_MASCOTAS[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorGimnasio = (g: Gimnasio) => COLORES_GIMNASIO[g.cadena] ?? COLOR_BANDERA_OTRA;
const colorSupermercado = (t: Supermercado) => COLORES_SUPERMERCADO[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorBanco = (s: SucursalBancaria) => COLORES_BANCO[s.cadena] ?? COLOR_BANDERA_OTRA;

interface ResultadoBusqueda { lat: number; lon: number; display: string; }

function BuscadorEfecto({ resultado }: { resultado: ResultadoBusqueda | null }) {
  const map = useMap();
  useEffect(() => {
    if (!resultado) return;
    const { lat, lon, display } = resultado;
    map.flyTo([lat, lon], 16, { duration: 0.8 });
    const marker = L.marker([lat, lon], {
      icon: L.divIcon({
        html: `<div class="search-pin"></div>`,
        className: "", iconSize: [22, 22], iconAnchor: [11, 11],
      }),
    })
      .bindPopup(`<div class="fpopup"><h4>Dirección</h4><div class="addr">${display.replace(/</g, "&lt;")}</div></div>`, { maxWidth: 260 })
      .addTo(map)
      .openPopup();
    return () => { map.removeLayer(marker); };
  }, [map, resultado]);
  return null;
}

// Auto-centra el mapa en los datos visibles cada vez que cambia el filtrado.
// Salta el primer render para no desplazar el encuadre inicial.
function FitBounds({ farmacias }: { farmacias: Farmacia[] }) {
  const map = useMap();
  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return; }
    if (!farmacias.length) return;
    const b = L.latLngBounds(farmacias.map((f) => [f.lat, f.lon] as [number, number]));
    if (b.isValid()) map.fitBounds(b, { padding: [50, 50], maxZoom: 14 });
  }, [farmacias, map]);
  return null;
}

// Color determinista por nombre de comuna para la capa de comunas.
function hashColor(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return `hsl(${((h >>> 0) % 360)},52%,42%)`;
}

interface Props {
  farmacias: Farmacia[];
  /** Filtros geográficos del panel: se aplican también a las capas de otros verticales. */
  region?: string;
  comuna?: string;
  onComunaClick?: (c: string) => void;
}

function enZona<T extends { region: string; comuna: string }>(fs: T[], region?: string, comuna?: string) {
  return fs.filter((f) => (!region || f.region === region) && (!comuna || f.comuna === comuna));
}

const LEGEND_CADENAS = ["Cruz Verde","Salcobrand","Ahumada","Dr. Simi","Maicao","Knop"] as const;

// Tokens de marca REALI (diseño/paleta.md)
const C = {
  bg: "#F4F1EA", bgCard: "#FDFCFA", border: "#E3DFD3",
  text: "#0B1A2E", text2: "#3E4A61", text3: "#5D6880",
  accent: "#F5A524", accentText: "#9A6206",
};
const CTRL_BG = "rgba(253,252,250,0.95)";

export default function MapaFarmacias({ farmacias, region, comuna, onComunaClick }: Props) {
  const [tile, setTile] = useState<TileKey>("osm");
  const [farmaciasOn, setFarmaciasOn] = useState(true);
  const [bencinerasOn, setBencinerasOn] = useState(false);
  const [convOn, setConvOn] = useState(false);
  const [ferrOn, setFerrOn] = useState(false);
  const [mascOn, setMascOn] = useState(false);
  const [gymOn, setGymOn] = useState(false);
  const [superOn, setSuperOn] = useState(false);
  const [bancosOn, setBancosOn] = useState(false);
  const [manzanasOn, setManzanasOn] = useState(false);
  const [comunasOn, setComunasOn] = useState(false);
  const [logosOn, setLogosOn] = useState(false);
  const [variable, setVariable] = useState<VariableCoropleta>("pob");
  const [busqueda, setBusqueda] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [resultadoBusqueda, setResultadoBusqueda] = useState<ResultadoBusqueda | null>(null);

  // Ref para que los handlers del GeoJSON de comunas siempre llamen la versión fresca del callback.
  const onComunaClickRef = useRef(onComunaClick);
  onComunaClickRef.current = onComunaClick;

  async function buscarDireccion() {
    const q = busqueda.trim();
    if (!q) return;
    setBuscando(true); setErrorBusqueda(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=cl&limit=1&q=${encodeURIComponent(q)}`;
      const r = await fetch(url, { headers: { "Accept-Language": "es" } });
      const data = (await r.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (!data.length) {
        setErrorBusqueda("Sin resultados");
        setResultadoBusqueda(null);
      } else {
        setResultadoBusqueda({
          lat: parseFloat(data[0].lat),
          lon: parseFloat(data[0].lon),
          display: data[0].display_name,
        });
      }
    } catch (e) {
      setErrorBusqueda(e instanceof Error ? e.message : "Error");
    } finally {
      setBuscando(false);
    }
  }

  const bencineras = useBencineras(bencinerasOn);
  const conveniencia = useConveniencia(convOn);
  const ferreterias = useFerreterias(ferrOn);
  const mascotas = useMascotas(mascOn);
  const gimnasios = useGimnasios(gymOn);
  const supermercados = useSupermercados(superOn);
  const bancos = useBancos(bancosOn);
  // La capa cuenta todos los locales de la zona; dibuja los de punto confiable.
  const bencinerasZona = useMemo(
    () => enZona(bencineras.datos ?? [], region, comuna), [bencineras.datos, region, comuna]);
  const convZona = useMemo(
    () => enZona(conveniencia.datos ?? [], region, comuna), [conveniencia.datos, region, comuna]);
  const bencinerasMapa = useMemo(() => dibujables(bencinerasZona), [bencinerasZona]);
  const convMapa = useMemo(() => dibujables(convZona), [convZona]);
  const ferrZona = useMemo(
    () => enZona(ferreterias.datos ?? [], region, comuna), [ferreterias.datos, region, comuna]);
  const ferrMapa = useMemo(() => dibujables(ferrZona), [ferrZona]);
  const mascZona = useMemo(
    () => enZona(mascotas.datos ?? [], region, comuna), [mascotas.datos, region, comuna]);
  const mascMapa = useMemo(() => dibujables(mascZona), [mascZona]);
  const gymZona = useMemo(
    () => enZona(gimnasios.datos ?? [], region, comuna), [gimnasios.datos, region, comuna]);
  const gymMapa = useMemo(() => dibujables(gymZona), [gymZona]);
  const superZona = useMemo(
    () => enZona(supermercados.datos ?? [], region, comuna), [supermercados.datos, region, comuna]);
  const superMapa = useMemo(() => dibujables(superZona), [superZona]);
  const marcasSuperZona = useMemo(
    () => MARCAS_SUPERMERCADO.filter((m) => superMapa.some((t) => t.cadena === m)), [superMapa]);
  const bancosZona = useMemo(
    () => enZona(bancos.datos ?? [], region, comuna), [bancos.datos, region, comuna]);
  const bancosMapa = useMemo(() => dibujables(bancosZona), [bancosZona]);
  const marcasBancoZona = useMemo(
    () => MARCAS_BANCO.filter((m) => bancosMapa.some((s) => s.cadena === m)), [bancosMapa]);
  const sinPunto = (bencinerasOn ? bencinerasZona.length - bencinerasMapa.length : 0)
    + (convOn ? convZona.length - convMapa.length : 0)
    + (ferrOn ? ferrZona.length - ferrMapa.length : 0)
    + (mascOn ? mascZona.length - mascMapa.length : 0)
    + (gymOn ? gymZona.length - gymMapa.length : 0)
    + (superOn ? superZona.length - superMapa.length : 0)
    + (bancosOn ? bancosZona.length - bancosMapa.length : 0);
  // Banderas con color propio que hay en la zona, para la leyenda.
  const banderasZona = useMemo(
    () => Object.keys(COLORES_BANDERA).filter((b) => bencinerasMapa.some((e) => e.cadena === b)),
    [bencinerasMapa],
  );
  const hayOtraBandera = bencinerasMapa.some((e) => !(e.cadena in COLORES_BANDERA));
  const marcasZona = useMemo(
    () => MARCAS_CONVENIENCIA.filter((m) => convMapa.some((t) => t.cadena === m)), [convMapa]);
  const marcasFerrZona = useMemo(
    () => MARCAS_FERRETERIA.filter((m) => ferrMapa.some((f) => f.cadena === m)), [ferrMapa]);
  const marcasMascZona = useMemo(
    () => MARCAS_MASCOTAS.filter((m) => mascMapa.some((t) => t.cadena === m)), [mascMapa]);
  const marcasGymZona = useMemo(
    () => MARCAS_GIMNASIO.filter((m) => gymMapa.some((g) => g.cadena === m)), [gymMapa]);

  // Descarga manzanas cuando se activa cualquiera de las dos capas que lo necesita.
  const { data: manzanas, loading: loadingManz } = useManzanasRM(manzanasOn || comunasOn);

  const estiloManzana = useMemo(
    () => (feat?: Feature) => {
      const props = (feat?.properties ?? {}) as ManzanaProps;
      return {
        fillColor: colorParaValor(props[variable] ?? 0, variable),
        fillOpacity: 0.6,
        color: "#ffffff",
        weight: 0.2,
      };
    },
    [variable],
  );

  const estiloComunas = useMemo(
    () => (feat?: Feature) => {
      const p = (feat?.properties ?? {}) as ManzanaProps;
      const color = hashColor(p.comuna ?? "");
      return { fillColor: color, fillOpacity: 0.18, color, weight: 1.5 };
    },
    [],
  );

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <MapContainer
        center={[-33.4489, -70.6693]}
        zoom={11}
        style={{ width: "100%", height: "100%" }}
        preferCanvas
        zoomControl={false}
      >
        <TileLayer key={tile} url={TILES[tile].url} attribution={TILES[tile].attr} maxZoom={19} maxNativeZoom={TILES[tile].maxNativeZoom} />

        {/* Auto-centra el mapa al filtrar */}
        <FitBounds farmacias={farmacias} />

        {/* Capa comunas — colorea manzanas por nombre de comuna; clic filtra */}
        {comunasOn && manzanas && (
          <GeoJSON
            key="comunas"
            data={manzanas}
            style={estiloComunas}
            onEachFeature={(feat, layer) => {
              const p = feat.properties as ManzanaProps;
              layer.bindTooltip(
                `<b>${p.comuna}</b><br/><span style="font-size:10px;color:#6b7280">Clic para filtrar por esta comuna</span>`,
                { sticky: true, direction: "top" },
              );
              layer.on("click", () => { onComunaClickRef.current?.(p.comuna); });
            }}
          />
        )}

        {/* Coropleta manzanas (demografía) */}
        {manzanasOn && manzanas && (
          <GeoJSON
            key={`manz-${variable}`}
            data={manzanas}
            style={estiloManzana}
            onEachFeature={(feat, layer) => {
              const p = feat.properties as ManzanaProps;
              layer.bindTooltip(
                `<b>${p.comuna}</b><br/>Pob: ${p.pob.toLocaleString("es-CL")} · Viv: ${p.viv.toLocaleString("es-CL")} · Hog: ${p.hog.toLocaleString("es-CL")}`,
                { sticky: true, direction: "top" },
              );
            }}
          />
        )}

        {farmaciasOn && <FarmaciasLayer farmacias={farmacias} logosOn={logosOn} />}
        {bencinerasOn && (
          <PuntosLayer puntos={bencinerasMapa} color={colorEstacion} forma="cuadrado" popup={popupBencinera} />
        )}
        {convOn && (
          <PuntosLayer puntos={convMapa} color={colorTienda} forma="rombo" popup={popupConveniencia} />
        )}
        {ferrOn && (
          <PuntosLayer puntos={ferrMapa} color={colorFerreteria} forma="triangulo" popup={popupFerreteria} />
        )}
        {mascOn && (
          <PuntosLayer puntos={mascMapa} color={colorMascotas} forma="pentagono" popup={popupMascotas} />
        )}
        {gymOn && (
          <PuntosLayer puntos={gymMapa} color={colorGimnasio} forma="estrella" popup={popupGimnasio} />
        )}
        {superOn && (
          <PuntosLayer puntos={superMapa} color={colorSupermercado} forma="hexagono" popup={popupSupermercado} />
        )}
        {bancosOn && (
          <PuntosLayer puntos={bancosMapa} color={colorBanco} forma="billete" popup={popupBanco} />
        )}
        <BuscadorEfecto resultado={resultadoBusqueda} />
      </MapContainer>

      {/* Buscador de dirección */}
      <div style={{
        position: "absolute", top: 10, right: 12, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 8, padding: "4px 6px 4px 10px", display: "flex", alignItems: "center", gap: 6,
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)", backdropFilter: "blur(4px)",
        width: 280,
      }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#3E4A61" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
          <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          type="text"
          placeholder="Buscar dirección en Chile…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") buscarDireccion(); }}
          style={{ flex: 1, border: "none", outline: "none", fontSize: 11.5, color: C.text2, background: "transparent" }}
        />
        {busqueda && (
          <button
            onClick={() => { setBusqueda(""); setErrorBusqueda(null); setResultadoBusqueda(null); }}
            style={{ border: "none", background: "transparent", color: C.text3, cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1 }}
            title="Limpiar"
          >×</button>
        )}
        <button
          onClick={buscarDireccion}
          disabled={buscando || !busqueda.trim()}
          className="rl-hover"
          style={{ padding: "4px 10px", borderRadius: 4, border: "none", background: C.accent, color: C.text, fontSize: 10.5, fontWeight: 700, cursor: buscando ? "wait" : "pointer", opacity: buscando || !busqueda.trim() ? 0.5 : 1 }}
        >
          {buscando ? "…" : "Ir"}
        </button>
      </div>
      {errorBusqueda && (
        <div style={{
          position: "absolute", top: 46, right: 12, zIndex: 400,
          background: "#FBEDED", border: "1px solid rgba(193,59,59,0.35)", color: "#A32F2F",
          borderRadius: 6, padding: "3px 10px", fontSize: 10.5,
        }}>
          {errorBusqueda}
        </div>
      )}

      {/* Tile picker */}
      <div style={{
        position: "absolute", top: 10, left: 12, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 8, padding: "5px 7px", display: "flex", alignItems: "center", gap: 4,
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)", backdropFilter: "blur(4px)",
      }}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#3E4A61" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 2 7 12 12 22 7 12 2"/>
          <polyline points="2 17 12 22 22 17"/>
          <polyline points="2 12 12 17 22 12"/>
        </svg>
        {(["claro","oscuro","satelite","osm"] as TileKey[]).map((t) => (
          <button
            key={t}
            onClick={() => setTile(t)}
            style={{
              padding: "3px 10px", borderRadius: 4, fontSize: "10.5px", fontWeight: tile === t ? 700 : 500,
              cursor: "pointer", border: "none", transition: "all 0.12s",
              background: tile === t ? C.accent : "transparent",
              color: tile === t ? C.text : C.text3,
            }}
          >
            {{ claro: "Claro", oscuro: "Oscuro", satelite: "Satélite", osm: "OSM" }[t]}
          </button>
        ))}
      </div>

      {/* Panel de capas */}
      <div style={{
        position: "absolute", top: 54, left: 12, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 8, padding: "8px 10px", minWidth: 200,
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)", backdropFilter: "blur(4px)",
      }}>
        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>
          Capas
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={farmaciasOn} onChange={(e) => setFarmaciasOn(e.target.checked)} />
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: C.text3, flexShrink: 0 }} />
          Farmacias
        </label>

        {farmaciasOn && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4, marginLeft: 18 }}>
            <input type="checkbox" checked={logosOn} onChange={(e) => setLogosOn(e.target.checked)} />
            Logos de cadenas
          </label>
        )}

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={bencinerasOn} onChange={(e) => setBencinerasOn(e.target.checked)} />
          <span style={{ width: 9, height: 9, background: C.text3, flexShrink: 0 }} />
          Bencineras
          {bencineras.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {bencineras.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={convOn} onChange={(e) => setConvOn(e.target.checked)} />
          <span style={{ width: 8, height: 8, background: C.text3, transform: "rotate(45deg)", flexShrink: 0 }} />
          Tiendas de conveniencia
          {conveniencia.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {conveniencia.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={ferrOn} onChange={(e) => setFerrOn(e.target.checked)} />
          <svg width="10" height="9" viewBox="0 0 10 9" style={{ flexShrink: 0 }}><polygon points="5,0 10,9 0,9" fill={C.text3} /></svg>
          Ferreterías
          {ferreterias.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {ferreterias.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={mascOn} onChange={(e) => setMascOn(e.target.checked)} />
          <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="5,0 10,3.8 8.1,10 1.9,10 0,3.8" fill={C.text3} /></svg>
          Tiendas de mascotas
          {mascotas.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {mascotas.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={superOn} onChange={(e) => setSuperOn(e.target.checked)} />
          <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="2.5,0.7 7.5,0.7 10,5 7.5,9.3 2.5,9.3 0,5" fill={C.text3} /></svg>
          Supermercados
          {supermercados.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {supermercados.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={gymOn} onChange={(e) => setGymOn(e.target.checked)} />
          <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="5.0,0.3 6.2,3.6 9.8,3.8 7.0,5.9 7.9,9.3 5.0,7.4 2.1,9.3 3.0,5.9 0.2,3.8 3.8,3.6" fill={C.text3} /></svg>
          Gimnasios
          {gimnasios.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {gimnasios.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 8 }}>
          <input type="checkbox" checked={bancosOn} onChange={(e) => setBancosOn(e.target.checked)} />
          <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="0,2.5 10,2.5 10,7.5 0,7.5" fill={C.text3} /></svg>
          Sucursales bancarias
          {bancos.loading && <span style={{ color: C.text3 }}>· cargando…</span>}
          {bancos.error && <span style={{ color: "#C13B3B" }}>· error</span>}
        </label>

        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>
          Territorio
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={comunasOn} onChange={(e) => setComunasOn(e.target.checked)} />
          Comunas {loadingManz && comunasOn && <span style={{ color: C.text3 }}>· cargando…</span>}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4 }}>
          <input type="checkbox" checked={manzanasOn} onChange={(e) => setManzanasOn(e.target.checked)} />
          Manzanas censo 2024 {loadingManz && manzanasOn && <span style={{ color: C.text3 }}>· cargando…</span>}
        </label>

        {manzanasOn && (
          <div style={{ marginLeft: 18, marginBottom: 6 }}>
            <select
              value={variable}
              onChange={(e) => setVariable(e.target.value as VariableCoropleta)}
              style={{ fontSize: 11, padding: "2px 4px", border: `1px solid ${C.border}`, borderRadius: 4, background: C.bgCard, color: C.text2, width: "100%" }}
            >
              {(Object.keys(ETIQUETA_VARIABLE) as VariableCoropleta[]).map((k) => (
                <option key={k} value={k}>{ETIQUETA_VARIABLE[k]}</option>
              ))}
            </select>

            {/* Leyenda */}
            <div style={{ marginTop: 6 }}>
              <div style={{ display: "flex", height: 8, borderRadius: 3, overflow: "hidden" }}>
                {PALETA.map((c) => <div key={c} style={{ flex: 1, background: c }} />)}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.text3, marginTop: 2 }}>
                <span>0</span>
                {CORTES[variable].map((v, i) => <span key={i}>{v}</span>)}
                <span>+</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Count badge */}
      <div style={{
        position: "absolute", bottom: 14, left: 14, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 6, padding: "5px 12px", fontSize: 11, color: C.text2,
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
      }}>
        {[
          farmaciasOn && { n: farmacias.length, lbl: "farmacias" },
          bencinerasOn && bencineras.datos && { n: bencinerasZona.length, lbl: "bencineras" },
          convOn && conveniencia.datos && { n: convZona.length, lbl: "tiendas de conveniencia" },
          ferrOn && ferreterias.datos && { n: ferrZona.length, lbl: "ferreterías" },
          mascOn && mascotas.datos && { n: mascZona.length, lbl: "tiendas de mascotas" },
          gymOn && gimnasios.datos && { n: gymZona.length, lbl: "gimnasios" },
          superOn && supermercados.datos && { n: superZona.length, lbl: "supermercados" },
          bancosOn && bancos.datos && { n: bancosZona.length, lbl: "sucursales bancarias" },
        ].filter((x): x is { n: number; lbl: string } => !!x).map((x, i) => (
          <span key={x.lbl}>
            {i > 0 && " · "}
            <span className="num" style={{ color: C.accentText, fontWeight: 700 }}>{x.n}</span> {x.lbl}
          </span>
        ))}
        {!farmaciasOn && !bencinerasOn && !convOn && !ferrOn && !mascOn && !gymOn && !superOn && !bancosOn && <span>Sin capas de locales encendidas</span>}
        {sinPunto > 0 && (
          <div style={{ fontSize: 9.5, color: C.text3, marginTop: 2 }}>
            <span className="num">{sinPunto}</span> sin punto confiable: se cuentan, no se dibujan
          </div>
        )}
      </div>

      {/* Leyenda: una sección por capa de locales encendida */}
      {(farmaciasOn || (bencinerasOn && bencinerasMapa.length > 0) || (convOn && marcasZona.length > 0)
        || (ferrOn && marcasFerrZona.length > 0) || (mascOn && marcasMascZona.length > 0)
        || (gymOn && marcasGymZona.length > 0)
        || (superOn && marcasSuperZona.length > 0)
        || (bancosOn && marcasBancoZona.length > 0)) && (
      <div style={{
        position: "absolute", bottom: 14, right: 14, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 8, padding: "10px 12px",
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
      }}>
        {bancosOn && marcasBancoZona.length > 0 && (
          <div style={{ marginBottom: farmaciasOn || bencinerasOn || convOn || ferrOn || mascOn || gymOn || superOn ? 8 : 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Bancos</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {marcasBancoZona.map((m) => (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="0,2.5 10,2.5 10,7.5 0,7.5" fill={COLORES_BANCO[m]} /></svg>
                  <span style={{ fontSize: 10, color: C.text2 }}>{m}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {superOn && marcasSuperZona.length > 0 && (
          <div style={{ marginBottom: farmaciasOn || bencinerasOn || convOn || ferrOn || mascOn || gymOn ? 8 : 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Supermercados</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {marcasSuperZona.map((m) => (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="2.5,0.7 7.5,0.7 10,5 7.5,9.3 2.5,9.3 0,5" fill={COLORES_SUPERMERCADO[m]} /></svg>
                  <span style={{ fontSize: 10, color: C.text2 }}>{m}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {bencinerasOn && (banderasZona.length > 0 || hayOtraBandera) && (
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Bencineras</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {[...banderasZona, ...(hayOtraBandera ? ["Otras banderas"] : [])].map((b) => (
                <div key={b} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 9, height: 9, background: colorBandera(b), flexShrink: 0 }} />
                  <span style={{ fontSize: 10, color: C.text2 }}>{b}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {convOn && marcasZona.length > 0 && (
          <div style={{ marginBottom: farmaciasOn || (ferrOn && marcasFerrZona.length > 0) || (mascOn && marcasMascZona.length > 0) ? 8 : 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Conveniencia</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {marcasZona.map((m) => (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 8, height: 8, background: COLORES_CONVENIENCIA[m], transform: "rotate(45deg)", flexShrink: 0 }} />
                  <span style={{ fontSize: 10, color: C.text2 }}>{m}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {ferrOn && marcasFerrZona.length > 0 && (
          <div style={{ marginBottom: farmaciasOn || (mascOn && marcasMascZona.length > 0) ? 8 : 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Ferreterías</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {marcasFerrZona.map((m) => (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <svg width="10" height="9" viewBox="0 0 10 9" style={{ flexShrink: 0 }}><polygon points="5,0 10,9 0,9" fill={COLORES_FERRETERIA[m]} /></svg>
                  <span style={{ fontSize: 10, color: C.text2 }}>{m}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {mascOn && marcasMascZona.length > 0 && (
          <div style={{ marginBottom: farmaciasOn || (gymOn && marcasGymZona.length > 0) ? 8 : 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Mascotas</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {marcasMascZona.map((m) => (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="5,0 10,3.8 8.1,10 1.9,10 0,3.8" fill={COLORES_MASCOTAS[m]} /></svg>
                  <span style={{ fontSize: 10, color: C.text2 }}>{m}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {gymOn && marcasGymZona.length > 0 && (
          <div style={{ marginBottom: farmaciasOn ? 8 : 0 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Gimnasios</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {marcasGymZona.map((m) => (
                <div key={m} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <svg width="10" height="10" viewBox="0 0 10 10" style={{ flexShrink: 0 }}><polygon points="5.0,0.3 6.2,3.6 9.8,3.8 7.0,5.9 7.9,9.3 5.0,7.4 2.1,9.3 3.0,5.9 0.2,3.8 3.8,3.6" fill={COLORES_GIMNASIO[m]} /></svg>
                  <span style={{ fontSize: 10, color: C.text2 }}>{m}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {farmaciasOn && (<>
        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6 }}>Cadenas</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {LEGEND_CADENAS.map((c) => {
            const logo = LOGO_CADENA[c];
            const col = COLORES_CADENA[c];
            return (
              <div key={c} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {logo ? (
                  <span style={{ width: 16, height: 16, borderRadius: "50%", background: "#fff", border: `1.5px solid ${col}`, display: "inline-flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                    <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", padding: 1 }} />
                  </span>
                ) : (
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: col, flexShrink: 0 }} />
                )}
                <span style={{ fontSize: 10, color: C.text2 }}>{c}</span>
              </div>
            );
          })}
        </div>
        </>)}
      </div>
      )}
    </div>
  );
}
