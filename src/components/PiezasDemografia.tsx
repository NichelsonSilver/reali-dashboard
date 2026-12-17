// Piezas de Análisis Demográfico: cuartiles de vulnerabilidad, acceso por NSE,
// lista de barrios, tabla de comunas y edades. Solo pintan; el cálculo vive en
// utils/acceso.ts y utils/resumen.ts.

import { COLOR_NSE } from "../constants";
import type { Acceso, Barrio, LecturaCuartil, NivelNSE } from "../utils/acceso";
import type { ClaveIndicador, Indicador } from "../utils/resumen";
import type { GseZona } from "../utils/territorio";
import { BarraNSE, C, TEXTO_INDICADOR, etiquetaKPI, fmt, pct0 } from "./PiezasResumen";

const NOMBRE_CUARTIL: Record<number, string> = { 1: "Más vulnerables", 2: "Cuartil 2", 3: "Cuartil 3", 4: "Menos vulnerables" };
export const nombreCuartil = (q: number) => NOMBRE_CUARTIL[q];

const cab: React.CSSProperties = { ...etiquetaKPI, fontSize: 10.5, textAlign: "right", alignSelf: "end" };
const cifra: React.CSSProperties = { fontSize: 12.5, fontWeight: 700, color: C.text, textAlign: "right" };

function Barra({ pct, max, color }: { pct: number; max: number; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div style={{ width: `${(pct / max) * 82}%`, height: 9, background: color, borderRadius: "0 4px 4px 0" }} />
      <span className="num" style={{ fontSize: 11, color: C.text2 }}>{pct0(pct)}</span>
    </div>
  );
}

/** Población y farmacias de cada cuartil: las dos son % del país, un solo eje. */
export function CuartilesVulnerabilidad({ filas, propios }: { filas: LecturaCuartil[]; propios: Map<number, string[]> }) {
  const max = Math.max(...filas.flatMap((f) => [f.pctPoblacion, f.pctFarmacias]));
  const cols = "minmax(96px,0.8fr) minmax(0,1.6fr) 78px 78px";
  return (
    <div style={{ marginTop: 12 }}>
      <div className="cuartil" style={{ display: "grid", gridTemplateColumns: cols, gap: 12, paddingBottom: 6 }}>
        <div />
        <div style={{ display: "flex", gap: 14, fontSize: 10.5, color: C.text2, alignSelf: "end" }}>
          {[["Población", C.apagado], ["Farmacias", C.accent]].map(([t, c]) => (
            <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 10, height: 8, borderRadius: 2, background: c }} />{t}, % del país</span>
          ))}
        </div>
        <div style={cab}>Farmacias por 10 mil hab.</div>
        <div style={cab}>Viven a menos de 500 m</div>
      </div>
      {filas.map((f) => {
        const mias = propios.get(f.cuartil) ?? [];
        return (
          <div key={f.cuartil} className="cuartil" style={{ display: "grid", gridTemplateColumns: cols, gap: 12, alignItems: "center", padding: "9px 0", borderTop: `1px solid ${C.border}` }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{nombreCuartil(f.cuartil)}</div>
              <div style={{ fontSize: 10.5, color: mias.length ? C.accentText : C.text3, fontWeight: mias.length ? 600 : 400 }}>
                {mias.length === 0 ? `${f.comunas} comunas` : mias.length <= 2 ? mias.join(" y ") : `${mias.length} de tus comunas`}
              </div>
            </div>
            <div style={{ display: "grid", gap: 2 }}>
              <Barra pct={f.pctPoblacion} max={max} color={C.apagado} />
              <Barra pct={f.pctFarmacias} max={max} color={C.accent} />
            </div>
            <div className="num" style={cifra}>{fmt(f.por10mil, 1)}</div>
            <div className="num" style={cifra}>{pct0(f.acceso.pct_cerca)}</div>
          </div>
        );
      })}
    </div>
  );
}

const SEGMENTOS = [
  { k: "cadena", nombre: "Cadenas" }, { k: "independiente", nombre: "Independientes" },
  { k: "municipal", nombre: "Municipales" }, { k: "almacenes", nombre: "Almacenes farmacéuticos" },
] as const;

/** Cómo se reparte cada tipo de local entre los cuartiles: quién llega donde hay más vulnerabilidad. */
export function TiposPorCuartil({ filas }: { filas: LecturaCuartil[] }) {
  const tonos = ["#6B2A04", "#C9731C", "#F3BE7A", "#E3DFD3"]; // oscuro = más vulnerable
  return (
    <div>
      {SEGMENTOS.map(({ k, nombre }) => {
        const total = filas.reduce((s, f) => s + f[k], 0);
        return (
          <div key={k} style={{ padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 5 }}>
              <span style={{ fontWeight: 600, color: C.text }}>{nombre} <span className="num" style={{ fontWeight: 400, color: C.text3 }}>{fmt(total)}</span></span>
              <span style={{ color: C.text2 }}><b className="num" style={{ color: C.text }}>{pct0((filas[0][k] / total) * 100)}</b> en las más vulnerables</span>
            </div>
            <div style={{ display: "flex", gap: 2, height: 10, borderRadius: 4, overflow: "hidden" }}>
              {filas.map((f, i) => (
                <div key={f.cuartil} title={`${nombreCuartil(f.cuartil)}: ${fmt(f[k])} (${fmt((f[k] / total) * 100, 1)}%)`} style={{ flex: f[k], background: tonos[i] }} />
              ))}
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 6 }}>
        {filas.map((f, i) => (
          <span key={f.cuartil} style={{ fontSize: 10.5, color: C.text2, display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: tonos[i] }} />{nombreCuartil(f.cuartil)}
          </span>
        ))}
      </div>
    </div>
  );
}

const NIVELES: Record<NivelNSE, [string, string]> = {
  alto: ["Barrios de NSE alto", "AB, C1a, C1b"], medio: ["Barrios de NSE medio", "C2, C3"], bajo: ["Barrios de NSE bajo", "D, E"],
};

function Marca({ pct }: { pct: number }) {
  return <span style={{ position: "absolute", left: `${pct}%`, top: -3, bottom: -3, width: 2, marginLeft: -1, background: C.text, boxShadow: `0 0 0 1px ${C.bgCard}` }} />;
}

export function AccesoPorNSE({ filas, chile }: { filas: { nivel: NivelNSE; acceso: Acceso | null }[]; chile: Record<NivelNSE, { pct_cerca: number }> }) {
  return (
    <div style={{ marginTop: 6 }}>
      {filas.map(({ nivel, acceso }) => (
        <div key={nivel} style={{ padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{NIVELES[nivel][0]} <span style={{ fontWeight: 400, color: C.text3, fontSize: 10.5 }}>{NIVELES[nivel][1]}</span></span>
            <span className="num" style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{acceso ? pct0(acceso.pctCerca) : "s/d"}</span>
          </div>
          <div style={{ position: "relative", height: 8, borderRadius: 4, background: C.pista, margin: "6px 0 5px" }}>
            {acceso && <div style={{ width: `${acceso.pctCerca}%`, height: 8, borderRadius: 4, background: C.accent }} />}
            <Marca pct={chile[nivel].pct_cerca} />
          </div>
          <div style={{ fontSize: 10.5, color: C.text3 }}>
            {acceso ? <>{fmt(acceso.personas)} personas · la del medio, a {fmt(acceso.medianaM)} m · </> : "Sin barrios de este nivel · "}
            Chile {pct0(chile[nivel].pct_cerca)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ListaBarrios({ barrios, nombres, elegido, onElegir }: {
  barrios: Barrio[]; nombres: Map<number, string>; elegido: string | null; onElegir: (b: Barrio | null) => void;
}) {
  return (
    <div style={{ marginTop: 6 }}>
      {barrios.map((b) => (
        <button key={b.uv} className="rl-hover" aria-pressed={elegido === b.uv} onClick={() => onElegir(elegido === b.uv ? null : b)}
          style={{ display: "grid", gridTemplateColumns: "38px minmax(0,1fr) auto", gap: 10, alignItems: "center", width: "100%", textAlign: "left", padding: "8px 4px", cursor: "pointer", border: "none", borderTop: `1px solid ${C.border}`, background: elegido === b.uv ? "#FBEFD8" : C.bgCard }}>
          <span title="NSE estimado del barrio" style={{ background: COLOR_NSE[b.nse], color: "#fff", fontSize: 11, fontWeight: 700, borderRadius: 5, padding: "4px 0", textAlign: "center" }}>{b.nse}</span>
          <span>
            <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.text }}>{nombres.get(b.cut) ?? "s/d"} · UV {b.uv.slice(-4)}</span>
            <span style={{ fontSize: 10.5, color: C.text3 }}>{fmt(b.personas)} personas · farmacia a {fmt(b.medianaM)}{"\u00a0"}m</span>
          </span>
          <span style={{ textAlign: "right" }}>
            <span className="num" style={{ display: "block", fontSize: 13, fontWeight: 700, color: C.text }}>{fmt(b.lejos)}</span>
            <span style={{ fontSize: 10.5, color: C.text3 }}>a más de 500 m</span>
          </span>
        </button>
      ))}
    </div>
  );
}

// ── Comunas ──────────────────────────────────────────────────────────────────

export interface FilaComuna {
  cut: number; nombre: string; poblacion: number; por10mil: number | null; cuartil: number | null;
  indicadores: Indicador[]; nse: GseZona;
}

export function TablaComunas({ filas, chile, activas }: {
  filas: FilaComuna[]; chile: { poblacion: number; por10mil: number }; activas: Set<number>;
}) {
  if (filas.length === 0) return null;
  const claves = filas[0].indicadores.map((i) => i.clave);
  const th: React.CSSProperties = { fontSize: 10.5, fontWeight: 600, color: C.text3, textAlign: "right", padding: "0 10px 8px", verticalAlign: "bottom", lineHeight: 1.3, position: "sticky", top: 0, background: C.bgCard };
  const td: React.CSSProperties = { fontSize: 12.5, color: C.text, textAlign: "right", padding: "9px 10px", borderTop: `1px solid ${C.border}`, whiteSpace: "nowrap" };
  const de = (f: FilaComuna, k: ClaveIndicador) => f.indicadores.find((i) => i.clave === k)!;
  return (
    <div className="tabla-fija" style={{ overflow: "auto", maxHeight: 420, marginTop: 12 }}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 900 }}>
        <thead>
          <tr>
            <th className="col-fija" style={{ ...th, textAlign: "left", paddingLeft: 0 }}>Comuna</th>
            <th style={th}>Población</th>
            <th style={th}>Farmacias por 10 mil hab.</th>
            {claves.map((k) => {
              const i = de(filas[0], k);
              return (
                <th key={k} style={th} title={TEXTO_INDICADOR[k].detalle}>
                  {TEXTO_INDICADOR[k].nombre}
                  <div className="num" style={{ fontWeight: 400, color: i.conSenal ? C.accentText : C.text3 }}>{i.conSenal ? `peso ${fmt(i.peso, 2)}` : "sin señal"}</div>
                </th>
              );
            })}
            <th style={th}>Vulnerabilidad</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.cut} style={{ opacity: activas.has(f.cut) ? 1 : 0.5 }}>
              <td className="col-fija" style={{ ...td, textAlign: "left", paddingLeft: 0, fontWeight: 700 }}>{f.nombre}</td>
              <td className="num" style={td}>{fmt(f.poblacion)}</td>
              <td className="num" style={{ ...td, fontWeight: 700 }}>{f.por10mil != null ? fmt(f.por10mil, 1) : "s/d"}</td>
              {claves.map((k) => {
                const i = de(f, k);
                return <td key={k} className="num" style={td}>{i.valor != null ? TEXTO_INDICADOR[k].unidad(i.valor) : "s/d"}</td>;
              })}
              <td style={td}>{f.cuartil != null ? `${f.cuartil} de 4` : "s/d"}</td>
            </tr>
          ))}
          <tr>
            <td className="col-fija" style={{ ...td, textAlign: "left", paddingLeft: 0, color: C.text3 }}>Chile</td>
            <td className="num" style={{ ...td, color: C.text3 }}>{fmt(chile.poblacion)}</td>
            <td className="num" style={{ ...td, color: C.text3 }}>{fmt(chile.por10mil, 1)}</td>
            {claves.map((k) => <td key={k} className="num" style={{ ...td, color: C.text3 }}>{TEXTO_INDICADOR[k].unidad(de(filas[0], k).chile)}</td>)}
            <td style={{ ...td, color: C.text3 }}>1 = más</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function NSEPorComuna({ filas }: { filas: { nombre: string; nse: GseZona }[] }) {
  return (
    <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
      {filas.map((f) => (
        <div key={f.nombre} style={{ display: "grid", gridTemplateColumns: "96px minmax(0,1fr)", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: f.nombre === "Chile" ? C.text3 : C.text }}>{f.nombre}</span>
          {f.nse.hogaresConDato > 0 ? <BarraNSE data={f.nse.data} alto={16} /> : <span style={{ fontSize: 11, color: C.text3 }}>AIM no publica esta comuna</span>}
        </div>
      ))}
    </div>
  );
}

/** Barra = la zona; marca = Chile. Mismo eje para los cinco tramos. */
export function EdadesVsChile({ filas }: { filas: { edad: string; zona: number; chile: number }[] }) {
  const max = Math.max(...filas.flatMap((f) => [f.zona, f.chile])) * 1.05;
  return (
    <div style={{ marginTop: 10 }}>
      {filas.map((f) => {
        const dif = f.zona - f.chile;
        return (
          <div key={f.edad} style={{ display: "grid", gridTemplateColumns: "46px minmax(0,1fr) 42px 74px", gap: 10, alignItems: "center", padding: "7px 0", borderTop: `1px solid ${C.border}` }}>
            <span style={{ fontSize: 11.5, color: C.text2 }}>{f.edad}</span>
            <div style={{ position: "relative", height: 10, background: C.pista, borderRadius: 4 }}>
              <div style={{ width: `${(f.zona / max) * 100}%`, height: 10, background: C.accent, borderRadius: 4 }} />
              <Marca pct={(f.chile / max) * 100} />
            </div>
            <span className="num" style={cifra}>{pct0(f.zona)}</span>
            <span className="num" style={{ fontSize: 11, color: C.text3, textAlign: "right" }}>{dif >= 0 ? "+" : "−"}{fmt(Math.abs(dif), 1)} pts</span>
          </div>
        );
      })}
    </div>
  );
}
