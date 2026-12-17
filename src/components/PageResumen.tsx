import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { Farmacia, CadenaFarmaceutica, DemografiaCenso, MovimientoFarmacia } from "../types";
import { useMovimientos } from "../hooks/useMovimientos";
import { useGseAim } from "../hooks/useGseAim";
import { useSalud } from "../hooks/useCapasVerticales";
import { useCalorHex, type ModoCalor } from "../hooks/useCalorHex";
import { gseEnComunas } from "../utils/territorio";
import { CADENAS, CADENAS_EVALUABLES, CADENA_CLIENTE, tieneRed } from "../constants";
import { conCoordConfiable } from "../utils/coordenadas";
import { claseDe } from "../utils/calorHex";
import { CLASES_SCORE } from "../utils/scoring";
import { ventasBase } from "../utils/ventasHuff";
import {
  ClaveIndicador, PesosDemografia, ZonaTop, gastoZona, indicadoresZona, lecturaScore,
  mediana, participacion, pesoCadenas,
} from "../utils/resumen";
import pesosRaw from "../data/pesos_demografia.json";
import { PALETA_SCORE, fmtMM } from "./CapaCalor";
import MapaResumen, { type Foco } from "./MapaResumen";
import ModalMovimientos, { type FiltroMovimiento } from "./ModalMovimientos";
import {
  BarraNSE, C, Cifra, Encabezado, FilaIndicador, GraficoEdad, GraficoParticipacion, IconoFarmacia, IconoMapa,
  IconoPersonas, LeyendaNSE, MultiSelectCadenas, bajada, etiquetaKPI, fmt, nota, pct0, selector, tarjeta, tituloTarjeta,
} from "./PiezasResumen";
import { useEsMovil } from "../hooks/useEsMovil";

const PESOS: PesosDemografia = pesosRaw;
const CORTES_SCORE = CLASES_SCORE.slice(1).map((c) => c.desde);

interface Props {
  farmacias: Farmacia[];
  /** Las de punto confiable: las que compiten en el modelo de ventas. */
  competencia: Farmacia[];
  demografia: DemografiaCenso[];
}

interface FilaNeto {
  cadena: CadenaFarmaceutica;
  aperturas: number;
  cierres: number;
  neto: number;
}

// No son una marca comparable con una cadena: van relegadas, igual que en PageMovimientos.
const RELEGADAS = new Set<CadenaFarmaceutica>(["Independiente", "Otra"]);
const MIN_FILAS = 4;

/**
 * Resume los movimientos en una fila por marca, ordenada por actividad
 * (aperturas + cierres): una marca con +5/−5 neta 0, pero es la que más rota y
 * tiene que verse arriba. Desempate: neto, luego nombre.
 * Recibe los movimientos ya filtrados por comuna, marca y corte.
 */
function netoPorCadena(movs: MovimientoFarmacia[]): FilaNeto[] {
  const porCadena = new Map<CadenaFarmaceutica, FilaNeto>();
  for (const m of movs) {
    const fila = porCadena.get(m.cadena) ?? { cadena: m.cadena, aperturas: 0, cierres: 0, neto: 0 };
    if (m.movimiento === "apertura") fila.aperturas++;
    else fila.cierres++;
    fila.neto = fila.aperturas - fila.cierres;
    porCadena.set(m.cadena, fila);
  }
  const actividad = (f: FilaNeto) => f.aperturas + f.cierres;
  return [...porCadena.values()].sort((a, b) =>
    Number(RELEGADAS.has(a.cadena)) - Number(RELEGADAS.has(b.cadena)) ||
    actividad(b) - actividad(a) ||
    b.neto - a.neto ||
    a.cadena.localeCompare(b.cadena, "es"));
}

/**
 * Qué filas se listan: todas las marcas con movimiento; las relegadas solo
 * entran a rellenar hasta MIN_FILAS cuando las marcas no alcanzan.
 */
function filasVisibles(filas: FilaNeto[]): FilaNeto[] {
  const marcas = filas.filter((f) => !RELEGADAS.has(f.cadena));
  const relleno = filas.filter((f) => RELEGADAS.has(f.cadena)).slice(0, Math.max(0, MIN_FILAS - marcas.length));
  return [...marcas, ...relleno];
}

const TRAMOS = [
  { edad: "0-14", k: "edad_0_14" }, { edad: "15-29", k: "edad_15_29" }, { edad: "30-44", k: "edad_30_44" },
  { edad: "45-59", k: "edad_45_59" }, { edad: "60+", k: "edad_60_mas" },
] as const;

function FilaZonaTop({ z, conRed, onVer }: { z: ZonaTop; conRed: boolean; onVer: () => void }) {
  const clase = claseDe(z.score, CORTES_SCORE);
  return (
    <button className="rl-hover" title="Ver en el mapa" onClick={onVer}
      style={{ display: "grid", gridTemplateColumns: "34px minmax(0,1fr) auto", gap: 10, alignItems: "center", width: "100%", textAlign: "left", border: "none", borderTop: `1px solid ${C.border}`, background: C.bgCard, padding: "9px 0", cursor: "pointer" }}>
      <span className="num" style={{ background: PALETA_SCORE[clase], color: clase === 3 ? "#fff" : C.text, fontWeight: 700, fontSize: 13, borderRadius: 6, padding: "5px 0", textAlign: "center" }}>{z.score}</span>
      <span style={{ minWidth: 0 }}>
        <span className="m-completo" style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {z.referencia ? `Cerca de ${z.referencia}` : "Sin farmacias a 400 m"}
        </span>
        <span style={{ fontSize: 10.5, color: C.text3 }}>{z.comuna}</span>
      </span>
      <span style={{ textAlign: "right" }}>
        <span className="num" style={{ display: "block", fontSize: 12, fontWeight: 700, color: C.text }}>{fmtMM(z.venta)}/mes</span>
        {conRed && <span style={{ fontSize: 10.5, color: C.text3 }}>{pct0(z.pctPropias * 100)} canibalizado</span>}
      </span>
    </button>
  );
}

export default function PageResumen({ farmacias, competencia, demografia }: Props) {
  const movimientos = useMovimientos();
  const gseAim = useGseAim();
  const salud = useSalud(true);

  // Comunas del dataset cargado, con su CUT. El censo es nacional pero la base de
  // farmacias puede ser una muestra: el universo lo define lo que hay en farmacias.
  const comunas = useMemo(() => {
    const m = new Map<number, string>();
    for (const f of farmacias) if (f.cod_comuna) m.set(f.cod_comuna, f.comuna);
    return [...m.entries()].map(([cut, nombre]) => ({ cut, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [farmacias]);
  const marcasPresentes = useMemo(() => {
    const s = new Set(farmacias.map((f) => f.cadena));
    return CADENAS.filter((c) => s.has(c));
  }, [farmacias]);

  const [cutFiltro, setCutFiltro] = useState<number | null>(null);
  const [cadenasFiltro, setCadenasFiltro] = useState<CadenaFarmaceutica[]>(CADENAS);
  const [cadenaEval, setCadenaEval] = useState<CadenaFarmaceutica>(CADENA_CLIENTE);
  const [modo, setModo] = useState<ModoCalor | null>("score");
  const [foco, setFoco] = useState<Foco | null>(null);
  // En celular el mapa queda más abajo: "ver en el mapa" tiene que llevar hasta él.
  const movil = useEsMovil();
  const mapaRef = useRef<HTMLElement>(null);
  useEffect(() => { if (foco && movil) mapaRef.current?.scrollIntoView({ behavior: "smooth" }); }, [foco, movil]);
  const [modal, setModal] = useState<FiltroMovimiento | null>(null);
  const [corteElegido, setCorteElegido] = useState<string | null>(null);

  const cutsActivos = useMemo(
    () => new Set(cutFiltro != null ? [cutFiltro] : comunas.map((c) => c.cut)),
    [cutFiltro, comunas],
  );
  const nombresActivos = useMemo(
    () => new Set(comunas.filter((c) => cutsActivos.has(c.cut)).map((c) => c.nombre)),
    [comunas, cutsActivos],
  );
  const fComuna = useMemo(
    () => farmacias.filter((f) => f.cod_comuna != null && cutsActivos.has(f.cod_comuna)),
    [farmacias, cutsActivos],
  );
  const fMarca = useMemo(() => fComuna.filter((f) => cadenasFiltro.includes(f.cadena)), [fComuna, cadenasFiltro]);
  // KPIs y tablas cuentan todo; el mapa (y su encuadre) solo lo de punto confiable.
  const enMapa = useMemo(() => conCoordConfiable(fMarca), [fMarca]);
  const encuadre = useMemo(() => conCoordConfiable(fComuna), [fComuna]);
  const dComuna = useMemo(() => demografia.filter((d) => cutsActivos.has(Number(d.cod_comuna))), [demografia, cutsActivos]);

  // ── Modelo: score por celda y venta estimada de cada local ──
  const calor = useCalorHex(modo, competencia, cadenaEval, { cuts: cutsActivos, siempreScore: true });
  const { insumos, zonas, scores, faltaComuna } = calor;
  const [ventas, setVentas] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    if (!insumos || faltaComuna || competencia.length === 0) return;
    // fuera del render: con el país cargado toma varios segundos
    const t = setTimeout(() => setVentas(ventasBase(competencia, insumos.zonas, insumos.rural, insumos.modelo)), 0);
    return () => clearTimeout(t);
  }, [insumos, faltaComuna, competencia]);

  const lectura = useMemo(
    () => (zonas && scores ? lecturaScore(zonas, scores, encuadre) : null),
    [zonas, scores, encuadre],
  );
  const gasto = useMemo(() => (insumos ? gastoZona(insumos.zonas, insumos.rural, cutsActivos) : null), [insumos, cutsActivos]);
  const gastoResidente = useMemo(() => (insumos ? gastoZona(insumos.zonas, insumos.rural, cutsActivos, true) : null), [insumos, cutsActivos]);
  const ventaLocal = useMemo(
    () => (ventas ? mediana(fMarca.flatMap((f) => ventas.get(f.id) ?? [])) : null),
    [ventas, fMarca],
  );

  // ── Demografía ──
  const pob = useMemo(() => dComuna.reduce((a, d) => a + d.poblacion, 0), [dComuna]);
  const hogares = useMemo(() => dComuna.reduce((a, d) => a + d.hogares, 0), [dComuna]);
  const habPorFarmacia = fComuna.length > 0 && pob > 0 ? Math.round(pob / fComuna.length) : null;
  const etaria = useMemo(
    () => (pob > 0 ? TRAMOS.map(({ edad, k }) => ({ edad, pct: (dComuna.reduce((a, d) => a + d[k], 0) / pob) * 100 })) : []),
    [dComuna, pob],
  );
  // NSE: GSE AIM 2023 por comuna, ponderado por hogares del censo
  const hogaresPorCut = useMemo(() => new Map(demografia.map((d) => [Number(d.cod_comuna), d.hogares])), [demografia]);
  const nse = useMemo(() => gseEnComunas(gseAim, hogaresPorCut, cutsActivos), [gseAim, hogaresPorCut, cutsActivos]);
  const nseChile = useMemo(() => gseEnComunas(gseAim, hogaresPorCut, new Set(hogaresPorCut.keys())), [gseAim, hogaresPorCut]);
  const nMedicos = useMemo(() => (salud.datos
    ? salud.datos.filter((e) => (e.formato === "centro_medico" || e.formato === "clinica")
      && (e.estado ?? "activa") === "activa" && e.cod_comuna != null && cutsActivos.has(e.cod_comuna)).length
    : null), [salud.datos, cutsActivos]);

  const indicadores = useMemo(
    () => indicadoresZona(dComuna, nse, gastoResidente, nMedicos, PESOS),
    [dComuna, nse, gastoResidente, nMedicos],
  );
  // La escolaridad pesa, pero dice lo mismo que el NSE: va como nota.
  const prioritarios = indicadores.filter((i) => i.conSenal && i.clave !== "escolaridad");
  const maxPeso = Math.max(...indicadores.map((i) => Math.abs(i.peso)));
  const de = (k: ClaveIndicador) => indicadores.find((i) => i.clave === k)!;
  const mayores = de("mayores60"), escolaridad = de("escolaridad");

  // ── Mercado ──
  const filasPart = useMemo(() => participacion(fComuna, ventas), [fComuna, ventas]);
  const filasPartVisibles = useMemo(() => filasPart.filter((f) => cadenasFiltro.includes(f.cadena)), [filasPart, cadenasFiltro]);
  const cadenas = useMemo(() => pesoCadenas(fComuna, ventas), [fComuna, ventas]);
  const temporales = useMemo(() => fMarca.filter((f) => f.estado === "cerrada_temporal").length, [fMarca]);
  const corte = farmacias[0]?.fecha_corte ?? "";

  // Movimientos: por defecto, el último corte con diff; también todos juntos.
  // movimientos.csv no trae CUT, así que se cruza por nombre de comuna del maestro.
  const cortes = useMemo(() => [...new Set(movimientos.map((m) => m.mes_deteccion))].sort().reverse(), [movimientos]);
  const corteMov = corteElegido ?? cortes[0] ?? "";
  const movsFiltrados = useMemo(
    () => movimientos.filter((m) => (corteMov === "todos" || m.mes_deteccion === corteMov)
      && nombresActivos.has(m.comuna) && cadenasFiltro.includes(m.cadena)),
    [movimientos, corteMov, nombresActivos, cadenasFiltro],
  );
  const filasNeto = useMemo(() => netoPorCadena(movsFiltrados), [movsFiltrados]);
  const filasTabla = useMemo(() => filasVisibles(filasNeto), [filasNeto]);
  // El total cuenta todo el corte, también las relegadas que no se listan.
  const aperturas = filasNeto.reduce((a, r) => a + r.aperturas, 0);
  const cierres = filasNeto.reduce((a, r) => a + r.cierres, 0);
  const periodo = corteMov === "todos" ? `Cortes ${cortes[cortes.length - 1]} a ${cortes[0]}` : `Corte ${corteMov}`;

  const cerrarModal = useCallback(() => setModal(null), []);
  const ubicar = useCallback((m: MovimientoFarmacia) => {
    setModal(null);
    setFoco({ lat: m.lat, lon: m.lon, etiqueta: `${m.movimiento === "apertura" ? "Apertura" : "Cierre"} · ${m.cadena}` });
  }, []);

  const signo = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  const colorNeto = (n: number) => (n > 0 ? C.green : n < 0 ? C.red : C.text3);
  const conRed = tieneRed(cadenaEval);
  const espera = faltaComuna ? "Elige comuna" : calor.error ? "s/d" : "…";

  return (
    <div className="pagina" style={{ flex: 1, padding: "18px 24px 32px", overflowY: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 12, flexWrap: "wrap" }}>
        <p style={{ fontSize: 13, color: C.text2, margin: 0 }}>
          {cutFiltro != null ? comunas.find((c) => c.cut === cutFiltro)?.nombre
            : comunas.length <= 3 ? comunas.map((c) => c.nombre).join(" y ") : `${comunas.length} comunas`}
          {corte && ` · corte ${corte}`}
        </p>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600, color: C.text2 }}>
          Comuna
          <select value={cutFiltro ?? ""} style={{ ...selector, fontSize: 12, padding: "6px 8px" }}
            onChange={(e) => { setCutFiltro(e.target.value ? Number(e.target.value) : null); setFoco(null); }}>
            <option value="">Todas ({comunas.length})</option>
            {comunas.map((c) => <option key={c.cut} value={c.cut}>{c.nombre}</option>)}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.15fr)] gap-6 items-start">

        {/* Columna 1: demografía, ordenada por lo que acompaña a las farmacias */}
        <section className="order-3 md:order-none" style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Encabezado icono={<IconoPersonas />} titulo="Demografía" color={C.accent} />

          <div className="cifras" style={{ ...tarjeta, display: "grid", gridTemplateColumns: "repeat(3, auto)", justifyContent: "space-between", gap: 10 }}>
            <Cifra etiqueta="Habitantes" valor={fmt(pob)} tam={15.5} />
            <Cifra etiqueta="Hogares" valor={fmt(hogares)} tam={15.5} />
            <Cifra etiqueta="Hab. por farmacia" valor={habPorFarmacia != null ? fmt(habPorFarmacia) : "s/d"} tam={15.5} />
          </div>

          <div style={tarjeta}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 }}>
              <div style={tituloTarjeta}>Qué pesa para una farmacia</div>
              <div style={{ fontSize: 10.5, color: C.text3 }}>Peso</div>
            </div>
            {prioritarios.map((i) => <FilaIndicador key={i.clave} i={i} max={maxPeso} />)}
            <div style={nota}>
              Peso: cuánto va de la mano cada dato con tener más farmacias por habitante (correlación, de −1 a 1,
              en {PESOS.comunas} comunas de más de {fmt(PESOS.min_poblacion / 1000)} mil habitantes). No prueba causa.
            </div>
          </div>

          <div style={tarjeta}>
            <div style={tituloTarjeta}>Hogares por nivel socioeconómico</div>
            {nse.hogaresConDato > 0 ? (<>
              <div style={{ marginTop: 10 }}><BarraNSE data={nse.data} alto={22} /></div>
              <LeyendaNSE data={nse.data} />
              <div style={{ fontSize: 10.5, color: C.text3, margin: "10px 0 3px" }}>Chile</div>
              <BarraNSE data={nseChile.data} alto={8} />
            </>) : <div style={{ fontSize: 12, color: C.text3, marginTop: 8 }}>Sin datos NSE</div>}
          </div>

          <div style={tarjeta}>
            <div style={tituloTarjeta}>Edad de la población</div>
            {mayores.valor != null && (
              <div style={bajada}>
                <b style={{ color: C.text }}>{fmt(mayores.valor)}% tiene 60 años o más</b>; en Chile, {fmt(mayores.chile)}%.
              </div>
            )}
            <GraficoEdad data={etaria} />
            <div style={nota}>
              La edad va sin peso: entre comunas, tener más mayores no va con tener más farmacias ({fmt(mayores.peso, 2)},
              indistinguible del azar).
            </div>
          </div>

          <div style={{ ...nota, marginTop: 0 }}>
            Escolaridad promedio: {escolaridad.valor != null ? `${fmt(escolaridad.valor, 1)} años` : "s/d"}. Pesa {fmt(escolaridad.peso, 2)},
            pero repite lo que dice el NSE y por eso no se lista. Fuentes: Censo 2024 (INE), GSE AIM 2023, DEIS, EPF y SII.
          </div>
        </section>

        {/* Columna 2: mercado farmacéutico */}
        <section style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Encabezado icono={<IconoFarmacia />} titulo="Mercado farmacéutico" color={C.green}>
            <MultiSelectCadenas opciones={marcasPresentes} selected={cadenasFiltro} onChange={setCadenasFiltro} />
          </Encabezado>

          <div className="cifras" style={{ ...tarjeta, display: "grid", gridTemplateColumns: "repeat(3, auto)", justifyContent: "space-between", gap: 14 }}>
            <Cifra etiqueta="Locales" valor={fmt(fMarca.length)} detalle={temporales > 0 ? `${temporales} cerrados temp.` : undefined} tam={17} />
            <Cifra etiqueta="Demanda de la zona" valor={gasto != null ? fmtMM(gasto) : espera} detalle="estimada al mes" tam={17} />
            <Cifra etiqueta="Venta de un local típico" valor={ventaLocal != null ? fmtMM(ventaLocal) : espera} detalle="mediana al mes" tam={17} />
          </div>

          <div style={tarjeta}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={tituloTarjeta}>Dónde abrir un local nuevo</div>
              <select value={cadenaEval} style={selector} aria-label="Marca que se evalúa"
                title="Su red propia es la que se canibaliza; las demás son competencia"
                onChange={(e) => { setCadenaEval(e.target.value as CadenaFarmaceutica); setFoco(null); }}>
                {CADENAS_EVALUABLES.map((c) => <option key={c} value={c}>{c === "Independiente" ? "Farmacia independiente" : c}</option>)}
              </select>
            </div>
            {lectura ? (<>
              <div className="cifras" style={{ display: "grid", gridTemplateColumns: "repeat(3, auto)", justifyContent: "space-between", gap: 14, marginTop: 14 }}>
                <Cifra etiqueta={`Score ${CLASES_SCORE[2].desde} o más`} valor={fmt(lectura.porClase[2] + lectura.porClase[3])} detalle={`de ${fmt(lectura.celdas)} celdas`} />
                <Cifra etiqueta="Venta esperada" valor={fmtMM(lectura.ventaMediana)} detalle="al mes, celda mediana" />
                <Cifra etiqueta="Canibalización" valor={conRed ? pct0(lectura.canibalizacionMediana * 100) : "No aplica"} detalle={conRed ? `sale de otras ${cadenaEval}` : "sin red propia"} />
              </div>
              <div style={{ display: "flex", gap: 2, height: 10, marginTop: 14 }}>
                {lectura.porClase.map((n, i) => n > 0 && (
                  <div key={i} title={`${CLASES_SCORE[i].clasificacion}: ${n} celdas`} style={{ flex: n, background: PALETA_SCORE[i], borderRadius: 3 }} />
                ))}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 12px", marginTop: 6 }}>
                {CLASES_SCORE.map((c, i) => (
                  <span key={c.desde} style={{ fontSize: 10.5, color: C.text2, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: PALETA_SCORE[i] }} />
                    {c.clasificacion} <b className="num">{lectura.porClase[i]}</b>
                  </span>
                ))}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: C.text2, margin: "16px 0 4px" }}>Las mejores zonas</div>
              {lectura.top.map((z) => (
                <FilaZonaTop key={z.h3} z={z} conRed={conRed}
                  onVer={() => { setModo("score"); setFoco({ lat: z.lat, lon: z.lon, etiqueta: `Score ${z.score}` }); }} />
              ))}
            </>) : (
              <div style={{ fontSize: 12, color: C.text3, marginTop: 12 }}>
                {faltaComuna ? "Elige una comuna para calcular el score: con todo el país tomaría varios minutos."
                  : calor.error ? "No se pudo calcular el score."
                  : calor.progreso ? `Calculando ${calor.progreso.hechas} de ${calor.progreso.total} celdas…` : "Calculando…"}
              </div>
            )}
          </div>

          <div style={tarjeta}>
            <div style={tituloTarjeta}>Participación por marca</div>
            <div style={bajada}>
              {cadenas
                ? <>Las cadenas son el {fmt(cadenas.pctLocales)}% de los locales y hacen el <b style={{ color: C.text }}>{fmt(cadenas.pctVenta)}% de la venta estimada</b>.</>
                : "Porcentaje de los locales y de la venta estimada de la zona."}
            </div>
            <GraficoParticipacion filas={filasPartVisibles} conVenta={!!ventas} />
            <div style={nota}>
              Porcentajes sobre toda la zona. La venta es una estimación del modelo REALI, no un dato de las cadenas.
              {filasPartVisibles.some((f) => f.cadena === "Knop") && " La de Knop probablemente está sobreestimada: el SII no la separa de Salcobrand."}
              {filasPartVisibles.some((f) => f.cadena === "Otra") && " Otra son locales institucionales: no compiten por la venta."}
            </div>
          </div>

          <div style={tarjeta}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={tituloTarjeta}>Aperturas y cierres</div>
              {cortes.length > 0 && (
                <select value={corteMov} onChange={(e) => setCorteElegido(e.target.value)} style={selector} aria-label="Corte">
                  {cortes.map((c) => <option key={c} value={c}>{c}</option>)}
                  <option value="todos">Todos los cortes</option>
                </select>
              )}
            </div>
            {filasNeto.length === 0 ? (
              <div style={{ fontSize: 12, color: C.text3, marginTop: 12 }}>
                {cortes.length > 0 ? "Sin movimientos en la selección." : "Sin corte con diff todavía."}
              </div>
            ) : (<>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, margin: "12px 0 10px" }}>
                {([["apertura", "Aperturas", aperturas, C.green, "▲"], ["cierre", "Cierres", cierres, C.red, "▼"]] as const).map(([k, lbl, n, col, flecha]) => (
                  <button key={k} onClick={() => setModal(k)} className="rl-raise" title={`Ver el listado de ${lbl.toLowerCase()}`}
                    style={{ textAlign: "left", border: `1px solid ${C.border}`, borderRadius: 10, background: C.bgCard, padding: "10px 12px", cursor: "pointer" }}>
                    <span style={{ ...etiquetaKPI, display: "block" }}>{lbl}</span>
                    <span className="num" style={{ fontSize: 20, fontWeight: 700, color: C.text }}><span style={{ color: col, fontSize: 13 }}>{flecha}</span> {n}</span>
                  </button>
                ))}
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ color: C.text3, fontSize: 10.5 }}>
                    <th style={{ textAlign: "left", fontWeight: 500, paddingBottom: 4 }}>Marca</th>
                    <th style={{ textAlign: "right", fontWeight: 500 }}>Abren</th>
                    <th style={{ textAlign: "right", fontWeight: 500 }}>Cierran</th>
                    <th style={{ textAlign: "right", fontWeight: 500 }}>Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {filasTabla.map((r) => (
                    <tr key={r.cadena} style={{ borderTop: `1px solid ${C.border}`, fontWeight: 500, color: C.text2 }}>
                      <td style={{ padding: "6px 0" }}>{r.cadena}</td>
                      <td className="num" style={{ textAlign: "right" }}>{r.aperturas}</td>
                      <td className="num" style={{ textAlign: "right" }}>{r.cierres}</td>
                      <td className="num" style={{ textAlign: "right", fontWeight: 700, color: colorNeto(r.neto) }}>{signo(r.neto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button onClick={() => setModal("todos")}
                style={{ border: "none", background: "transparent", padding: 0, marginTop: 10, color: C.accentText, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                Ver listado con direcciones
              </button>
            </>)}
            <div style={nota}>
              {filasNeto.length > filasTabla.length && "Los totales incluyen independientes y otras, que no se listan. "}
              {filasNeto.some((f) => f.cadena === "Maicao" && f.cierres > 0) && "En Maicao lo que cierra es la farmacia: la tienda puede seguir abierta. "}
              El corte es el mes en que el registro mostró el cambio, no la fecha de inauguración.
            </div>
          </div>
        </section>

        {/* Columna 3: mapa, fijo mientras se recorren las otras dos */}
        <section ref={mapaRef} className="order-2 md:order-none lg:col-span-2 xl:col-span-1 xl:sticky xl:top-0" style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
          <Encabezado icono={<IconoMapa />} titulo="Mapa" color={C.text} />
          <div style={{ ...tarjeta, padding: 0, height: movil ? "62vh" : "calc(100vh - 190px)", minHeight: movil ? 380 : 440, overflow: "hidden" }}>
            <MapaResumen puntos={enMapa} encuadre={encuadre} sinPunto={fMarca.length - enMapa.length} modo={modo} onModo={setModo}
              cadena={cadenaEval} calor={calor} clave={String(cutFiltro ?? "todas")} foco={foco} />
          </div>
        </section>
      </div>

      {modal && <ModalMovimientos movimientos={movsFiltrados} periodo={periodo} inicial={modal} onCerrar={cerrarModal} onUbicar={ubicar} />}
    </div>
  );
}
