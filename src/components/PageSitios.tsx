// Página "Evaluar Sitio": dirección → dosier territorial imprimible (Ctrl+P → PDF).
// Orquesta el motor territorial, la venta estimada del sitio y su
// canibalización (Huff calibrado, utils/ventasHuff), análogos y scoring, y arma
// el dosier con mapa de entorno, imagen satelital (Esri) y foto de fachada
// (Mapillary si hay token VITE_MAPILLARY_TOKEN, o subida manual).

import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Circle, CircleMarker, Tooltip } from "react-leaflet";
import { CadenaFarmaceutica, Farmacia } from "../types";
import { CADENA_CLIENTE, CADENAS_EVALUABLES, COLORES_CADENA, COLOR_NSE, TILES, tieneRed } from "../constants";
import { conCoordConfiable } from "../utils/coordenadas";
import { geocodificar, ResultadoGeocode } from "../utils/geocodificar";
import {
  GRUPOS_NSE, GrupoNSE, Punto, VectorSitio, calcularVectorSitio, RADIOS_M,
} from "../utils/territorio";
import {
  RasgosSitio, TiendaConVenta, PrediccionVenta, rasgosDesdeVector,
  ventasEstimadasCadena, seleccionarAnalogos, predecirVenta,
} from "../utils/analogos";
import { ResultadoApertura, conLambda, lambdasDisponibles, referenciaVenta, simularApertura, ventasBase } from "../utils/ventasHuff";
import { useModeloVentas } from "../hooks/useModeloVentas";
import { ScoreSitio, CLASES_SCORE, calcularScore } from "../utils/scoring";
import { useCapaNSE, useManzanasRM, Manzanas } from "../hooks/useGeoCapas";


// Venta estimada de cada farmacia y pool de análogos — costosos, se cachean por sesión.
// una por λ: cambiar la lealtad a la marca cambia la venta de cada vecina;
// el pool de análogos, además, por marca evaluada ("Cruz Verde|0.7")
const baseCache = new Map<number, Map<string, number>>();
const poolCache = new Map<string, TiendaConVenta[]>();

interface Evaluacion {
  sitio: ResultadoGeocode;
  /** Marca desde la que se evaluó: su red es la propia; las demás, competencia. */
  cadena: CadenaFarmaceutica;
  vector: VectorSitio;
  rasgos: RasgosSitio;
  prediccion: PrediccionVenta | null;
  /** Venta del sitio y de dónde sale. Null sin modelo de ventas o sin demanda alrededor. */
  apertura: ResultadoApertura | null;
  /** Null sin demanda cargada en la zona: un score con 0 hogares no dice nada. */
  score: ScoreSitio | null;
}

const fmtCLP = (v: number) => `$${(v / 1e6).toLocaleString("es-CL", { maximumFractionDigits: 1 })} M`;
const fmtPct = (v: number) => `${Math.round(v * 100)}%`;
const fmtPct1 = (v: number) => `${(v * 100).toLocaleString("es-CL", { maximumFractionDigits: 1 })}%`;

// ── Imagen satelital (Esri World Imagery export, sin API key) ────────────────

function urlSatelital(p: Punto, radioM: number, w = 640, h = 420): string {
  const dLat = radioM / 111320;
  const dLon = radioM / (111320 * Math.cos((p.lat * Math.PI) / 180));
  const bbox = [p.lon - dLon, p.lat - dLat, p.lon + dLon, p.lat + dLat].join(",");
  return (
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export" +
    `?bbox=${bbox}&bboxSR=4326&imageSR=3857&size=${w},${h}&format=jpg&f=image`
  );
}

// ── Foto de fachada vía Mapillary (gratis, requiere token) ───────────────────

function useFotoMapillary(sitio: Punto | null) {
  const [url, setUrl] = useState<string | null>(null);
  const token = import.meta.env.VITE_MAPILLARY_TOKEN as string | undefined;
  useEffect(() => {
    setUrl(null);
    if (!sitio || !token) return;
    const d = 0.0012; // ~130 m alrededor del sitio
    const bbox = [sitio.lon - d, sitio.lat - d, sitio.lon + d, sitio.lat + d].join(",");
    fetch(
      `https://graph.mapillary.com/images?access_token=${token}&bbox=${bbox}&fields=id,thumb_1024_url&limit=1`,
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => setUrl(j.data?.[0]?.thumb_1024_url ?? null))
      .catch(() => setUrl(null));
  }, [sitio?.lat, sitio?.lon, token]);
  return url;
}

// ── Componentes de UI del dosier ─────────────────────────────────────────────

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 22, breakInside: "avoid" }}>
      <h2 style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#0B1A2E", borderBottom: "2px solid #0B1A2E", paddingBottom: 4, marginBottom: 10 }}>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function BarraMixNSE({ mix }: { mix: Record<GrupoNSE, number> }) {
  return (
    <div>
      <div style={{ display: "flex", height: 22, borderRadius: 4, overflow: "hidden" }}>
        {GRUPOS_NSE.filter((g) => mix[g] > 0.005).map((g) => (
          <div key={g} title={`${g}: ${fmtPct(mix[g])}`} style={{ width: `${mix[g] * 100}%`, background: COLOR_NSE[g] }} />
        ))}
      </div>
      <div style={{ display: "flex", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
        {GRUPOS_NSE.filter((g) => mix[g] > 0.005).map((g) => (
          <span key={g} style={{ fontSize: 10.5, color: "#3E4A61", display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: COLOR_NSE[g], display: "inline-block" }} />
            {g} {fmtPct(mix[g])}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Cómo se nombra un local en el dosier: la marca y su dirección. El `nombre`
 *  de MINSAL viene como lo inscribió cada local ("Cruz Verde", "CRUZ VERDE",
 *  "Farmacia Cruz Verde 412"); un independiente sí se reconoce por su nombre. */
function etiquetaLocal(f: Farmacia): string {
  const marca = f.cadena === "Independiente" || f.cadena === "Otra" ? f.nombre : f.cadena;
  const dir = f.direccion.replace(/[,\s]+$/, "");
  return dir ? `${marca} · ${dir}` : marca;
}

/** "?" con una explicación al pasar el mouse o tocarlo. No se imprime. */
function Ayuda({ children, ancho = 300 }: { children: React.ReactNode; ancho?: number }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <span
      className="no-print"
      // Solo con mouse: en táctil el toque dispara "enter" y después click, y se cerraba sola
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setAbierta(true); }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") setAbierta(false); }}
      onClick={() => setAbierta((a) => !a)}
      style={{ position: "relative", display: "inline-flex", verticalAlign: "middle", marginLeft: 5 }}
    >
      <span aria-label="Qué significa" style={{ width: 15, height: 15, borderRadius: "50%", border: "1px solid #8A92A3", color: "#5D6880", fontSize: 10, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "help", background: "#fff", textTransform: "none", letterSpacing: 0 }}>?</span>
      {abierta && (
        <span className="ayuda-burbuja" style={{ position: "absolute", top: 20, left: -10, zIndex: 50, width: ancho, background: "#0B1A2E", color: "#F4F1EA", fontSize: 11.5, fontWeight: 400, lineHeight: 1.5, padding: "10px 12px", borderRadius: 8, boxShadow: "0 6px 20px rgba(0,0,0,0.25)", textTransform: "none", letterSpacing: 0, textAlign: "left" }}>
          {children}
        </span>
      )}
    </span>
  );
}

/** Hogares a 1 km para mostrar: el censo por manzana (RM) si existe, que es lo
 *  que trae la tabla de radios; si no, el RSH de las unidades vecinales. */
function hogaresKm(ev: Evaluacion): { n: number; censo: boolean } {
  const censo = ev.vector.radios.find((r) => r.radioM === 1000)?.hogares;
  return censo != null ? { n: censo, censo: true } : { n: ev.rasgos.hogares1km, censo: false };
}

const celda: React.CSSProperties = { padding: "5px 8px", fontSize: 11.5, borderBottom: "1px solid #E3DFD3", color: "#3E4A61" };
const cabecera: React.CSSProperties = { ...celda, fontWeight: 700, color: "#0B1A2E", background: "#F4F1EA", textAlign: "left" };

// ── Página ───────────────────────────────────────────────────────────────────

// Sitios de un clic para el demo, dentro de la muestra pública (Providencia y
// Ñuñoa): fuera de ella la venta estimada queda "s/d". Con el punto fijo, el
// ejemplo no depende de que Nominatim responda durante una presentación.
const SITIOS_EJEMPLO: ResultadoGeocode[] = [
  { lat: -33.4263, lon: -70.6135, displayName: "Metro Pedro de Valdivia, Providencia" },
  { lat: -33.4295, lon: -70.6200, displayName: "Metro Manuel Montt, Providencia" },
  { lat: -33.4539, lon: -70.6054, displayName: "Av. Irarrázaval 2400, Ñuñoa" },
];

export default function PageSitios({ farmacias: todas }: { farmacias: Farmacia[] }) {
  // El motor mide distancias: un local con coord_dudosa inventaría competencia.
  const farmacias = useMemo(() => conCoordConfiable(todas), [todas]);
  const [direccion, setDireccion] = useState("");
  const [candidatos, setCandidatos] = useState<ResultadoGeocode[]>([]);
  const [estado, setEstado] = useState<"idle" | "geocodificando" | "calculando" | "listo" | "error">("idle");
  const [mensaje, setMensaje] = useState("");
  const [evaluacion, setEvaluacion] = useState<Evaluacion | null>(null);
  const [fotoManual, setFotoManual] = useState<string | null>(null);

  const { data: capaNSE } = useCapaNSE(true);
  const { data: manzanas } = useManzanasRM(true);
  const { data: insumosVentas } = useModeloVentas();
  // λ elegido en el dosier; null = el del corte (lambda_marca del modelo)
  const [lambda, setLambda] = useState<number | null>(null);
  const lambdaActivo = lambda ?? insumosVentas?.modelo.lambda_marca ?? 1;
  // marca desde la que se evalúa el sitio (por defecto, la del cliente)
  const [cadena, setCadena] = useState<CadenaFarmaceutica>(CADENA_CLIENTE);
  const fotoMapillary = useFotoMapillary(evaluacion ? evaluacion.vector.centro : null);
  const inputFoto = useRef<HTMLInputElement>(null);

  async function buscar() {
    if (!direccion.trim()) return;
    setEstado("geocodificando");
    setMensaje("");
    setCandidatos([]);
    try {
      const res = await geocodificar(direccion);
      if (res.length === 0) {
        setEstado("error");
        setMensaje("No se encontró la dirección. Prueba con formato 'Calle número, Comuna'.");
      } else if (res.length === 1) {
        evaluar(res[0]);
      } else {
        setCandidatos(res);
        setEstado("idle");
      }
    } catch (e) {
      setEstado("error");
      setMensaje(e instanceof Error ? e.message : "Error al geocodificar");
    }
  }

  function evaluar(sitio: ResultadoGeocode, lam: number = lambdaActivo, cad: CadenaFarmaceutica = cadena) {
    if (!capaNSE) {
      setEstado("error");
      setMensaje("La capa NSE aún se está cargando; reintenta en unos segundos.");
      return;
    }
    setCandidatos([]);
    setEstado("calculando");
    setFotoManual(null);
    // setTimeout deja pintar el spinner antes del cálculo pesado (sincrónico)
    setTimeout(() => {
      try {
        const centro: Punto = { lat: sitio.lat, lon: sitio.lon };
        const vector = calcularVectorSitio(centro, farmacias, capaNSE, manzanas as Manzanas | null);
        const rasgos = rasgosDesdeVector(vector, cad);
        let prediccion = null;
        let apertura: ResultadoApertura | null = null;
        let referencia = 0;
        if (insumosVentas) {
          const { zonas, rural } = insumosVentas;
          const modelo = conLambda(insumosVentas.modelo, lam);
          if (!baseCache.has(lam)) baseCache.set(lam, ventasBase(farmacias, zonas, rural, modelo));
          const base = baseCache.get(lam)!;
          const clave = `${cad}|${lam}`;
          if (!poolCache.has(clave)) poolCache.set(clave, ventasEstimadasCadena(farmacias, capaNSE, base, cad));
          const pool = poolCache.get(clave)!;
          const r = simularApertura(centro, cad, farmacias, zonas, rural, modelo, base);
          referencia = referenciaVenta(modelo, cad, farmacias, base);
          // fuera de la cobertura de la demanda (la demo trae dos comunas) no hay cifra
          apertura = r.ventaEstimadaMes > 0 ? r : null;
          // sin demanda en la zona, los análogos más "parecidos" son de otra
          // comuna y su venta no dice nada del sitio: tampoco hay referencia
          if (apertura) prediccion = predecirVenta(seleccionarAnalogos(rasgos, pool, 5));
        }
        const score = apertura && insumosVentas ? calcularScore(rasgos, apertura, insumosVentas.eje(centro), referencia, tieneRed(cad)) : null;
        setEvaluacion({ sitio, cadena: cad, vector, rasgos, prediccion, apertura, score });
        setEstado("listo");
      } catch (e) {
        setEstado("error");
        setMensaje(e instanceof Error ? e.message : "Error en el cálculo");
      }
    }, 30);
  }

  function subirFoto(f: File) {
    const reader = new FileReader();
    reader.onload = () => setFotoManual(reader.result as string);
    reader.readAsDataURL(f);
  }

  const foto = fotoManual ?? fotoMapillary;
  const ev = evaluacion;
  // textos del dosier: la marca con que se evaluó, que puede no tener red
  const marcaEv = ev?.cadena ?? cadena;
  const red = tieneRed(marcaEv);
  const unaMarca = red ? `una ${marcaEv}` : "una farmacia independiente";

  return (
    <div style={{ flex: 1, overflow: "auto", background: "#EAE6DA" }}>
      {/* CSS de impresión: solo el dosier es visible al imprimir */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #dosier, #dosier * { visibility: visible; }
          #dosier { position: absolute; left: 0; top: 0; width: 100%; margin: 0; box-shadow: none !important; }
          .no-print { display: none !important; }
          @page { size: A4; margin: 14mm; }
        }
      `}</style>

      {/* Barra de búsqueda */}
      <div className="no-print" style={{ maxWidth: 820, margin: "18px auto 0", padding: "0 16px" }}>
        <div className="sitio-busqueda" style={{ display: "flex", gap: 8 }}>
          <input
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && buscar()}
            placeholder="Dirección del sitio candidato — ej: Av. Irarrázaval 3400, Ñuñoa"
            style={{ flex: 1, padding: "10px 14px", borderRadius: 8, border: "1px solid #CBC5B5", fontSize: 13, outline: "none", background: "#fff" }}
          />
          <select
            value={cadena}
            onChange={(e) => {
              const c = e.target.value as CadenaFarmaceutica;
              setCadena(c);
              if (ev) evaluar(ev.sitio, lambdaActivo, c);
            }}
            title="Desde qué marca se evalúa el sitio: su red es la que se canibaliza; las demás, competencia"
            style={{ padding: "10px 8px", borderRadius: 8, border: "1px solid #CBC5B5", fontSize: 13, background: "#fff", color: "#0B1A2E" }}
          >
            {CADENAS_EVALUABLES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            onClick={buscar}
            disabled={estado === "geocodificando" || estado === "calculando"}
            style={{ padding: "10px 20px", borderRadius: 8, border: "none", background: "#0B1A2E", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
          >
            {estado === "geocodificando" ? "Buscando…" : estado === "calculando" ? "Calculando…" : "Evaluar sitio"}
          </button>
          {ev && (
            <button
              onClick={() => window.print()}
              style={{ padding: "10px 20px", borderRadius: 8, border: "1px solid #CBC5B5", background: "#fff", color: "#0B1A2E", fontSize: 13, fontWeight: 600, cursor: "pointer" }}
            >
              Exportar PDF
            </button>
          )}
        </div>

        {candidatos.length > 0 && (
          <div style={{ background: "#fff", border: "1px solid #E3DFD3", borderRadius: 8, marginTop: 8 }}>
            <div style={{ padding: "8px 14px", fontSize: 11, color: "#5D6880" }}>Se encontraron varias coincidencias — elige la correcta:</div>
            {candidatos.map((c, i) => (
              <div
                key={i}
                onClick={() => evaluar(c)}
                style={{ padding: "9px 14px", fontSize: 12.5, cursor: "pointer", borderTop: "1px solid #EAE6DA", color: "#0B1A2E" }}
              >
                {c.displayName}
              </div>
            ))}
          </div>
        )}

        {estado === "error" && (
          <p style={{ color: "#C13B3B", fontSize: 12.5, marginTop: 8 }}>{mensaje}</p>
        )}
        {estado === "calculando" && (
          <p style={{ color: "#5D6880", fontSize: 12.5, marginTop: 8 }}>
            Analizando entorno, buscando análogos y estimando canibalización… (la primera evaluación de la sesión prepara el modelo y puede tomar unos segundos)
          </p>
        )}
        {!capaNSE && (
          <p style={{ color: "#8A92A3", fontSize: 11.5, marginTop: 8 }}>Cargando capa NSE nacional…</p>
        )}
      </div>

      {/* Dosier */}
      {ev && (
        <div
          id="dosier"
          style={{ maxWidth: 820, margin: "18px auto 40px", background: "#fff", borderRadius: 10, boxShadow: "0 1px 4px rgba(0,0,0,0.08)", padding: "28px 32px", fontFamily: "inherit" }}
        >
          {/* Encabezado */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "3px solid #0B1A2E", paddingBottom: 14 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: "#5D6880" }}>REALI · DOSIER DE SITIO</div>
              <h1 style={{ fontSize: 19, fontWeight: 800, color: "#0B1A2E", margin: "4px 0 2px", lineHeight: 1.25 }}>{ev.sitio.displayName}</h1>
              <div style={{ fontSize: 11, color: "#5D6880" }}>
                {ev.vector.comuna ?? "—"} · lat {ev.vector.centro.lat.toFixed(5)}, lon {ev.vector.centro.lon.toFixed(5)} · {new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}
              </div>
            </div>
            <div style={{ textAlign: "center", minWidth: 110 }}>
              <div style={{ fontSize: 34, fontWeight: 800, color: !ev.score ? "#8A92A3" : ev.score.score >= CLASES_SCORE[2].desde ? "#2D8A6B" : ev.score.score >= CLASES_SCORE[1].desde ? "#D4A017" : "#C13B3B", lineHeight: 1 }}>
                {ev.score ? ev.score.score : "s/d"}
              </div>
              <div style={{ fontSize: 10, color: "#5D6880", marginTop: 2, display: "flex", alignItems: "center", justifyContent: "center" }}>
                SCORE / 100
                {ev.score && (
                  <Ayuda ancho={260}>
                    Nota de 0 a 100 que resume el sitio. Combina{" "}
                    {ev.score.componentes.map((c, i) => (
                      <span key={c.nombre}>{i > 0 && (i === ev.score!.componentes.length - 1 ? " y " : ", ")}{c.nombre.toLowerCase()} ({fmtPct(c.peso)})</span>
                    ))}. El detalle está al final del dosier.
                  </Ayuda>
                )}
              </div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#0B1A2E", marginTop: 4 }}>{ev.score ? ev.score.clasificacion : "Sin datos"}</div>
            </div>
          </div>

          {/* Resumen ejecutivo: cada tarjeta dice qué mide, para quien no conoce el modelo */}
          <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginTop: 16 }}>
            {[
              {
                k: "Venta mensual estimada",
                v: ev.apertura ? fmtCLP(ev.apertura.ventaEstimadaMes) : "s/d",
                sub: `Total del local nuevo, en pesos al mes: lo que vendería ${unaMarca} en este punto.`,
                ayuda: ev.apertura && (
                  <>Es la venta <b>total</b> del local, no la del radio de 1 km: sus clientes vienen de todo su alrededor (hasta {(ev.apertura.modelo.radio_m / 1000).toLocaleString("es-CL")} km), y cada hogar reparte su gasto en farmacia entre las farmacias cercanas, más a la más próxima y a la cadena más fuerte. Es una <b>estimación</b> del modelo, no una venta reportada.</>
                ),
              },
              {
                k: "Hogares a 1 km",
                v: hogaresKm(ev).n.toLocaleString("es-CL"),
                sub: "Viven a menos de 1 km, unas 10 cuadras: el mercado a pie.",
                ayuda: hogaresKm(ev).censo
                  ? <>Hogares del Censo 2024 en las manzanas a menos de 1 km del sitio (la misma cifra que la tabla de abajo).</>
                  : <>Fuera de la Región Metropolitana no hay hogares por manzana: es la cifra del Registro Social de Hogares de las unidades vecinales del radio. Los hogares de ingreso alto se inscriben menos, así que en barrios acomodados el número real es mayor.</>,
              },
              {
                k: "Competencia a 500 m",
                v: `${ev.rasgos.competidores500} locales`,
                sub: red
                  ? `Farmacias de otras marcas a menos de 500 m (unas 5 cuadras), sin contar ${marcaEv}.`
                  : "Farmacias a menos de 500 m (unas 5 cuadras): para un local independiente, todas son competencia.",
                ayuda: <>Incluye cadenas, independientes y perfumerías con farmacia.{red && <> Las {marcaEv} cercanas no son competencia sino canibalización (tarjeta siguiente).</>} La tabla de abajo trae el detalle a 300 m, 500 m y 1 km.</>,
              },
              {
                k: "Canibalización",
                v: !red ? "No aplica" : ev.apertura ? fmtCLP(ev.apertura.origen.propia) : "s/d",
                sub: !red
                  ? "Un local independiente no tiene red propia: todo lo que vende se lo quita a la competencia."
                  : ev.apertura
                    ? `${fmtPct(ev.apertura.pctDesdePropias)} de la venta del sitio se le quita a ${marcaEv} existentes.`
                    : "Venta que el sitio le quitaría a la red propia.",
                ayuda: <>La demanda de la zona no crece porque se abra un local: lo que vende el sitio lo pierden sus vecinas. {red ? <>Esta es la parte que sale de tiendas {marcaEv}; el resto se le quita a la competencia.</> : <>Sin red propia, todo sale de la competencia.</>} El detalle, tienda por tienda, está en "De dónde sale la venta del sitio".</>,
              },
            ].map((c) => (
              <div key={c.k} style={{ background: "#F4F1EA", border: "1px solid #E3DFD3", borderRadius: 8, padding: "10px 12px" }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#0B1A2E" }}>{c.v}</div>
                <div style={{ fontSize: 9.5, color: "#5D6880", marginTop: 2, textTransform: "uppercase", letterSpacing: "0.04em", display: "flex", alignItems: "center" }}>
                  {c.k}{c.ayuda && <Ayuda>{c.ayuda}</Ayuda>}
                </div>
                <div style={{ fontSize: 10, color: "#5D6880", marginTop: 5, lineHeight: 1.4 }}>{c.sub}</div>
              </div>
            ))}
          </div>

          {/* Mapa de entorno + satelital */}
          <Seccion titulo="Entorno competitivo">
            <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div style={{ height: 300, borderRadius: 8, overflow: "hidden", border: "1px solid #E3DFD3" }}>
                <MapContainer
                  center={[ev.vector.centro.lat, ev.vector.centro.lon]}
                  zoom={15}
                  style={{ height: "100%", width: "100%" }}
                  dragging={false}
                  scrollWheelZoom={false}
                  zoomControl={false}
                  attributionControl={false}
                >
                  <TileLayer url={TILES.claro.url} maxNativeZoom={TILES.claro.maxNativeZoom} />
                  {RADIOS_M.map((r) => (
                    <Circle key={r} center={[ev.vector.centro.lat, ev.vector.centro.lon]} radius={r} pathOptions={{ color: "#0B1A2E", weight: 1, fillOpacity: 0.02, dashArray: "4 4" }} />
                  ))}
                  {ev.vector.cercanas.map((c) => (
                    <CircleMarker
                      key={c.farmacia.id}
                      center={[c.farmacia.lat, c.farmacia.lon]}
                      radius={6}
                      pathOptions={{ color: "#fff", weight: 1.5, fillColor: COLORES_CADENA[c.farmacia.cadena], fillOpacity: 0.95 }}
                    >
                      <Tooltip>{etiquetaLocal(c.farmacia)} · {Math.round(c.distanciaM)} m</Tooltip>
                    </CircleMarker>
                  ))}
                  <CircleMarker
                    center={[ev.vector.centro.lat, ev.vector.centro.lon]}
                    radius={9}
                    pathOptions={{ color: "#fff", weight: 2, fillColor: "#C13B3B", fillOpacity: 1 }}
                  />
                </MapContainer>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <img
                  src={urlSatelital(ev.vector.centro, 300, 640, 300)}
                  alt="Vista satelital del sitio (Esri World Imagery)"
                  style={{ width: "100%", height: 144, objectFit: "cover", borderRadius: 8, border: "1px solid #E3DFD3" }}
                />
                {foto ? (
                  <img src={foto} alt="Fachada del sitio" style={{ width: "100%", height: 144, objectFit: "cover", borderRadius: 8, border: "1px solid #E3DFD3" }} />
                ) : (
                  <div
                    className="no-print"
                    onClick={() => inputFoto.current?.click()}
                    style={{ height: 144, borderRadius: 8, border: "1.5px dashed #CBC5B5", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "#8A92A3", fontSize: 11.5, textAlign: "center", padding: 10 }}
                  >
                    {import.meta.env.VITE_MAPILLARY_TOKEN
                      ? "Sin foto de calle en este punto — clic para subir una foto de la fachada"
                      : "Clic para subir una foto de la fachada"}
                  </div>
                )}
                <input ref={inputFoto} type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && subirFoto(e.target.files[0])} />
              </div>
            </div>

            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 14 }}>
              <thead>
                <tr>
                  <th style={cabecera}>Radio</th>
                  <th style={cabecera}>Farmacias</th>
                  <th style={cabecera}>{red ? marcaEv : "Independientes"}</th>
                  <th style={cabecera}>Otras marcas</th>
                  <th style={cabecera}>Población (RM)</th>
                  <th style={cabecera}>Hogares (RM)</th>
                </tr>
              </thead>
              <tbody>
                {ev.vector.radios.map((r) => {
                  const propias = r.porCadena[marcaEv] ?? 0;
                  return (
                    <tr key={r.radioM}>
                      <td style={celda}>{r.radioM} m</td>
                      <td style={celda}>{r.totalFarmacias}</td>
                      <td style={celda}>{propias}</td>
                      <td style={celda}>{r.totalFarmacias - propias}</td>
                      <td style={celda}>{r.poblacion !== null ? r.poblacion.toLocaleString("es-CL") : "s/d"}</td>
                      <td style={celda}>{r.hogares !== null ? r.hogares.toLocaleString("es-CL") : "s/d"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Seccion>

          {/* NSE */}
          <Seccion titulo="Perfil socioeconómico (radio 1 km)">
            <div style={{ fontSize: 11.5, color: "#3E4A61", marginBottom: 8 }}>
              El barrio del sitio es <strong>{ev.vector.nseSitio ?? "s/d"}</strong>
              <Ayuda ancho={340}>
                <b>Nivel socioeconómico (NSE)</b> según la clasificación de AIM Chile, de mayor a menor ingreso:
                <br /><b>AB</b> alto · <b>C1a</b> y <b>C1b</b> medio-alto · <b>C2</b> medio · <b>C3</b> medio-bajo · <b>D</b> bajo · <b>E</b> vulnerable.
                <br /><br />La barra muestra qué parte de los hogares a 1 km es de cada grupo. Es una <b>estimación</b>: cada unidad vecinal toma un grupo según el tramo del Registro Social de Hogares de sus vecinos, ajustado para que cada comuna sume lo que publica AIM (GSE 2023). Un grupo alto suele gastar más en farmacia.
              </Ayuda>
              {" "}y en el radio de 1 km se mezclan estos grupos ({hogaresKm(ev).n.toLocaleString("es-CL")} hogares):
            </div>
            <BarraMixNSE mix={ev.vector.mixNSE} />
          </Seccion>

          {/* Análogos */}
          {ev.prediccion && (
            <Seccion titulo="Tiendas análogas y venta estimada">
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={cabecera}>Tienda análoga</th>
                    <th style={cabecera}>Comuna</th>
                    <th style={cabecera}>Similitud</th>
                    <th style={cabecera}>Venta mensual</th>
                  </tr>
                </thead>
                <tbody>
                  {ev.prediccion.analogos.map((a) => (
                    <tr key={a.tienda.farmacia.id}>
                      <td style={celda}>{etiquetaLocal(a.tienda.farmacia)}</td>
                      <td style={celda}>{a.tienda.farmacia.comuna}</td>
                      <td style={celda}>{fmtPct(a.similitud)}</td>
                      <td style={celda}>{fmtCLP(a.tienda.ventaMensualCLP)}{a.tienda.origenVenta === "estimada" ? " *" : ""}</td>
                    </tr>
                  ))}
                  <tr>
                    <td style={{ ...celda, fontWeight: 700 }} colSpan={3}>Referencia por análogos (ponderada por similitud)</td>
                    <td style={{ ...celda, fontWeight: 700 }}>
                      {fmtCLP(ev.prediccion.ventaEstimadaCLP)}
                      <span style={{ fontWeight: 400, color: "#5D6880" }}> · rango {fmtCLP(ev.prediccion.rangoCLP[0])}–{fmtCLP(ev.prediccion.rangoCLP[1])}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <p style={{ fontSize: 10, color: "#8A92A3", marginTop: 6 }}>
                * Venta estimada por el modelo de demanda (no reportada por la cadena), la misma con que se estima el sitio. Se reemplaza por la venta real al cargarla.
              </p>
            </Seccion>
          )}

          {/* Canibalización */}
          <Seccion titulo="De dónde sale la venta del sitio (modelo Huff)">
            {ev.apertura ? (
              <>
                <div style={{ fontSize: 11.5, color: "#3E4A61", marginBottom: 8 }}>
                  De los <strong>{fmtCLP(ev.apertura.ventaEstimadaMes)}</strong> mensuales que capturaría el sitio,{" "}
                  {red ? <>
                    <strong>{fmtCLP(ev.apertura.origen.propia)} ({fmtPct(ev.apertura.pctDesdePropias)})</strong> saldrían de tiendas {marcaEv} existentes,{" "}
                    {fmtCLP(ev.apertura.origen.otrasCadenas)} de otras cadenas y {fmtCLP(ev.apertura.origen.independientes)} de independientes.
                  </> : <>
                    {fmtCLP(ev.apertura.origen.otrasCadenas)} saldrían de cadenas y {fmtCLP(ev.apertura.origen.independientes)} de otras independientes.
                  </>}
                  La demanda de la zona no crece con la apertura: el sitio se lleva lo que pierden sus vecinas.
                </div>
                {lambdasDisponibles(insumosVentas!.modelo).length > 1 && (
                  <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#5D6880", marginBottom: 8, flexWrap: "wrap" }}>
                    <span>Lealtad a la marca (λ):</span>
                    {lambdasDisponibles(insumosVentas!.modelo).map((l) => (
                      <button key={l} type="button"
                        onClick={() => { setLambda(l); evaluar(ev.sitio, l); }}
                        style={{ padding: "2px 8px", borderRadius: 4, border: "1px solid #C9CFDA", cursor: "pointer",
                          background: l === ev.apertura!.modelo.lambda_marca ? "#0B1A2E" : "white",
                          color: l === ev.apertura!.modelo.lambda_marca ? "white" : "#3E4A61" }}>
                        {l.toLocaleString("es-CL")}{l === insumosVentas!.modelo.lambda_marca ? " (corte)" : ""}
                      </button>
                    ))}
                    <Ayuda>
                      Cuánto se queda el cliente con su marca. Con <b>1</b> el modelo no ve marcas: {unaMarca} nueva le quita a cada vecina en proporción a su cercanía, sea de la cadena que sea. {red
                        ? <>Con un λ <b>menor</b>, quien ya compra en {marcaEv} se cambia a la nueva {marcaEv} antes que quien compra en otra cadena: sube la canibalización propia.</>
                        : <>Con un λ <b>menor</b>, el cliente de una cadena se queda más en su cadena: a un local independiente le cuesta más quitárselo.</>} Es un supuesto, todavía sin calibrar con ventas por local; cada valor tiene su atractivo recalibrado contra el SII.
                    </Ayuda>
                  </div>
                )}
                {ev.apertura.propias.length > 0 ? (
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr>
                        <th style={cabecera}>Tienda propia afectada</th>
                        <th style={cabecera}>Distancia</th>
                        <th style={cabecera}>Venta hoy *</th>
                        <th style={cabecera}>Con el sitio</th>
                        <th style={cabecera}>Impacto</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ev.apertura.propias.slice(0, 6).map((t) => (
                        <tr key={t.farmacia.id}>
                          <td style={celda}>{etiquetaLocal(t.farmacia)}</td>
                          <td style={celda}>{t.distanciaM.toLocaleString("es-CL")} m</td>
                          <td style={celda}>{fmtCLP(t.ventaAntes)}</td>
                          <td style={celda}>{fmtCLP(t.ventaDespues)}</td>
                          <td style={{ ...celda, color: t.pctCanibalizado > 0.15 ? "#C13B3B" : "#3E4A61" }}>−{fmtPct1(t.pctCanibalizado)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p style={{ fontSize: 11.5, color: "#5D6880" }}>{red
                    ? <>Ninguna tienda {marcaEv} pierde venta con este sitio — canibalización nula.</>
                    : <>Un local independiente no tiene red propia que canibalizar.</>}</p>
                )}
                <p style={{ fontSize: 10, color: "#8A92A3", marginTop: 6 }}>
                  * Venta estimada, no reportada por la cadena: demanda de farmacia por hexágono (Censo 2024 × gasto de la IX EPF por grupo socioeconómico, más flujo DTPM en el Gran Santiago), repartida entre las farmacias por distancia (β = {ev.apertura.modelo.beta}, radio {ev.apertura.modelo.radio_m / 1000} km) y atractivo de cada cadena calibrado con las ventas del rubro en el SII.{ev.apertura.modelo.gamma_eje ? <> Un local rodeado de anclas comerciales (supermercado, banco, centro médico…) atrae hasta {(1 + ev.apertura.modelo.gamma_eje).toLocaleString("es-CL")} veces más que sin ellas (supuesto, sin calibrar con ventas por local).</> : null} El cliente elige primero la marca y después el local, con lealtad a la marca λ = {(ev.apertura.modelo.lambda_marca ?? 1).toLocaleString("es-CL")} (supuesto, sin calibrar con ventas por local). Corte {ev.apertura.modelo.fecha_corte}.
                </p>
              </>
            ) : (
              <p style={{ fontSize: 11.5, color: "#5D6880" }}>Sin datos de demanda para este sitio: la estimación de venta y canibalización no está disponible en esta zona.</p>
            )}
          </Seccion>

          {/* Desglose del score */}
          <Seccion titulo="Desglose del score">
            {ev.score ? (
            <table className="tabla-score" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={cabecera}>Componente</th>
                  <th style={cabecera}>Peso</th>
                  <th style={cabecera}>Evaluación</th>
                  <th style={cabecera}>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {ev.score.componentes.map((c) => (
                  <tr key={c.nombre}>
                    <td style={celda}>{c.nombre}</td>
                    <td style={celda}>{fmtPct(c.peso)}</td>
                    <td style={celda}>
                      <div style={{ width: 90, height: 8, background: "#E3DFD3", borderRadius: 4, display: "inline-block", verticalAlign: "middle" }}>
                        <div style={{ width: `${c.valor * 100}%`, height: "100%", background: c.valor >= 0.6 ? "#2D8A6B" : c.valor >= 0.3 ? "#D4A017" : "#C13B3B", borderRadius: 4 }} />
                      </div>
                      <span style={{ marginLeft: 6, fontSize: 11 }}>{fmtPct(c.valor)}</span>
                    </td>
                    <td style={celda}>{c.detalle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
) : (
              <p style={{ fontSize: 11.5, color: "#5D6880" }}>Sin datos de demanda para este sitio: no se calcula el score.</p>
            )}
          </Seccion>

          {/* Pie */}
          <div style={{ marginTop: 24, paddingTop: 10, borderTop: "1px solid #E3DFD3", fontSize: 9.5, color: "#8A92A3", lineHeight: 1.5 }}>
            Fuentes: registro nacional de farmacias MINSAL · Censo 2024 (INE) · NSE estimado por unidad vecinal: tramos del Registro Social de Hogares (bidat.gob.cl) calibrados al GSE AIM Chile 2023 por comuna · venta estimada: IX Encuesta de Presupuestos Familiares (INE), subidas DTPM, ventas del rubro y casas matrices (SII) · anclas comerciales: buscadores de cada cadena, Bencina en Línea (CNE), sucursales bancarias (SII y Google Maps) y establecimientos de salud (DEIS) · imagen satelital Esri World Imagery · geocodificación OpenStreetMap/Nominatim.
            Documento generado por REALI (realidata.cl). Población y hogares por manzana disponibles solo en Región Metropolitana.
          </div>
        </div>
      )}

      {/* Estado vacío */}
      {!ev && estado !== "calculando" && (
        <div className="no-print" style={{ maxWidth: 820, margin: "60px auto", textAlign: "center", color: "#8A92A3", padding: "0 16px" }}>
          <div style={{ fontSize: 40, marginBottom: 10 }}>📍</div>
          <p style={{ fontSize: 13.5 }}>Ingresa la dirección de un local candidato y genera su dosier territorial:<br />competencia, perfil NSE, venta estimada, canibalización, análogos y score.</p>
          <div style={{ marginTop: 22, fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "#5A6478" }}>
            O prueba con un sitio de la muestra
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 10 }}>
            {SITIOS_EJEMPLO.map((s) => (
              <button
                key={s.displayName}
                onClick={() => { setDireccion(s.displayName); evaluar(s); }}
                style={{ padding: "8px 14px", borderRadius: 999, border: "1px solid #CBC5B5", background: "#fff", color: "#0B1A2E", fontSize: 12.5, cursor: "pointer" }}
              >
                {s.displayName}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
