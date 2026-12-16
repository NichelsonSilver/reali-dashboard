// Marcas del mapa dibujadas en el canvas de Leaflet: forma, logo o ícono de rubro.
//
// Por qué canvas y no íconos HTML: un divIcon es un nodo del DOM por punto.
// Con farmacias + ocho rubros encendidos son miles de nodos con su imagen,
// y el mapa se arrastra. Acá cada punto es un CircleMarker (el clic y el popup
// los resuelve Leaflet con su radio) que se pinta a sí mismo en el canvas
// compartido: dibujar 2.000 logos de 48 px es un drawImage por punto.
//
// Nivel de detalle: lejos, cada cadena es una forma de color (Cruz Verde
// círculo, Salcobrand triángulo, Ahumada cuadrado…) y cada rubro del entorno
// un ícono; cerca (zoom >= ZOOM_LOGOS), el logo de la marca. Lejos, los logos
// se pisan entre sí y no se leen, aunque se puedan dibujar.
import L from "leaflet";

export type Forma = "circulo" | "triangulo" | "cuadrado" | "rombo" | "pentagono" | "hexagono" | "estrella";
export type ModoMarca = "forma" | "logo";

/** Desde este zoom se dibujan logos (~1,5 km de ancho de pantalla). */
export const ZOOM_LOGOS = 15;

// ── Logos ────────────────────────────────────────────────────────────────────
// PNG de 48×48, cuantizados (~1 KB c/u), en public/logos/marcas/. El nombre
// del archivo es la marca sin espacios, tildes ni puntos ("Dr. Simi" → DrSimi).
// Las que no están aquí caen a su forma o al ícono del rubro.
const CON_LOGO = new Set([
  // farmacias
  "Cruz Verde", "Salcobrand", "Ahumada", "Dr. Simi", "Knop", "Redfarma", "Maicao",
  "Preunic", "Liquimax", "La Rebaja", "Ecofarmacia",
  // bencineras
  "Copec", "Shell", "Aramco",
  // conveniencia
  "OXXO", "Pronto", "Upa", "Spid", "aStop",
  // ferreterías
  "Sodimac", "Easy", "Chilemat",
  // mascotas
  "SuperZoo", "Club de Perros y Gatos", "Tus Mascotas", "Razas Pet",
  // gimnasios
  "SmartFit", "Sportlife",
  // supermercados
  "Jumbo", "Santa Isabel", "Unimarc", "Tottus",
  // bancos
  "BancoEstado", "Banco de Chile", "Santander", "BICE", "BCI", "Scotiabank", "Itaú", "Banco Falabella", "Banco Ripley",
  "Consorcio", "Internacional",
]);

export function logoMarca(marca: string): string | undefined {
  if (!CON_LOGO.has(marca)) return undefined;
  const archivo = marca.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
  return `/logos/marcas/${archivo}.png`;
}

// ── Formas de las cadenas farmacéuticas ──────────────────────────────────────
// La forma lleva la marca cuando el color no alcanza (daltonismo, impresión en
// gris). Las perfumerías con farmacia comparten la estrella; las independientes
// son un punto chico: son muchas y no compiten como red.
export const FORMA_CADENA: Record<string, Forma> = {
  "Cruz Verde": "circulo",
  "Salcobrand": "triangulo",
  "Ahumada": "cuadrado",
  "Dr. Simi": "rombo",
  "Knop": "pentagono",
  "Redfarma": "hexagono",
  "Maicao": "estrella",
  "Preunic": "estrella",
  "Liquimax": "estrella",
};
/** Cadenas sin forma propia: independientes y otras, dibujadas más chicas. */
export const esPunto = (cadena: string) => !(cadena in FORMA_CADENA);

// Vértices en coordenadas unitarias (radio 1), y arriba = -y.
function poligono(n: number, giro = -Math.PI / 2): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = giro + (i * 2 * Math.PI) / n;
    return [Math.cos(a), Math.sin(a)];
  });
}
const VERTICES: Record<Exclude<Forma, "circulo">, [number, number][]> = {
  triangulo: poligono(3).map(([x, y]) => [x * 1.15, y * 1.15 + 0.15]),
  cuadrado: poligono(4, -Math.PI / 4).map(([x, y]) => [x * 1.1, y * 1.1]),
  rombo: poligono(4).map(([x, y]) => [x * 1.2, y * 1.2]),
  pentagono: poligono(5).map(([x, y]) => [x * 1.08, y * 1.08]),
  hexagono: poligono(6, 0),
  estrella: Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.55 : 1.3;
    return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
  }),
};

export function trazarForma(ctx: CanvasRenderingContext2D | Path2D, forma: Forma, x: number, y: number, r: number) {
  if (forma === "circulo") {
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, Math.PI * 2);
    return;
  }
  VERTICES[forma].forEach(([vx, vy], i) => {
    if (i === 0) ctx.moveTo(x + vx * r, y + vy * r);
    else ctx.lineTo(x + vx * r, y + vy * r);
  });
  ctx.closePath();
}

/** La misma forma como `points` de un <polygon> SVG de 12×12, para panel y leyenda. */
export function puntosSvg(forma: Exclude<Forma, "circulo">): string {
  return VERTICES[forma].map(([x, y]) => `${(6 + x * 4.6).toFixed(1)},${(6 + y * 4.6).toFixed(1)}`).join(" ");
}

// ── Íconos de rubro (trazos de Lucide, licencia ISC) ─────────────────────────
export type IconoRubro = "banco" | "ferreteria" | "bencinera" | "supermercado" | "conveniencia" | "gimnasio" | "mascotas" | "salud" | "belleza";

export const TRAZOS_RUBRO: Record<IconoRubro, string> = {
  // landmark
  banco: '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
  // wrench
  ferreteria: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  // fuel
  bencinera: '<line x1="3" x2="15" y1="22" y2="22"/><line x1="4" x2="14" y1="9" y2="9"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  // shopping-cart
  supermercado: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  // store
  conveniencia: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/>',
  // dumbbell
  gimnasio: '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>',
  // hospital
  salud: '<path d="M12 6v4"/><path d="M14 14h-4"/><path d="M14 18h-4"/><path d="M14 8h-4"/><path d="M18 12h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h2"/><path d="M18 22V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v18"/>',
  // sparkles
  belleza: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
  // paw-print
  mascotas: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
};

/** El ícono como data URL, en el color pedido (blanco para el mapa). */
export function iconoRubroUrl(rubro: IconoRubro, color = "#ffffff"): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${TRAZOS_RUBRO[rubro]}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ── Caché de imágenes ────────────────────────────────────────────────────────
// Cada URL se baja una vez para todo el mapa. Mientras no llega, el punto se
// dibuja con su forma y se repinta al cargar.
const imagenes = new Map<string, HTMLImageElement>();
const esperando = new Map<string, Set<() => void>>();

function imagenLista(url: string, alCargar: () => void): HTMLImageElement | null {
  const img = imagenes.get(url);
  if (img?.complete && img.naturalWidth > 0) return img;
  if (!img) {
    const nueva = new Image();
    nueva.decoding = "async";
    nueva.onload = () => {
      const cbs = esperando.get(url);
      esperando.delete(url);
      cbs?.forEach((cb) => cb());
    };
    nueva.onerror = () => esperando.delete(url); // queda con su forma
    nueva.src = url;
    imagenes.set(url, nueva);
  }
  if (!esperando.has(url)) esperando.set(url, new Set());
  esperando.get(url)!.add(alCargar);
  return null;
}

// ── El marcador ──────────────────────────────────────────────────────────────
export interface OpcionesMarca extends L.CircleMarkerOptions {
  modo: ModoMarca;
  /** Color de la marca: relleno de la forma y borde del logo. */
  colorMarca: string;
  forma: Forma;
  logo?: string;
  /** Ícono del rubro (entorno): reemplaza a la forma en modo forma. */
  icono?: string;
  /** Fondo del ícono de rubro. */
  fondoIcono?: string;
  atenuada?: boolean;
}

// Internos de Leaflet que se usan (no están en los tipos públicos).
interface CanvasInterno { _ctx: CanvasRenderingContext2D; _drawing: boolean }
interface MarcaInterna {
  options: OpcionesMarca; _point: L.Point; _radius: number;
  _renderer: unknown; _empty(): boolean; redraw(): void;
}

function pintar(this: MarcaInterna) {
  const rend = this._renderer as CanvasInterno;
  if (!(this._renderer instanceof L.Canvas) || !rend._drawing || this._empty()) return;
  const ctx = rend._ctx;
  const o = this.options;
  const { x, y } = this._point;
  const r = this._radius;
  const repintar = () => this.redraw();

  ctx.save();
  if (o.atenuada) ctx.globalAlpha = 0.4;

  const url = o.modo === "logo" ? (o.logo ?? o.icono) : o.icono;
  const img = url ? imagenLista(url, repintar) : null;

  if (img && (o.modo === "logo" || o.icono)) {
    const esIcono = url === o.icono;
    // Disco de fondo: blanco con borde de la marca para un logo, oscuro para un ícono.
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = esIcono ? (o.fondoIcono ?? "#3E4A61") : "#ffffff";
    ctx.fill();
    ctx.lineWidth = esIcono ? 1.2 : 1.6;
    ctx.strokeStyle = esIcono ? "#ffffff" : o.colorMarca;
    if (o.atenuada) ctx.setLineDash([2, 2]);
    ctx.stroke();
    ctx.setLineDash([]);
    const m = esIcono ? r * 0.55 : r - 2.2;
    ctx.beginPath();
    ctx.arc(x, y, m + (esIcono ? 1 : 0), 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, x - m, y - m, m * 2, m * 2);
  } else {
    ctx.beginPath();
    trazarForma(ctx, o.forma, x, y, r);
    ctx.fillStyle = o.colorMarca;
    ctx.globalAlpha *= o.atenuada ? 0.6 : 0.92;
    ctx.fill();
    ctx.globalAlpha = o.atenuada ? 0.4 : 1;
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = o.atenuada ? o.colorMarca : "rgba(255,255,255,0.9)";
    if (o.atenuada) ctx.setLineDash([2, 2]);
    ctx.stroke();
  }
  ctx.restore();
}

/** CircleMarker que se pinta como forma, logo o ícono. Requiere un mapa con canvas (`preferCanvas`). */
export const MarcaCanvas = L.CircleMarker.extend({ _updatePath: pintar }) as unknown as
  new (latlng: L.LatLngExpression, opciones: OpcionesMarca) => L.CircleMarker;

/** Radio en píxeles según el modo: el logo necesita espacio para leerse. */
export function radioMarca(modo: ModoMarca, punto: boolean, conImagen: boolean): number {
  if (modo === "logo" && conImagen) return punto ? 8 : 11;
  if (conImagen) return 6; // ícono de rubro lejos: un poco menor que una cadena con su logo
  return punto ? 3.5 : 5.5;
}
