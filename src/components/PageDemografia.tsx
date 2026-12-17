import { useEffect, useMemo, useRef, useState } from "react";
import { DemografiaCenso, Farmacia } from "../types";
import { useGseAim } from "../hooks/useGseAim";
import { useIgvust } from "../hooks/useIgvust";
import { useSalud } from "../hooks/useCapasVerticales";
import { useModeloVentas } from "../hooks/useModeloVentas";
import { useCapaNSE, useManzanasRM } from "../hooks/useGeoCapas";
import { gseEnComunas } from "../utils/territorio";
import { PesosDemografia, gastoZona, indicadoresZona } from "../utils/resumen";
import {
  Barrio, FilaCuartil, accesoPorNivel, barrios as calculaBarrios, esAccesoFijo, esRegistrada, leerCuartiles,
  medirManzanas, resumenAcceso,
} from "../utils/acceso";
import pesosRaw from "../data/pesos_demografia.json";
import accesoRaw from "../data/acceso_vulnerabilidad.json";
import MapaDemografia from "./MapaDemografia";
import { C, Cifra, LeyendaNSE, bajada, fmt, nota, pct0, selector, tarjeta, tituloTarjeta } from "./PiezasResumen";
import {
  AccesoPorNSE, CuartilesVulnerabilidad, EdadesVsChile, FilaComuna, ListaBarrios, NSEPorComuna, TablaComunas, TiposPorCuartil,
} from "./PiezasDemografia";
import { useEsMovil } from "../hooks/useEsMovil";

const PESOS: PesosDemografia = pesosRaw;
const CUARTILES = leerCuartiles(accesoRaw.cuartiles as FilaCuartil[]);
const { chile: ACCESO_CHILE, indh: INDH } = accesoRaw;
const NACIONAL = {
  poblacion: CUARTILES.reduce((s, f) => s + f.poblacion, 0),
  farmacias: CUARTILES.reduce((s, f) => s + f.farmacias, 0),
  sinNada: CUARTILES.reduce((s, f) => s + f.comunas_sin_farmacia - f.comunas_solo_almacen, 0),
  soloAlmacen: CUARTILES.reduce((s, f) => s + f.comunas_solo_almacen, 0),
};
const POR_10MIL_CHILE = (NACIONAL.farmacias / NACIONAL.poblacion) * 10_000;

// Con toda la RM cargada son 48 mil polígonos: el mapa espera a que se elija una comuna.
const MAX_MANZANAS_MAPA = 12_000;
const TOP_BARRIOS = 6;
const TRAMOS = [
  { edad: "0-14", k: "edad_0_14" }, { edad: "15-29", k: "edad_15_29" }, { edad: "30-44", k: "edad_30_44" },
  { edad: "45-59", k: "edad_45_59" }, { edad: "60+", k: "edad_60_mas" },
] as const;

const titulo: React.CSSProperties = { fontSize: 16, fontWeight: 800, color: C.text, margin: "26px 0 10px" };
const aviso: React.CSSProperties = { ...bajada, padding: 24, textAlign: "center" };

interface Props { farmacias: Farmacia[]; demografia: DemografiaCenso[] }

export default function PageDemografia({ farmacias, demografia }: Props) {
  const gseAim = useGseAim();
  const igvust = useIgvust();
  const salud = useSalud(true);
  const { data: insumos } = useModeloVentas(true);
  const { data: manzanas, error: errorManzanas } = useManzanasRM(true);
  const { data: capaNSE, error: errorNSE } = useCapaNSE(true);

  // El censo es nacional y las farmacias pueden ser una muestra: el universo
  // son las comunas (por CUT) con farmacias cargadas.
  const comunas = useMemo(() => {
    const m = new Map<number, string>();
    for (const f of farmacias) if (f.cod_comuna) m.set(f.cod_comuna, f.comuna);
    return new Map([...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "es")));
  }, [farmacias]);

  const [cutFiltro, setCutFiltro] = useState<number | null>(null);
  const [barrio, setBarrio] = useState<Barrio | null>(null);
  // En celular la lista de barrios queda bajo el mapa: al elegir uno, se vuelve a él.
  const movil = useEsMovil();
  const mapaRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (barrio && movil) mapaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [barrio, movil]);
  const cuts = useMemo(() => new Set(cutFiltro != null ? [cutFiltro] : comunas.keys()), [cutFiltro, comunas]);

  // ── Barrio a barrio ──
  const medidas = useMemo(
    () => (manzanas && capaNSE && farmacias.length ? medirManzanas(manzanas, capaNSE, farmacias, cuts) : null),
    [manzanas, capaNSE, farmacias, cuts],
  );
  const acceso = useMemo(() => (medidas ? resumenAcceso(medidas) : null), [medidas]);
  const porNivel = useMemo(() => (medidas ? accesoPorNivel(medidas) : null), [medidas]);
  const listaBarrios = useMemo(() => (medidas ? calculaBarrios(medidas) : []), [medidas]);
  const conGenteLejos = listaBarrios.filter((b) => b.lejos > 0);
  const enBorde = useMemo(() => medidas?.reduce((s, m) => s + (m.borde ? m.pob : 0), 0) ?? 0, [medidas]);
  const enMapa = useMemo(() => farmacias.filter((f) => esAccesoFijo(f) && f.cod_comuna != null && cuts.has(f.cod_comuna)), [farmacias, cuts]);

  // ── Comunas ──
  const hogaresPorCut = useMemo(() => new Map(demografia.map((d) => [Number(d.cod_comuna), d.hogares])), [demografia]);
  const nseChile = useMemo(() => gseEnComunas(gseAim, hogaresPorCut, new Set(hogaresPorCut.keys())), [gseAim, hogaresPorCut]);
  const filas = useMemo<FilaComuna[]>(() => {
    const registradas = new Map<number, number>(), medicos = new Map<number, number>();
    for (const f of farmacias) if (f.cod_comuna && esRegistrada(f)) registradas.set(f.cod_comuna, (registradas.get(f.cod_comuna) ?? 0) + 1);
    for (const e of salud.datos ?? []) {
      if (e.cod_comuna != null && (e.formato === "centro_medico" || e.formato === "clinica") && (e.estado ?? "activa") === "activa") {
        medicos.set(e.cod_comuna, (medicos.get(e.cod_comuna) ?? 0) + 1);
      }
    }
    return demografia.filter((d) => comunas.has(Number(d.cod_comuna)) && d.poblacion > 0).map((d) => {
      const cut = Number(d.cod_comuna), solo = new Set([cut]);
      const nse = gseEnComunas(gseAim, hogaresPorCut, solo);
      const gasto = insumos ? gastoZona(insumos.zonas, insumos.rural, solo, true) : null;
      return {
        cut, nombre: d.nombre_comuna, poblacion: d.poblacion, nse, cuartil: igvust.get(cut)?.cuartil ?? null,
        por10mil: ((registradas.get(cut) ?? 0) / d.poblacion) * 10_000,
        indicadores: indicadoresZona([d], nse, gasto, salud.datos ? medicos.get(cut) ?? 0 : null, PESOS),
      };
    }).sort((a, b) => (b.por10mil ?? 0) - (a.por10mil ?? 0));
  }, [farmacias, demografia, comunas, salud.datos, insumos, gseAim, igvust, hogaresPorCut]);
  const activas = filas.filter((f) => cuts.has(f.cut));

  // ── Zona ──
  const zona = useMemo(() => {
    const d = demografia.filter((x) => cuts.has(Number(x.cod_comuna)));
    const pob = d.reduce((s, x) => s + x.poblacion, 0), pais = demografia.reduce((s, x) => s + x.poblacion, 0);
    const n = farmacias.filter((f) => f.cod_comuna != null && cuts.has(f.cod_comuna) && esRegistrada(f)).length;
    return {
      pob, n,
      edades: pob > 0 ? TRAMOS.map(({ edad, k }) => ({
        edad, zona: (d.reduce((s, x) => s + x[k], 0) / pob) * 100, chile: (demografia.reduce((s, x) => s + x[k], 0) / pais) * 100,
      })) : [],
    };
  }, [demografia, farmacias, cuts]);
  const propios = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const f of activas) if (f.cuartil != null) m.set(f.cuartil, [...(m.get(f.cuartil) ?? []), f.nombre]);
    return m;
  }, [activas]);

  if (farmacias.length === 0 || demografia.length === 0) {
    return <div style={{ flex: 1, ...aviso }}>Cargando datos demográficos…</div>;
  }

  const [q1, , , q4] = CUARTILES;
  const alto = porNivel?.find((n) => n.nivel === "alto")?.acceso, bajo = porNivel?.find((n) => n.nivel === "bajo")?.acceso;
  const tituloBarrios = alto && bajo
    ? `Al ${pct0(alto.pctCerca)} de la gente de barrios altos le queda cerca una farmacia; en los bajos, al ${pct0(bajo.pctCerca)}`
    : acceso ? `Al ${pct0(acceso.pctCerca)} de la gente le queda una farmacia a menos de 500 m` : "Distancia a la farmacia";
  const sinManzanas = medidas != null && medidas.length === 0;
  const cargandoMapa = !medidas && !errorManzanas && !errorNSE;

  return (
    <div className="pagina" style={{ flex: 1, overflowY: "auto", background: "#F4F1EA", padding: "18px 24px 32px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <p style={{ ...bajada, margin: 0, fontSize: 12.5 }}>Quién vive en la zona, qué tan cerca le queda una farmacia y cómo se compara con el país.</p>
        <select aria-label="Comuna" value={cutFiltro ?? ""} style={selector}
          onChange={(e) => { setCutFiltro(e.target.value ? Number(e.target.value) : null); setBarrio(null); }}>
          <option value="">Todas las comunas ({comunas.size})</option>
          {[...comunas].map(([cut, n]) => <option key={cut} value={cut}>{n}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" style={{ ...tarjeta }}>
        <Cifra tam={24} etiqueta="Población" valor={fmt(zona.pob)} detalle="Censo 2024" />
        <Cifra tam={24} etiqueta="Tienen farmacia a menos de 500 m" valor={acceso ? pct0(acceso.pctCerca) : "s/d"} detalle={`Chile urbano ${pct0(ACCESO_CHILE.pct_cerca)}`} />
        <Cifra tam={24} etiqueta="Farmacias por 10 mil habitantes" valor={zona.pob > 0 ? fmt((zona.n / zona.pob) * 10_000, 1) : "s/d"} detalle={`${fmt(zona.n)} farmacias · Chile ${fmt(POR_10MIL_CHILE, 1)}`} />
        <Cifra tam={24} etiqueta="Cuartil de vulnerabilidad" valor={[...propios.keys()].sort().join(" y ") || "s/d"} detalle="1 = más vulnerable, 4 = menos (IGVUST)" />
      </div>

      {/* ── Barrio a barrio ── */}
      <h2 style={titulo}>Barrio a barrio: quién tiene la farmacia cerca</h2>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
        <div ref={mapaRef} style={{ ...tarjeta, padding: 0, overflow: "hidden", minHeight: movil ? 420 : 520, position: "relative", isolation: "isolate" }}>
          <div style={{ position: "absolute", inset: 0 }}>
            {medidas && medidas.length > 0 && medidas.length <= MAX_MANZANAS_MAPA && manzanas
              ? <MapaDemografia manzanas={manzanas} medidas={medidas} farmacias={enMapa} barrio={barrio} clave={String(cutFiltro)} />
              : <div style={{ ...aviso, marginTop: 180 }}>
                  {cargandoMapa ? "Midiendo manzanas…"
                    : errorManzanas || errorNSE ? "No se pudieron cargar las manzanas del censo."
                    : sinManzanas ? "Las manzanas censales están cargadas solo para la Región Metropolitana."
                    : "Elige una comuna para ver sus manzanas."}
                </div>}
          </div>
        </div>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <div style={tarjeta}>
            <div style={tituloTarjeta}>{tituloBarrios}</div>
            <div style={bajada}>Personas con una farmacia a menos de 500 m, según el NSE de su barrio. La marca es Chile.</div>
            {porNivel && !sinManzanas && <AccesoPorNSE filas={porNivel} chile={ACCESO_CHILE.nse} />}
          </div>
          <div style={tarjeta}>
            <div style={tituloTarjeta}>{conGenteLejos.length > 0 ? "Barrios con más gente lejos de una farmacia" : "Ningún barrio con gente lejos de una farmacia"}</div>
            {conGenteLejos.length > 0 && <div style={bajada}>Elige uno para verlo en el mapa.</div>}
            <ListaBarrios barrios={conGenteLejos.slice(0, TOP_BARRIOS)} nombres={comunas} elegido={barrio?.uv ?? null} onElegir={setBarrio} />
            {enBorde > 0 && (
              <div style={nota}>No cuenta a {fmt(enBorde)} personas que viven junto al límite de lo cargado: pueden tener una farmacia en la comuna vecina.</div>
            )}
          </div>
        </div>
      </div>
      <div style={nota}>
        Distancia en línea recta desde el centro de cada manzana (Censo 2024) a la farmacia activa más cercana del registro MINSAL; caminando es más. El NSE es el grupo estimado de la unidad vecinal, no el de cada hogar.
      </div>

      {/* ── Vulnerabilidad: la mirada del INDH ── */}
      <h2 style={titulo}>Vulnerabilidad: la mirada del INDH, con población y distancia</h2>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4">
        <div style={tarjeta}>
          <div style={tituloTarjeta}>Las comunas menos vulnerables tienen {fmt(q4.por10mil / q1.por10mil, 1)} veces las farmacias por habitante de las más vulnerables</div>
          <div style={bajada}>Las comunas de Chile en cuatro grupos iguales, según el índice de vulnerabilidad del Ministerio de Desarrollo Social.</div>
          <CuartilesVulnerabilidad filas={CUARTILES} propios={propios} />
          <div style={nota}>
            El Informe Anual 2026 del INDH (pp. 121-122, datos de enero) cuenta {fmt(INDH.q4)} de {fmt(INDH.total)} farmacias en el grupo menos vulnerable ({fmt(INDH.pct_q4, 1)}%) y {fmt(INDH.q1)} en el más vulnerable ({fmt(INDH.pct_q1)}%). Con nuestro corte {accesoRaw.fecha_corte} da {fmt(q4.pctFarmacias, 1)}% y {fmt(q1.pctFarmacias, 1)}%. Son fuentes y fechas distintas: se comparan los repartos, no los totales. La distancia cubre solo zonas urbanas y aldeas; en el campo es mayor.
          </div>
        </div>
        <div style={tarjeta}>
          <div style={tituloTarjeta}>El almacén farmacéutico es el que llega a las comunas más vulnerables</div>
          <div style={{ ...bajada, marginBottom: 8 }}>Cómo se reparte cada tipo de local entre los cuatro grupos de comunas.</div>
          <TiposPorCuartil filas={CUARTILES} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.border}` }}>
            <Cifra etiqueta="Comunas sin farmacia ni almacén" valor={fmt(NACIONAL.sinNada)} detalle={`INDH, enero: ${INDH.comunas_sin_farmacia}`} />
            <Cifra etiqueta="Comunas con solo un almacén" valor={fmt(NACIONAL.soloAlmacen)} detalle={`INDH, enero: ${INDH.comunas_solo_almacen}`} />
          </div>
        </div>
      </div>

      {/* ── Comunas ── */}
      <h2 style={titulo}>Comuna a comuna: lo que acompaña a las farmacias</h2>
      <div style={tarjeta}>
        <div style={tituloTarjeta}>Los datos van de izquierda a derecha según cuánto pesan</div>
        <div style={bajada}>El peso es la correlación de cada dato con las farmacias por habitante en {PESOS.comunas} comunas. Dice qué las acompaña, no qué las hace vender.</div>
        <TablaComunas filas={filas} chile={{ poblacion: NACIONAL.poblacion, por10mil: POR_10MIL_CHILE }} activas={cuts} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" style={{ marginTop: 16 }}>
        <div style={tarjeta}>
          <div style={tituloTarjeta}>Nivel socioeconómico de los hogares</div>
          <div style={bajada}>GSE AIM 2023 por comuna, ponderado por hogares del Censo 2024.</div>
          <NSEPorComuna filas={[...activas.slice(0, 10), { nombre: "Chile", nse: nseChile }]} />
          <div style={{ marginTop: 10, fontSize: 10.5, color: C.text3 }}>Chile</div>
          <LeyendaNSE data={nseChile.data} />
        </div>
        <div style={tarjeta}>
          <div style={tituloTarjeta}>Edades</div>
          <div style={bajada}>La barra es la zona, la marca es Chile. Última columna: diferencia en puntos.</div>
          <EdadesVsChile filas={zona.edades} />
          <div style={nota}>La población de 60 años o más no se relaciona con la cantidad de farmacias entre comunas (peso {fmt(PESOS.indicadores.mayores60.peso, 2)}).</div>
        </div>
      </div>
    </div>
  );
}
