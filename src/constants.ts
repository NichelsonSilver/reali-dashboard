import {
  CadenaFarmaceutica, FormatoLocal, SegmentoLocal,
  FormatoBencinera, FormatoConveniencia, MarcaConveniencia, SegmentoBencinera,
  FormatoFerreteria, MarcaFerreteria, MarcaMascotas, MarcaGimnasio, FormatoBelleza, MarcaBelleza,
  FormatoSupermercado, MarcaSupermercado, FormatoBanco, MarcaBanco, SegmentoBanco,
  FormatoSalud, SistemaSalud, NivelAtencionSalud,
} from "./types";
import type { GrupoNSE } from "./utils/territorio";

// Las 13 marcas del maestro, en orden de tamaño de red. Tiene que coincidir con
// CLASIFICACION en SCRAPER/MINSAL_scraper/maestro_farmacias.py: si el maestro
// emite una marca que no está acá, el filtro la pierde.
export const CADENAS: CadenaFarmaceutica[] = [
  "Cruz Verde",
  "Salcobrand",
  "Ahumada",
  "Dr. Simi",
  "Maicao",
  "Preunic",
  "Liquimax",
  "Knop",
  "Redfarma",
  "Ecofarmacia",
  "La Rebaja",
  "Independiente",
  "Otra",
];

export const SEGMENTOS: { valor: SegmentoLocal; label: string }[] = [
  { valor: "cadena",        label: "Cadena" },
  { valor: "independiente", label: "Independiente" },
  { valor: "otra",          label: "Institucional / otra" },
];

export const ETIQUETA_SEGMENTO: Record<SegmentoLocal, string> =
  Object.fromEntries(SEGMENTOS.map((s) => [s.valor, s.label])) as Record<SegmentoLocal, string>;

// Maicao, Preunic y Liquimax son perfumerías: venden farma dentro de una tienda
// de belleza. Comparten flujo con una farmacia pero no son sustituto directo —
// contarlas como competencia plena infla el entorno de un sitio.
export const FORMATOS: { valor: FormatoLocal; label: string }[] = [
  { valor: "farmacia",   label: "Farmacia" },
  { valor: "perfumeria", label: "Perfumería" },
];

// Los logos de marca viven en src/utils/marcasMapa.ts (public/logos/marcas/).

export const COLORES_CADENA: Record<CadenaFarmaceutica, string> = {
  "Cruz Verde": "#00A651",
  "Salcobrand": "#0055A5",
  "Ahumada": "#E31937",
  "Dr. Simi": "#b45309",
  "Maicao": "#7c3aed",
  "Knop": "#1C7521",
  "Redfarma": "#7605E5",
  "Preunic": "#D6006F",
  "Liquimax": "#0EA5E9",
  "Ecofarmacia": "#65A30D",
  "La Rebaja": "#EA580C",
  "Independiente": "#92400e",
  "Otra": "#64748b",
};

// ── Capas de otros verticales ────────────────────────────────────────────────
// Banderas con color propio; las demás (127 en la CNE) van en gris. Las tres
// mayoristas suman ~80% de las estaciones.
export const COLORES_BANDERA: Record<string, string> = {
  "Copec":  "#D7282F",
  "Shell":  "#E0A800",
  "Aramco": "#0072BC",
};
export const COLOR_BANDERA_OTRA = "#64748b";

export const ETIQUETA_SEGMENTO_BENCINERA: Record<SegmentoBencinera, string> = {
  mayorista: "Mayorista", regional: "Regional", independiente: "Independiente",
};

export const ETIQUETA_FORMATO_BENCINERA: Record<FormatoBencinera, string> = {
  combustible: "Combustibles líquidos", gas_vehicular: "Gas vehicular", sin_dato: "Sin dato",
};

// Tiene que coincidir con MARCAS en SCRAPER/CONVENIENCIA/scraper_conveniencia.py
// (aStop sale de la marca "aramco" del scraper).
export const MARCAS_CONVENIENCIA: MarcaConveniencia[] = ["OXXO", "Pronto", "Upa", "aStop", "Spid"];

export const COLORES_CONVENIENCIA: Record<MarcaConveniencia, string> = {
  "OXXO":   "#C8102E",
  "Pronto": "#F28C00",
  "Upa":    "#00843D",
  "aStop":  "#1E3A8A",
  "Spid":   "#E8308A",
};

export const ETIQUETA_FORMATO_CONVENIENCIA: Record<FormatoConveniencia, string> = {
  calle: "De calle", bencinera: "En estación de servicio",
};

// Tiene que coincidir con TIPO en SCRAPER/FERRETERIAS/maestro_ferreterias.py.
export const MARCAS_FERRETERIA: MarcaFerreteria[] = [
  "Sodimac", "Easy", "Imperial", "Construmart", "Chilemat", "MTS", "Independiente",
];

export const COLORES_FERRETERIA: Record<MarcaFerreteria, string> = {
  "Sodimac":       "#0072CE",
  "Easy":          "#D7282F",
  "Imperial":      "#E2001A",
  "Construmart":   "#F39200",
  "Chilemat":      "#2E7D32",
  "MTS":           "#1D4E89",
  "Independiente": "#8A6D3B",
};

export const ETIQUETA_FORMATO_FERRETERIA: Record<FormatoFerreteria, string> = {
  hogar: "Mejoramiento del hogar", constructor: "Para constructores", ferreteria: "Ferretería",
};

// Tiene que coincidir con CADENA en SCRAPER/MASCOTAS/maestro_mascotas.py.
export const MARCAS_MASCOTAS: MarcaMascotas[] = ["SuperZoo", "Club de Perros y Gatos", "Tus Mascotas", "Razas Pet"];

export const COLORES_MASCOTAS: Record<MarcaMascotas, string> = {
  "SuperZoo":               "#D62E4C",
  "Club de Perros y Gatos": "#0F9D8F",
  "Tus Mascotas":           "#7B3FA0",
  "Razas Pet":              "#2B6CB0",
};

// Tiene que coincidir con CADENA en SCRAPER/GIMNASIOS/maestro_gimnasios.py.
export const MARCAS_GIMNASIO: MarcaGimnasio[] = ["SmartFit", "Sportlife"];

export const COLORES_GIMNASIO: Record<MarcaGimnasio, string> = {
  "SmartFit":  "#B8860B",
  "Sportlife": "#1F4E9C",
};

// Tiene que coincidir con CADENA en SCRAPER/BELLEZA/maestro_belleza.py.
export const MARCAS_BELLEZA: MarcaBelleza[] = [
  "DBS", "Maicao", "Sally Beauty", "Blush Bar", "Lush", "Bath & Body Works",
];

export const COLORES_BELLEZA: Record<MarcaBelleza, string> = {
  "DBS":               "#1A1A1A",
  "Maicao":            "#7c3aed",
  "Sally Beauty":      "#C2185B",
  "Blush Bar":         "#B5545E",
  "Lush":              "#3F7D20",
  "Bath & Body Works": "#1F4E9C",
};

export const ETIQUETA_FORMATO_BELLEZA: Record<FormatoBelleza, string> = {
  multimarca: "Multimarca", profesional: "Insumos profesionales", monomarca: "Monomarca",
};

// Tiene que coincidir con CADENA en SCRAPER/SUPERMERCADOS/maestro_supermercados.py.
export const MARCAS_SUPERMERCADO: MarcaSupermercado[] = [
  "Lider", "Lider Express", "Jumbo", "Santa Isabel", "Unimarc", "Tottus",
  "aCuenta", "Super 10", "Mass", "Alvi", "Central Mayorista",
];

// Las que no tienen buscador abierto: salen del directorio SII, confirmadas en
// Google Maps (foto `siigoogle` del maestro). El popup lo dice.
export const MARCAS_SUPERMERCADO_SII: MarcaSupermercado[] = ["Lider", "Lider Express", "aCuenta", "Alvi", "Central Mayorista"];

export const COLORES_SUPERMERCADO: Record<MarcaSupermercado, string> = {
  "Jumbo":        "#1F8A3B",
  "Santa Isabel": "#E2231A",
  "Unimarc":      "#7B2D8E",
  "Tottus":       "#0E8FA8",
  "Lider":             "#0071CE",
  "Lider Express":     "#5AA9E6",
  "aCuenta":           "#F28C00",
  "Central Mayorista": "#1B3F8F",
  "Alvi":              "#A50F2D",
  "Super 10":          "#D9B300",
  "Mass":              "#3A3A3A",
};

export const ETIQUETA_FORMATO_SUPERMERCADO: Record<FormatoSupermercado, string> = {
  hipermercado: "Hipermercado", supermercado: "Supermercado",
  descuento: "Descuento", mayorista: "Mayorista",
};

// Tiene que coincidir con BANCOS en SCRAPER/BANCOS/bancos.py.
export const MARCAS_BANCO: MarcaBanco[] = [
  "BancoEstado", "Banco de Chile", "BCI", "Santander", "Scotiabank", "Itaú",
  "Banco Falabella", "BICE", "Banco Ripley", "Consorcio", "Internacional",
];

export const COLORES_BANCO: Record<MarcaBanco, string> = {
  "BancoEstado":     "#F08A00",
  "Banco de Chile":  "#002464",
  "BCI":             "#5C2D91",
  "Santander":       "#EC0000",
  "Scotiabank":      "#B5121B",
  "Itaú":            "#FF7A00",
  "Banco Falabella": "#2F8F2F",
  "BICE":            "#00539B",
  "Banco Ripley":    "#6B2C91",
  "Consorcio":       "#00A3AD",
  "Internacional":   "#7A869A",
};

export const ETIQUETA_SEGMENTO_BANCO: Record<SegmentoBanco, string> = {
  estatal: "Estatal", privado: "Privado", retail: "Banco de retail",
};

export const ETIQUETA_FORMATO_BANCO: Record<FormatoBanco, string> = {
  sucursal: "Sucursal", workcafe: "Work Café", serviestado: "ServiEstado",
};

// Tiene que coincidir con FORMATOS en SCRAPER/SALUD/maestro_salud.py.
export const FORMATOS_SALUD: FormatoSalud[] = ["hospital", "clinica", "urgencia", "aps", "posta", "centro_medico"];

export const ETIQUETA_FORMATO_SALUD: Record<FormatoSalud, string> = {
  hospital: "Hospital", clinica: "Clínica", urgencia: "Urgencia (SAPU, SAR, SUR)",
  aps: "Atención primaria (CESFAM, CECOSF)", posta: "Posta rural", centro_medico: "Centro médico",
};

/** Fondo del ícono en el mapa: lo que distingue un hospital de una posta. */
export const COLORES_SALUD: Record<FormatoSalud, string> = {
  hospital: "#B42318",
  clinica: "#C2410C",
  urgencia: "#9F1239",
  aps: "#15803D",
  posta: "#4D7C0F",
  centro_medico: "#1D4E89",
};

export const ETIQUETA_SISTEMA_SALUD: Record<SistemaSalud, string> = {
  publico: "Público", privado: "Privado", institucional: "Institucional (FFAA, Orden, Gendarmería)",
};

export const ETIQUETA_NIVEL_SALUD: Record<NivelAtencionSalud, string> = {
  primario: "Primario", secundario: "Secundario", terciario: "Terciario",
};

export const REGIONES_CHILE = [
  "Arica y Parinacota",
  "Tarapacá",
  "Antofagasta",
  "Atacama",
  "Coquimbo",
  "Valparaíso",
  "Metropolitana",
  "O'Higgins",
  "Maule",
  "Ñuble",
  "Biobío",
  "La Araucanía",
  "Los Ríos",
  "Los Lagos",
  "Aysén",
  "Magallanes",
];

export const NSE_LABELS: Record<string, string> = {
  abc1: "ABC1",
  c2: "C2",
  c3: "C3",
  d: "D",
  e: "E",
};

export const NSE_COLORES: Record<string, string> = {
  abc1: "#2563eb",
  c2: "#7c3aed",
  c3: "#f59e0b",
  d: "#ef4444",
  e: "#6b7280",
};

// Grupos NSE de la capa por unidad vecinal (AIM Chile). Compartido por Resumen y
// Evaluar Sitio para que un mismo grupo tenga el mismo color en todo el dashboard.
export const COLOR_NSE: Record<GrupoNSE, string> = {
  AB: "#1d4ed8", C1a: "#2563eb", C1b: "#60a5fa",
  C2: "#7c3aed", C3: "#f59e0b", D: "#ef4444", E: "#6b7280",
};

export const MAP_CENTER:[number, number] = [-33.4489, -70.6693];
export const MAP_ZOOM = 11;

// Mapas base. CARTO (light_all / dark_all) exige API key desde 2026 y sin ella
// sirve el tile con marca de agua "API KEY REQUIRED" — no falla, así que no se
// nota en consola. Los lienzos Esri Canvas no piden key; su detalle nativo llega
// a z16, por eso maxNativeZoom: Leaflet reescala de ahí en adelante.
export const TILES = {
  claro:    { url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", attr: "© Esri", maxNativeZoom: 16 },
  oscuro:   { url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",  attr: "© Esri", maxNativeZoom: 16 },
  satelite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",                attr: "© Esri", maxNativeZoom: 19 },
  osm:      { url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",                                                           attr: "© OpenStreetMap", maxNativeZoom: 19 },
};
export type TileKey = keyof typeof TILES;

// Destinatario de reportes de pines mal ubicados. Ajustar según cliente.
export const EMAIL_REPORTES = "soporte@realidata.cl";

export const MESES_CORTO = ["ENE","FEB","MAR","ABR","MAY","JUN","JUL","AGO","SEP","OCT","NOV","DIC"];

// Cadena del cliente: la que se evalúa en Evaluar Sitio y en el score por
// hexágono del Mapa (competencia = las otras; canibalización = la propia).
export const CADENA_CLIENTE = "Cruz Verde" as const;

// Marcas desde cuya perspectiva se puede evaluar un sitio (Evaluar Sitio y el
// mapa de score). Solo formato farmacia: una perfumería con farmacia compite
// con otro atractivo y otro surtido. Independiente = un local suelto, sin red.
export const CADENAS_EVALUABLES: CadenaFarmaceutica[] = [
  "Cruz Verde", "Salcobrand", "Ahumada", "Dr. Simi", "Knop", "Redfarma", "Independiente",
];

/** ¿La marca tiene red propia que un local nuevo pueda canibalizar? */
export function tieneRed(cadena: CadenaFarmaceutica): boolean {
  return cadena !== "Independiente" && cadena !== "Otra";
}
