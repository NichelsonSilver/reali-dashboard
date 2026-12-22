import { useState, useMemo, useEffect, useRef, useCallback, type CSSProperties } from "react";
import { MapContainer, TileLayer, GeoJSON, useMap } from "react-leaflet";
import type { Feature } from "geojson";
import L from "leaflet";
import { Bencinera, Farmacia, Ferreteria, Gimnasio, TiendaConveniencia, TiendaMascotas } from "../types";
import type { CadenaFarmaceutica, EstablecimientoSalud, SucursalBancaria, Supermercado, TiendaBelleza } from "../types";
import {
  COLORES_CADENA, ETIQUETA_SEGMENTO, EMAIL_REPORTES, TILES, type TileKey,
  COLORES_BANDERA, COLOR_BANDERA_OTRA, ETIQUETA_SEGMENTO_BENCINERA, ETIQUETA_FORMATO_BENCINERA,
  COLORES_CONVENIENCIA, ETIQUETA_FORMATO_CONVENIENCIA,
  COLORES_FERRETERIA, ETIQUETA_FORMATO_FERRETERIA,
  COLORES_MASCOTAS,
  COLORES_SUPERMERCADO, ETIQUETA_FORMATO_SUPERMERCADO, MARCAS_SUPERMERCADO_SII,
  COLORES_GIMNASIO,
  COLORES_BELLEZA, ETIQUETA_FORMATO_BELLEZA,
  COLORES_BANCO, ETIQUETA_FORMATO_BANCO, ETIQUETA_SEGMENTO_BANCO,
  COLORES_SALUD, ETIQUETA_FORMATO_SALUD, ETIQUETA_SISTEMA_SALUD, ETIQUETA_NIVEL_SALUD, FORMATOS_SALUD,
} from "../constants";
import { useManzanasRM, type ManzanaProps } from "../hooks/useGeoCapas";
import { useBencineras, useConveniencia, useFerreterias, useGimnasios, useMascotas } from "../hooks/useCapasVerticales";
import { useBancos, useBelleza, useSalud, useSupermercados } from "../hooks/useCapasVerticales";
import { dibujables } from "../utils/coordenadas";
import CapaMarcas, { type Aspecto } from "./CapaMarcas";
import {
  FORMA_CADENA, esPunto, logoMarca, iconoRubroUrl, TRAZOS_RUBRO, type IconoRubro,
} from "../utils/marcasMapa";
import {
  colorParaValor, CORTES, PALETA, ETIQUETA_VARIABLE, type VariableCoropleta,
} from "../utils/coropleta";
import { useCalorHex, type ModoCalor } from "../hooks/useCalorHex";
import CapaCalor, { PALETA_DEMANDA, PALETA_PASO, PALETA_SCORE, escapeHtml, fmtMM, pct } from "./CapaCalor";
import { CLASES_SCORE } from "../utils/scoring";
import { CADENA_CLIENTE, CADENAS_EVALUABLES, tieneRed } from "../constants";
import { TOKEN_MAPILLARY } from "../utils/mapillary";
import CapaCoberturaMapillary, { COLOR_MAPILLARY } from "./CapaCoberturaMapillary";
import VisorMapillary, { MarcadorCamara, type ObjetivoVisor, type PosicionCamara } from "./VisorMapillary";
import { esMovil } from "../hooks/useEsMovil";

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
    ${TOKEN_MAPILLARY
      ? `<button type="button" class="sv" data-visor-lat="${f.lat}" data-visor-lon="${f.lon}" data-visor-titulo="${escapeHtml(f.nombre)}">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="5" r="2"/><path d="M12 7v6"/><path d="M8 11l4 2 4-2"/><path d="M6 20c1.5-1.5 6-2 6-2s4.5.5 6 2"/>
      </svg>
      Ver la calle aquí
    </button>
    <a href="${svUrl}" target="_blank" rel="noreferrer" class="rep">o en Google Street View ↗</a>`
      : `<a href="${svUrl}" target="_blank" rel="noreferrer" class="sv">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="5" r="2"/><path d="M12 7v6"/><path d="M8 11l4 2 4-2"/><path d="M6 20c1.5-1.5 6-2 6-2s4.5.5 6 2"/>
      </svg>
      Ver en Street View
    </a>`}
    <a href="${mailtoReporte(f)}" class="rep" title="Abre tu cliente de correo con el reporte prearmado">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
      Reportar ubicación incorrecta
    </a>
  </div>`;
}

// Farmacias: forma de la cadena lejos, logo cerca. Estable a nivel de módulo
// para que la capa no se rehaga en cada render.
const aspectoFarmacia = (f: Farmacia): Aspecto => ({
  colorMarca: COLORES_CADENA[f.cadena] ?? "#64748b",
  forma: FORMA_CADENA[f.cadena] ?? "circulo",
  logo: logoMarca(f.cadena),
  atenuada: f.estado === "cerrada_temporal",
  punto: esPunto(f.cadena),
})
const popupFarmacia = (f: Farmacia) => popupHTML(f, COLORES_CADENA[f.cadena] ?? "#64748b");

// ── Entorno del local (capas de otros verticales) ────────────────────────────
// El color es de las farmacias: es la competencia, lo que se lee primero. El
// entorno (lo que genera tráfico alrededor de un local) va en un solo tono
// neutro y se distingue por la forma: estación = cuadrado, conveniencia =
// rombo, ferretería = triángulo, mascotas = pentágono, gimnasio = estrella,
// supermercado = hexágono, banco = billete. La marca va en el popup. Con
// colores por marca, ocho rubros encendidos sumaban ~30 colores y una
// leyenda más alta que el mapa.
const COLOR_ENTORNO = "#3E4A61";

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
    ${fecha ? `<div class="addr" style="margin-top:6px">${t.id.includes("-cne-")
      ? "La estación declara la tienda a la CNE; el buscador de la marca no la publica. Dato"
      : "Dato del buscador de la marca"} al ${fecha}</div>` : ""}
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
    ${MARCAS_SUPERMERCADO_SII.includes(t.cadena)
      ? `<div class="addr" style="margin-top:6px">La marca no publica sus locales: local del directorio SII, confirmado en Google Maps${fecha ? ` al ${fecha}` : ""}</div>`
      : `${t.fuente_punto === "google" ? `<div class="addr" style="margin-top:6px">Punto ubicado con Google: la marca no lo publica o publica el centro del pueblo</div>` : ""}
    ${fecha ? `<div class="addr" style="margin-top:6px">Dato del buscador de la marca al ${fecha}</div>` : ""}`}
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

function popupSalud(e: EstablecimientoSalud, col: string): string {
  const fecha = e.fecha_dato ? e.fecha_dato.split("-").reverse().join("-") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(e.nombre)}</h4>
    <div class="addr">${escapeHtml(e.direccion)}</div>
    ${avisoTemporal(e.estado, e.cerrada_desde)}
    <div class="grid2">
      ${fila("Tipo", ETIQUETA_FORMATO_SALUD[e.formato] ?? e.formato, col)}
      ${fila("Comuna", e.comuna)}
      ${fila("Sistema", ETIQUETA_SISTEMA_SALUD[e.tipo] ?? e.tipo)}
      ${fila("Depende de", e.cadena)}
      ${e.nivel ? fila("Nivel", ETIQUETA_NIVEL_SALUD[e.nivel] ?? e.nivel) : ""}
      ${e.urgencia ? fila("Urgencia", "Sí") : ""}
    </div>
    <div class="addr" style="margin-top:6px">Registro de establecimientos DEIS (MINSAL)${fecha ? ` al ${fecha}` : ""}</div>
  </div>`;
}

function popupBelleza(t: TiendaBelleza, col: string): string {
  const fecha = t.fecha_dato ? t.fecha_dato.split("-").reverse().join("-") : "";
  // Maicao cierra farmacias sin cerrar la tienda: el popup dice cuál de las dos es.
  const farmacia = t.cadena === "Maicao"
    ? fila("Farmacia", t.farmacia ? "Sí, vigente en MINSAL" : "No, solo tienda") : "";
  return `<div class="fpopup">
    <h4>${escapeHtml(t.nombre)}</h4>
    <div class="addr">${escapeHtml(t.direccion)}</div>
    ${avisoTemporal(t.estado, t.cerrada_desde)}
    <div class="grid2">
      ${fila("Marca", t.cadena, col)}
      ${fila("Comuna", t.comuna)}
      ${fila("Formato", ETIQUETA_FORMATO_BELLEZA[t.formato] ?? t.formato)}
      ${farmacia}
    </div>
    ${fecha ? `<div class="addr" style="margin-top:6px">Dato al ${fecha}</div>` : ""}
  </div>`;
}

/** El ícono del rubro en el panel. */
function IconoRubroSvg({ rubro }: { rubro: IconoRubro }) {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={COLOR_ENTORNO} strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}
      dangerouslySetInnerHTML={{ __html: TRAZOS_RUBRO[rubro] }} />
  );
}

type Rubro = "salud" | "super" | "bancos" | "conv" | "bencineras" | "gym" | "ferr" | "masc" | "belleza";

/** Orden del panel. `principal`: generadores de tráfico de una farmacia
 *  (a la vista); el resto queda plegado en "Más rubros". */
const RUBROS: { key: Rubro; label: string; icono: IconoRubro; principal: boolean }[] = [
  { key: "salud", label: "Establecimientos de salud", icono: "salud", principal: true },
  { key: "super", label: "Supermercados", icono: "supermercado", principal: true },
  { key: "bancos", label: "Sucursales bancarias", icono: "banco", principal: true },
  { key: "conv", label: "Tiendas de conveniencia", icono: "conveniencia", principal: true },
  { key: "belleza", label: "Belleza y cosmética", icono: "belleza", principal: false },
  { key: "bencineras", label: "Bencineras", icono: "bencinera", principal: false },
  { key: "gym", label: "Gimnasios", icono: "gimnasio", principal: false },
  { key: "ferr", label: "Ferreterías", icono: "ferreteria", principal: false },
  { key: "masc", label: "Tiendas de mascotas", icono: "mascotas", principal: false },
];

const colorTienda = (t: TiendaConveniencia) => COLORES_CONVENIENCIA[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorEstacion = (b: Bencinera) => colorBandera(b.cadena);
const colorFerreteria = (f: Ferreteria) => COLORES_FERRETERIA[f.cadena] ?? COLOR_BANDERA_OTRA;
const colorMascotas = (t: TiendaMascotas) => COLORES_MASCOTAS[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorGimnasio = (g: Gimnasio) => COLORES_GIMNASIO[g.cadena] ?? COLOR_BANDERA_OTRA;
const colorSupermercado = (t: Supermercado) => COLORES_SUPERMERCADO[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorBelleza = (t: TiendaBelleza) => COLORES_BELLEZA[t.cadena] ?? COLOR_BANDERA_OTRA;
const colorBanco = (s: SucursalBancaria) => COLORES_BANCO[s.cadena] ?? COLOR_BANDERA_OTRA;

// Entorno: lejos, el ícono del rubro sobre un disco neutro; cerca, el logo de
// la marca (o el ícono, si la marca no tiene logo todavía).
function aspectoEntorno<T extends { cadena: string; estado?: string }>(icono: IconoRubro, color: (p: T) => string) {
  const url = iconoRubroUrl(icono);
  return (p: T): Aspecto => ({
    colorMarca: color(p), forma: "circulo", icono: url, fondoIcono: COLOR_ENTORNO,
    logo: logoMarca(p.cadena), atenuada: p.estado === "cerrada_temporal",
  });
}
// Salud: el fondo del ícono dice la tipología (hospital, posta…), que pesa más
// para una farmacia que quién lo opera. No hay logos: no son marcas.
const colorSalud = (e: EstablecimientoSalud) => COLORES_SALUD[e.formato] ?? COLOR_BANDERA_OTRA;
const urlSalud = iconoRubroUrl("salud");
const aspectoSalud = (e: EstablecimientoSalud): Aspecto => ({
  colorMarca: colorSalud(e), forma: "circulo", icono: urlSalud, fondoIcono: colorSalud(e),
  atenuada: e.estado === "cerrada_temporal",
});

const ENTORNO = {
  bencineras: { aspecto: aspectoEntorno("bencinera", colorEstacion), popup: (b: Bencinera) => popupBencinera(b, colorEstacion(b)) },
  conv: { aspecto: aspectoEntorno("conveniencia", colorTienda), popup: (t: TiendaConveniencia) => popupConveniencia(t, colorTienda(t)) },
  ferr: { aspecto: aspectoEntorno("ferreteria", colorFerreteria), popup: (f: Ferreteria) => popupFerreteria(f, colorFerreteria(f)) },
  masc: { aspecto: aspectoEntorno("mascotas", colorMascotas), popup: (t: TiendaMascotas) => popupMascotas(t, colorMascotas(t)) },
  gym: { aspecto: aspectoEntorno("gimnasio", colorGimnasio), popup: (g: Gimnasio) => popupGimnasio(g, colorGimnasio(g)) },
  super: { aspecto: aspectoEntorno("supermercado", colorSupermercado), popup: (t: Supermercado) => popupSupermercado(t, colorSupermercado(t)) },
  belleza: { aspecto: aspectoEntorno("belleza", colorBelleza), popup: (t: TiendaBelleza) => popupBelleza(t, colorBelleza(t)) },
  bancos: { aspecto: aspectoEntorno("banco", colorBanco), popup: (b: SucursalBancaria) => popupBanco(b, colorBanco(b)) },
  salud: { aspecto: aspectoSalud, popup: (e: EstablecimientoSalud) => popupSalud(e, colorSalud(e)) },
};

interface ResultadoBusqueda { lat: number; lon: number; display: string; }

// Los popups son HTML de Leaflet, que corta la propagación del clic: el botón
// "Ver la calle aquí" se engancha al abrir cada popup.
function EnlacesVisor({ onAbrir }: { onAbrir: (o: ObjetivoVisor) => void }) {
  const map = useMap();
  useEffect(() => {
    const alAbrir = (e: L.PopupEvent) => {
      const el = e.popup.getElement()?.querySelector<HTMLElement>("[data-visor-lat]");
      if (!el) return;
      el.onclick = () => {
        onAbrir({
          lat: Number(el.dataset.visorLat),
          lon: Number(el.dataset.visorLon),
          titulo: el.dataset.visorTitulo,
        });
      };
    };
    map.on("popupopen", alAbrir);
    return () => { map.off("popupopen", alAbrir); };
  }, [map, onAbrir]);
  return null;
}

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
  /** Todas las farmacias de punto confiable, sin filtros: la competencia del score por celda. */
  competencia?: Farmacia[];
}

function enZona<T extends { region: string; comuna: string }>(fs: T[], region?: string, comuna?: string) {
  return fs.filter((f) => (!region || f.region === region) && (!comuna || f.comuna === comuna));
}


// Tokens de marca REALI (diseño/paleta.md)
const C = {
  bg: "#F4F1EA", bgCard: "#FDFCFA", border: "#E3DFD3",
  text: "#0B1A2E", text2: "#3E4A61", text3: "#5D6880",
  accent: "#F5A524", accentText: "#9A6206",
};
const CTRL_BG = "rgba(253,252,250,0.95)";

export default function MapaFarmacias({ farmacias, region, comuna, onComunaClick, competencia }: Props) {
  const [tile, setTile] = useState<TileKey>("osm");
  const [farmaciasOn, setFarmaciasOn] = useState(true);
  const [rubrosOn, setRubrosOn] = useState<ReadonlySet<Rubro>>(new Set());
  const [masRubros, setMasRubros] = useState(false);
  const [capasAbierto, setCapasAbierto] = useState(() => !esMovil());
  // Comunas, manzanas y las dos capas de calor pintan el fondo: una a la vez.
  const [territorio, setTerritorio] = useState<"ninguno" | "comunas" | "manzanas" | ModoCalor>("ninguno");
  const [logosOn, setLogosOn] = useState(true);
  const [variable, setVariable] = useState<VariableCoropleta>("pob");
  const [busqueda, setBusqueda] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [resultadoBusqueda, setResultadoBusqueda] = useState<ResultadoBusqueda | null>(null);
  // Fotos a nivel de calle (Mapillary): la capa de cobertura y el visor.
  const [coberturaOn, setCoberturaOn] = useState(false);
  const [objetivoVisor, setObjetivoVisor] = useState<ObjetivoVisor | null>(null);
  const [camara, setCamara] = useState<PosicionCamara | null>(null);
  const abrirVisor = useCallback((o: ObjetivoVisor) => setObjetivoVisor(o), []);
  const clicCobertura = useCallback((lat: number, lon: number) => setObjetivoVisor({ lat, lon }), []);
  const comunasOn = territorio === "comunas";
  const manzanasOn = territorio === "manzanas";
  const modoCalor: ModoCalor | null = territorio === "score" || territorio === "demanda" || territorio === "paso" ? territorio : null;
  const [cadenaCalor, setCadenaCalor] = useState<CadenaFarmaceutica>(CADENA_CLIENTE);
  const calor = useCalorHex(modoCalor, competencia ?? farmacias, cadenaCalor);
  const on = (r: Rubro) => rubrosOn.has(r);

  function alternarRubro(r: Rubro) {
    setRubrosOn((prev) => {
      const sig = new Set(prev);
      if (sig.has(r)) sig.delete(r); else sig.add(r);
      return sig;
    });
  }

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

  // Cada CSV se baja recién al encender su rubro.
  const bencineras = useBencineras(on("bencineras"));
  const conveniencia = useConveniencia(on("conv"));
  const ferreterias = useFerreterias(on("ferr"));
  const mascotas = useMascotas(on("masc"));
  const gimnasios = useGimnasios(on("gym"));
  const supermercados = useSupermercados(on("super"));
  const bancos = useBancos(on("bancos"));
  const salud = useSalud(on("salud"));
  const belleza = useBelleza(on("belleza"));

  // La capa cuenta todos los locales de la zona; dibuja los de punto confiable.
  const zona = useMemo(() => ({
    bencineras: enZona(bencineras.datos ?? [], region, comuna),
    conv: enZona(conveniencia.datos ?? [], region, comuna),
    ferr: enZona(ferreterias.datos ?? [], region, comuna),
    masc: enZona(mascotas.datos ?? [], region, comuna),
    gym: enZona(gimnasios.datos ?? [], region, comuna),
    super: enZona(supermercados.datos ?? [], region, comuna),
    bancos: enZona(bancos.datos ?? [], region, comuna),
    salud: enZona(salud.datos ?? [], region, comuna),
    belleza: enZona(belleza.datos ?? [], region, comuna),
  }), [bencineras.datos, conveniencia.datos, ferreterias.datos, mascotas.datos,
       gimnasios.datos, supermercados.datos, bancos.datos, salud.datos, belleza.datos, region, comuna]);
  const mapa = useMemo(() => ({
    bencineras: dibujables(zona.bencineras),
    conv: dibujables(zona.conv),
    ferr: dibujables(zona.ferr),
    masc: dibujables(zona.masc),
    gym: dibujables(zona.gym),
    super: dibujables(zona.super),
    bancos: dibujables(zona.bancos),
    salud: dibujables(zona.salud),
    belleza: dibujables(zona.belleza),
  }), [zona]);

  const estado: Record<Rubro, { loading: boolean; error: unknown; cargado: boolean }> = {
    bencineras: { loading: bencineras.loading, error: bencineras.error, cargado: !!bencineras.datos },
    conv: { loading: conveniencia.loading, error: conveniencia.error, cargado: !!conveniencia.datos },
    ferr: { loading: ferreterias.loading, error: ferreterias.error, cargado: !!ferreterias.datos },
    masc: { loading: mascotas.loading, error: mascotas.error, cargado: !!mascotas.datos },
    gym: { loading: gimnasios.loading, error: gimnasios.error, cargado: !!gimnasios.datos },
    super: { loading: supermercados.loading, error: supermercados.error, cargado: !!supermercados.datos },
    bancos: { loading: bancos.loading, error: bancos.error, cargado: !!bancos.datos },
    salud: { loading: salud.loading, error: salud.error, cargado: !!salud.datos },
    belleza: { loading: belleza.loading, error: belleza.error, cargado: !!belleza.datos },
  };

  const rubrosVisibles = RUBROS.filter((r) => on(r.key));
  const sinPunto = rubrosVisibles.reduce((n, r) => n + zona[r.key].length - mapa[r.key].length, 0);
  // "Más rubros" se abre solo si alguno de ellos está encendido.
  const mostrarSecundarios = masRubros || RUBROS.some((r) => !r.principal && on(r.key));

  // Descarga manzanas cuando se activa cualquiera de las dos capas que lo necesita.
  const { data: manzanas, loading: loadingManz } = useManzanasRM(comunasOn || manzanasOn);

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

  const titulo: CSSProperties = {
    fontSize: 9, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.text3, marginBottom: 6,
  };
  const filaPanel: CSSProperties = {
    display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: C.text2, cursor: "pointer", marginBottom: 4,
  };

  const filaRubro = (r: (typeof RUBROS)[number]) => (
    <label key={r.key} style={filaPanel}>
      <input type="checkbox" checked={on(r.key)} onChange={() => alternarRubro(r.key)} />
      <IconoRubroSvg rubro={r.icono} />
      {r.label}
      {estado[r.key].loading && <span style={{ color: C.text3 }}>· cargando…</span>}
      {!!estado[r.key].error && <span style={{ color: "#C13B3B" }}>· error</span>}
    </label>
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

        {/* Capas de calor por hexágono H3 (estimación) */}
        {modoCalor && calor.geojson && (
          <CapaCalor modo={modoCalor} cadena={cadenaCalor} geojson={calor.geojson}
            cortesDemanda={calor.cortesDemanda} cortesPaso={calor.cortesPaso} />
        )}

        {/* Entorno debajo (alFondo): las farmacias quedan encima aunque se enciendan después */}
        {on("salud") && <CapaMarcas puntos={mapa.salud} aspecto={ENTORNO.salud.aspecto} popup={ENTORNO.salud.popup} logos={logosOn} alFondo />}
        {on("bancos") && <CapaMarcas puntos={mapa.bancos} aspecto={ENTORNO.bancos.aspecto} popup={ENTORNO.bancos.popup} logos={logosOn} alFondo />}
        {on("super") && <CapaMarcas puntos={mapa.super} aspecto={ENTORNO.super.aspecto} popup={ENTORNO.super.popup} logos={logosOn} alFondo />}
        {on("conv") && <CapaMarcas puntos={mapa.conv} aspecto={ENTORNO.conv.aspecto} popup={ENTORNO.conv.popup} logos={logosOn} alFondo />}
        {on("bencineras") && <CapaMarcas puntos={mapa.bencineras} aspecto={ENTORNO.bencineras.aspecto} popup={ENTORNO.bencineras.popup} logos={logosOn} alFondo />}
        {on("gym") && <CapaMarcas puntos={mapa.gym} aspecto={ENTORNO.gym.aspecto} popup={ENTORNO.gym.popup} logos={logosOn} alFondo />}
        {on("ferr") && <CapaMarcas puntos={mapa.ferr} aspecto={ENTORNO.ferr.aspecto} popup={ENTORNO.ferr.popup} logos={logosOn} alFondo />}
        {on("masc") && <CapaMarcas puntos={mapa.masc} aspecto={ENTORNO.masc.aspecto} popup={ENTORNO.masc.popup} logos={logosOn} alFondo />}
        {on("belleza") && <CapaMarcas puntos={mapa.belleza} aspecto={ENTORNO.belleza.aspecto} popup={ENTORNO.belleza.popup} logos={logosOn} alFondo />}
        {farmaciasOn && <CapaMarcas puntos={farmacias} aspecto={aspectoFarmacia} popup={popupFarmacia} logos={logosOn} />}
        <BuscadorEfecto resultado={resultadoBusqueda} />
        {coberturaOn && <CapaCoberturaMapillary onClic={clicCobertura} />}
        <EnlacesVisor onAbrir={abrirVisor} />
        <MarcadorCamara camara={objetivoVisor ? camara : null} />
      </MapContainer>

      {objetivoVisor && (
        <VisorMapillary objetivo={objetivoVisor} onCerrar={() => setObjetivoVisor(null)} onCamara={setCamara} />
      )}

      {/* Buscador de dirección */}
      <div className="mapa-buscador" style={{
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
        <div className="mapa-buscador-error" style={{
          position: "absolute", top: 46, right: 12, zIndex: 400,
          background: "#FBEDED", border: "1px solid rgba(193,59,59,0.35)", color: "#A32F2F",
          borderRadius: 6, padding: "3px 10px", fontSize: 10.5,
        }}>
          {errorBusqueda}
        </div>
      )}

      {/* Tile picker */}
      <div className="mapa-fondo" style={{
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
      <div className="mapa-capas" style={{
        position: "absolute", top: 54, left: 12, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 8, padding: "8px 10px", minWidth: 200,
        maxHeight: "calc(100% - 110px)", overflowY: "auto",
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)", backdropFilter: "blur(4px)",
      }}>
        <button
          onClick={() => setCapasAbierto((v) => !v)}
          title={capasAbierto ? "Plegar capas" : "Mostrar capas"}
          style={{ ...titulo, display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", border: "none", background: "transparent", padding: 0, cursor: "pointer", marginBottom: capasAbierto ? 6 : 0 }}
        >
          <span>Capas{!capasAbierto && rubrosOn.size > 0 ? ` · ${rubrosOn.size + (farmaciasOn ? 1 : 0)} encendidas` : ""}</span>
          <span style={{ fontSize: 11 }}>{capasAbierto ? "−" : "+"}</span>
        </button>
        {capasAbierto && (<>
        <div style={titulo}>Mercado farmacéutico</div>

        <label style={filaPanel}>
          <input type="checkbox" checked={farmaciasOn} onChange={(e) => setFarmaciasOn(e.target.checked)} />
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: COLORES_CADENA["Cruz Verde"], flexShrink: 0 }} />
          Farmacias
        </label>

        {farmaciasOn && (
          <label style={{ ...filaPanel, marginLeft: 18 }}>
            <input type="checkbox" checked={logosOn} onChange={(e) => setLogosOn(e.target.checked)} />
            Logos al acercar
          </label>
        )}

        <div style={{ ...titulo, marginTop: 8, marginBottom: 2 }}>Entorno del local</div>
        <div style={{ fontSize: 9.5, color: C.text3, marginBottom: 6, maxWidth: 190, lineHeight: 1.3 }}>
          Lo que genera tráfico alrededor de una farmacia
        </div>
        {RUBROS.filter((r) => r.principal).map(filaRubro)}

        <button
          onClick={() => setMasRubros((v) => !v)}
          style={{ border: "none", background: "transparent", padding: 0, margin: "2px 0 6px", fontSize: 10.5, color: C.accentText, cursor: "pointer", fontWeight: 600 }}
        >
          {mostrarSecundarios ? "▾" : "▸"} Más rubros
        </button>
        {mostrarSecundarios && (
          <div style={{ marginLeft: 4 }}>
            {RUBROS.filter((r) => !r.principal).map(filaRubro)}
          </div>
        )}

        {TOKEN_MAPILLARY && (<>
          <div style={{ ...titulo, marginTop: 6 }}>Calle</div>
          <label style={filaPanel} title="Calles con fotos de Mapillary. Clic sobre una línea verde abre la foto">
            <input type="checkbox" checked={coberturaOn} onChange={(e) => setCoberturaOn(e.target.checked)} />
            <span style={{ width: 12, height: 3, borderRadius: 2, background: COLOR_MAPILLARY, flexShrink: 0 }} />
            Fotos de la calle
          </label>
          {coberturaOn && (
            <div style={{ fontSize: 9.5, color: C.text3, margin: "-2px 0 6px 18px", maxWidth: 180, lineHeight: 1.3 }}>
              Clic sobre una línea verde para ver la foto más cercana
            </div>
          )}
        </>)}

        <div style={{ ...titulo, marginTop: 6 }}>Territorio</div>

        {([["comunas", "Comunas"], ["manzanas", "Manzanas censo 2024"]] as const).map(([k, lbl]) => (
          <label key={k} style={filaPanel}>
            <input
              type="checkbox"
              checked={territorio === k}
              onChange={(e) => setTerritorio(e.target.checked ? k : "ninguno")}
            />
            {lbl} {loadingManz && territorio === k && <span style={{ color: C.text3 }}>· cargando…</span>}
          </label>
        ))}

        <div style={{ ...titulo, marginTop: 6, marginBottom: 2 }}>Potencial · estimación</div>
        {([["score", "Score de apertura"], ["demanda", "Demanda de farmacia"], ["paso", "Vecinos o de paso"]] as const).map(([k, lbl]) => (
          <label key={k} style={filaPanel}>
            <input
              type="checkbox"
              checked={territorio === k}
              onChange={(e) => setTerritorio(e.target.checked ? k : "ninguno")}
            />
            {lbl}
            {territorio === k && calor.cargando && (
              <span style={{ color: C.text3 }}>
                · {calor.progreso ? `${calor.progreso.hechas}/${calor.progreso.total}` : "cargando…"}
              </span>
            )}
            {territorio === k && calor.error && <span style={{ color: "#C13B3B" }}>· error</span>}
          </label>
        ))}

        {modoCalor && calor.geojson && (
          <div style={{ marginLeft: 18, marginBottom: 6, maxWidth: 200 }}>
            {modoCalor === "score" ? (<>
              <select
                value={cadenaCalor}
                onChange={(e) => setCadenaCalor(e.target.value as CadenaFarmaceutica)}
                title="Desde qué marca se evalúa: su red propia es la que se canibaliza; las demás, competencia"
                style={{ fontSize: 11, padding: "2px 4px", border: `1px solid ${C.border}`, borderRadius: 4, background: C.bgCard, color: C.text2, width: "100%", marginBottom: 5 }}
              >
                {CADENAS_EVALUABLES.map((c) => (
                  <option key={c} value={c}>{c === "Independiente" ? "Farmacia independiente" : c}</option>
                ))}
              </select>
              <div style={{ display: "flex", height: 8, borderRadius: 3, overflow: "hidden" }}>
                {PALETA_SCORE.map((c) => <div key={c} style={{ flex: 1, background: c }} />)}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.text3, marginTop: 2 }}>
                {CLASES_SCORE.map((c) => <span key={c.desde} className="num">{c.desde}</span>)}
                <span className="num">100</span>
              </div>
              <div style={{ fontSize: 9.5, color: C.text3, marginTop: 3, lineHeight: 1.3 }}>
                Score 0-100 de {tieneRed(cadenaCalor) ? `una ${cadenaCalor}` : "una farmacia independiente"} nueva en el centro de cada celda, con el motor de Evaluar Sitio.
                Bandas: {CLASES_SCORE.map((c) => c.clasificacion.toLowerCase()).join(" · ")}.
              </div>
            </>) : modoCalor === "paso" ? (<>
              <div style={{ display: "flex", height: 8, borderRadius: 3, overflow: "hidden" }}>
                {PALETA_PASO.map((c) => <div key={c} style={{ flex: 1, background: c }} />)}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.text3, marginTop: 2 }}>
                <span>dormitorio</span>
                {calor.cortesPaso.map((v, i) => <span key={i} className="num">{v === 0 ? "0" : `${v > 0 ? "+" : "−"}${pct(Math.abs(v))}`}</span>)}
                <span>destino</span>
              </div>
              <div style={{ fontSize: 9.5, color: C.text3, marginTop: 3, lineHeight: 1.3 }}>
                Quién compra en cada celda. Azul: sus vecinos gastan afuera. Rojo: atrae gasto de gente de paso.
                Sale de las subidas de transporte público de la tarde (DTPM, día laboral, solo Gran Santiago)
                {calor.modelo ? `; el modelo mueve ${pct(calor.modelo.alfa)} del gasto residente a donde la gente pasa el día, sin calibrar` : ""}.
              </div>
            </>) : (<>
              <div style={{ display: "flex", height: 8, borderRadius: 3, overflow: "hidden" }}>
                {PALETA_DEMANDA.map((c) => <div key={c} style={{ flex: 1, background: c }} />)}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: C.text3, marginTop: 2 }}>
                <span className="num">0</span>
                {calor.cortesDemanda.map((v, i) => <span key={i} className="num">{Math.round(v / 1e6)}</span>)}
                <span>+</span>
              </div>
              <div style={{ fontSize: 9.5, color: C.text3, marginTop: 3, lineHeight: 1.3 }}>
                Millones de $ al mes que se gastan en farmacia en cada celda (quintiles). Residentes del Censo 2024 × gasto EPF por GSE, más flujo DTPM, escalado a ventas SII.
              </div>
            </>)}
            {calor.insight && (
              <div style={{ fontSize: 10, color: C.text, marginTop: 6, padding: "5px 7px", background: C.bgCard, border: `1px solid ${C.border}`, borderLeft: `3px solid ${C.accent}`, borderRadius: 4, lineHeight: 1.35 }}>
                <div style={{ fontSize: 8.5, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: C.accentText, marginBottom: 2 }}>Qué mirar</div>
                {modoCalor === "demanda" && calor.insight.demanda && (
                  <>El 20% de las celdas concentra el <b className="num">{pct(calor.insight.demanda.pctTopQuintil)}</b> del gasto en farmacia.
                    La más alta, en {calor.insight.demanda.max.comuna}: <b className="num">{fmtMM(calor.insight.demanda.max.demanda)}/mes</b>.
                    Las celdas más oscuras suelen ser estaciones y polos comerciales: compárala con "Vecinos o de paso".</>
                )}
                {modoCalor === "score" && (calor.insight.score ? (
                  <><b className="num">{calor.insight.score.atractivas}</b> de {calor.insight.score.celdas} celdas son atractivas o mejores (score ≥ {calor.insight.score.desdeAtractivo}).
                    La mejor, en {calor.insight.score.mejor.comuna}: score <b className="num">{calor.insight.score.mejor.score}</b>, venta estimada <b className="num">{fmtMM(calor.insight.score.mejor.venta)}/mes</b>.
                    {tieneRed(cadenaCalor)
                      ? " El score lee lo que el local le suma a la red: su venta menos lo que le quita a las tiendas propias."
                      : " Un local independiente no tiene red propia: el score lee su venta entera, contra la de una independiente del cuartil alto."}</>
                ) : <>Calculando…</>)}
                {modoCalor === "paso" && calor.insight.paso && (
                  <><b className="num">{calor.insight.paso.destino}</b> celdas atraen gasto de paso y concentran el <b className="num">{pct(calor.insight.paso.pctDemandaEnDestino)}</b> de la demanda.
                    {calor.insight.paso.cruce && (
                      <> Ahí la demanda promedio es <b className="num">{calor.insight.paso.cruce.veces.toLocaleString("es-CL", { maximumFractionDigits: 1 })}×</b> la de las celdas dormitorio,
                        y el score promedia <b className="num">{Math.round(calor.insight.paso.cruce.scoreDestino)}</b> contra <b className="num">{Math.round(calor.insight.paso.cruce.scoreDormitorio)}</b>
                        {calor.insight.paso.cruce.scoreDestino < calor.insight.paso.cruce.scoreDormitorio && calor.insight.paso.cruce.brecha
                          ? <>. Lo que más baja a estos destinos es <b>{calor.insight.paso.cruce.brecha.nombre.toLowerCase()}</b> ({calor.insight.paso.cruce.brecha.puntos.toLocaleString("es-CL", { maximumFractionDigits: 1 })} pts).</>
                          : "."}</>
                    )}</>
                )}
              </div>
            )}
            <div style={{ fontSize: 9.5, color: C.text3, marginTop: 3, lineHeight: 1.3 }}>
              Hexágonos H3 de ~175 m de lado{calor.modelo ? `, corte ${calor.modelo.fecha_corte}` : ""}. Sin celda = sin dato.
            </div>
          </div>
        )}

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
        </>)}
      </div>

      {/* Count badge */}
      <div className="mapa-conteo" style={{
        position: "absolute", bottom: 14, left: 14, zIndex: 400,
        background: CTRL_BG, border: `1px solid ${C.border}`,
        borderRadius: 6, padding: "5px 12px", fontSize: 11, color: C.text2,
        boxShadow: "0 2px 8px rgba(0,0,0,0.08)", maxWidth: 420,
      }}>
        {farmaciasOn
          ? <span><span className="num" style={{ color: C.accentText, fontWeight: 700 }}>{farmacias.length}</span> farmacias</span>
          : <span>Farmacias apagadas</span>}
        {rubrosVisibles.filter((r) => estado[r.key].cargado).length > 0 && (
          <div style={{ fontSize: 10, color: C.text3, marginTop: 2 }}>
            Entorno:{" "}
            {rubrosVisibles.filter((r) => estado[r.key].cargado).map((r, i) => (
              <span key={r.key}>
                {i > 0 && " · "}
                <span className="num" style={{ fontWeight: 700, color: C.text2 }}>{zona[r.key].length}</span> {r.label.toLowerCase()}
              </span>
            ))}
          </div>
        )}
        {on("salud") && estado.salud.cargado && zona.salud.length > 0 && (
          <div style={{ fontSize: 10, color: C.text3, marginTop: 2, display: "flex", flexWrap: "wrap", gap: "2px 8px" }}>
            {FORMATOS_SALUD.map((f) => {
              const n = zona.salud.filter((e) => e.formato === f).length;
              return n > 0 && (
                <span key={f} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: COLORES_SALUD[f], display: "inline-block" }} />
                  {ETIQUETA_FORMATO_SALUD[f].split(" (")[0]} <span className="num">{n}</span>
                </span>
              );
            })}
          </div>
        )}
        {sinPunto > 0 && (
          <div style={{ fontSize: 9.5, color: C.text3, marginTop: 2 }}>
            <span className="num">{sinPunto}</span> sin punto confiable: se cuentan, no se dibujan
          </div>
        )}
      </div>
    </div>
  );
}
