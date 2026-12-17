// Piezas visuales de la página Resumen: tarjetas, indicadores y gráficos. Sin
// estado de página ni cálculo de datos (eso vive en utils/resumen.ts).

import { useEffect, useRef, useState } from "react";
import { Bar, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CadenaFarmaceutica } from "../types";
import { COLORES_CADENA, COLOR_NSE } from "../constants";
import { ClaveIndicador, FilaParticipacion, Indicador } from "../utils/resumen";
import { fmtMM } from "./CapaCalor";

// Tokens de marca REALI + semánticos data viz (diseño/paleta.md)
export const C = {
  bgCard: "#FDFCFA", border: "#E3DFD3",
  text: "#0B1A2E", text2: "#3E4A61", text3: "#5D6880",
  accent: "#F5A524", accentText: "#9A6206", apagado: "#C9C4B6", pista: "#EAE6DB",
  green: "#23705A", red: "#B23434",
};

export const tarjeta: React.CSSProperties = {
  background: C.bgCard, borderRadius: 12, border: `1px solid ${C.border}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)", padding: 16,
};
export const tituloTarjeta: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: C.text };
export const bajada: React.CSSProperties = { fontSize: 11.5, color: C.text3, marginTop: 3, lineHeight: 1.4 };
export const etiquetaKPI: React.CSSProperties = { fontSize: 11, color: C.text3, fontWeight: 500, lineHeight: 1.3 };
export const nota: React.CSSProperties = { fontSize: 10.5, color: C.text3, marginTop: 10, lineHeight: 1.45 };
export const selector: React.CSSProperties = {
  fontSize: 11.5, padding: "4px 6px", border: `1px solid ${C.border}`, borderRadius: 6, background: C.bgCard, color: C.text, cursor: "pointer", fontWeight: 500,
};

export const fmt = (n: number, dec = 0) => n.toLocaleString("es-CL", { minimumFractionDigits: dec, maximumFractionDigits: dec });
export const pct0 = (n: number) => (n > 0 && n < 1 ? "<1%" : `${fmt(n)}%`);

const trazo = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const IconoPersonas = () => <svg {...trazo}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
export const IconoFarmacia = () => <svg {...trazo}><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8" /><path d="M8 12h8" /></svg>;
export const IconoMapa = () => <svg {...trazo}><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" /><line x1="9" y1="3" x2="9" y2="18" /><line x1="15" y1="6" x2="15" y2="21" /></svg>;

export function Encabezado({ icono, titulo, color, children }: { icono: React.ReactNode; titulo: string; color: string; children?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `3px solid ${color}`, paddingBottom: 8, minHeight: 38 }}>
      <h3 style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800, color: C.text, margin: 0 }}>{icono} {titulo}</h3>
      {children}
    </div>
  );
}

export function Cifra({ etiqueta, valor, detalle, tam = 20 }: { etiqueta: string; valor: string; detalle?: React.ReactNode; tam?: number }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={etiquetaKPI}>{etiqueta}</div>
      <div className="num" style={{ fontSize: tam, fontWeight: 700, color: C.text, marginTop: 3, whiteSpace: "nowrap" }}>{valor}</div>
      {detalle && <div style={{ fontSize: 10.5, color: C.text3, marginTop: 1, lineHeight: 1.3 }}>{detalle}</div>}
    </div>
  );
}

export function MultiSelectCadenas({ opciones, selected, onChange }: {
  opciones: CadenaFarmaceutica[]; selected: CadenaFarmaceutica[]; onChange: (s: CadenaFarmaceutica[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const toggle = (val: CadenaFarmaceutica) =>
    onChange(selected.includes(val) ? selected.filter((x) => x !== val) : [...selected, val]);

  return (
    <div style={{ position: "relative" }} ref={containerRef}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} style={{ ...selector, display: "flex", alignItems: "center", gap: 4 }}>
        Marcas ({opciones.filter((o) => selected.includes(o)).length}/{opciones.length}) <span style={{ fontSize: 8 }}>▼</span>
      </button>
      {open && (
        <div style={{ position: "absolute", top: "100%", right: 0, marginTop: 4, background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 8, boxShadow: "0 4px 12px rgba(0,0,0,0.1)", zIndex: 500, width: 170, padding: 6, display: "flex", flexDirection: "column", gap: 2 }}>
          {opciones.map((c) => (
            <label key={c} style={{ fontSize: 11.5, display: "flex", alignItems: "center", gap: 6, cursor: "pointer", padding: 4, borderRadius: 4 }}>
              <input type="checkbox" checked={selected.includes(c)} onChange={() => toggle(c)} style={{ cursor: "pointer" }} />
              <span style={{ width: 8, height: 8, borderRadius: 2, background: COLORES_CADENA[c] }} />
              <span style={{ color: C.text2 }}>{c}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Demografía ───────────────────────────────────────────────────────────────

// Cómo se lee cada indicador. El orden y el peso vienen del JSON, no de acá.
export const TEXTO_INDICADOR: Record<ClaveIndicador, { nombre: string; unidad: (v: number) => string; detalle: string }> = {
  nse_alto: { nombre: "Hogares de NSE alto", unidad: (v) => `${fmt(v)}%`, detalle: "Grupos AB, C1a y C1b (GSE AIM)" },
  gasto_hogar: { nombre: "Gasto en farmacia por hogar", unidad: (v) => `$${fmt(v / 1000)} mil`, detalle: "Estimado al mes: gasto EPF por GSE, escalado a ventas SII" },
  medicos: { nombre: "Centros médicos y clínicas", unidad: (v) => fmt(v, 1), detalle: "Por 10 mil habitantes (registro DEIS)" },
  escolaridad: { nombre: "Escolaridad", unidad: (v) => `${fmt(v, 1)} años`, detalle: "Promedio, Censo 2024" },
  mujeres: { nombre: "Mujeres", unidad: (v) => `${fmt(v)}%`, detalle: "De la población, Censo 2024" },
  menores15: { nombre: "Menores de 15 años", unidad: (v) => `${fmt(v)}%`, detalle: "Donde hay más niños suele haber menos farmacias" },
  mayores60: { nombre: "Personas de 60 y más", unidad: (v) => `${fmt(v)}%`, detalle: "Censo 2024" },
};

export function FilaIndicador({ i, max }: { i: Indicador; max: number }) {
  const t = TEXTO_INDICADOR[i.clave];
  const veces = i.valor != null && i.chile > 0 ? i.valor / i.chile : null;
  return (
    <div title={t.detalle} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto 52px", gap: 12, alignItems: "center", padding: "9px 0", borderTop: `1px solid ${C.border}` }}>
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{t.nombre}</div>
        <div style={{ fontSize: 10.5, color: C.text3, marginTop: 1 }}>
          Chile {t.unidad(i.chile)}
          {veces != null && veces >= 1.5 && <> · <b style={{ color: C.text2 }}>{fmt(veces, 1)}×</b></>}
        </div>
      </div>
      <div className="num" style={{ fontSize: 16, fontWeight: 700, color: C.text, textAlign: "right", whiteSpace: "nowrap" }}>
        {i.valor != null ? t.unidad(i.valor) : "s/d"}
      </div>
      <div>
        <div style={{ height: 5, borderRadius: 3, background: C.pista }}>
          <div style={{ height: 5, borderRadius: 3, width: `${(Math.abs(i.peso) / max) * 100}%`, background: i.peso < 0 ? C.text3 : C.accent }} />
        </div>
        <div className="num" style={{ fontSize: 10, color: C.text3, marginTop: 3, textAlign: "right" }}>{fmt(i.peso, 2)}</div>
      </div>
    </div>
  );
}

type TramoNSE = { name: keyof typeof COLOR_NSE; pct: number };

export function BarraNSE({ data, alto }: { data: TramoNSE[]; alto: number }) {
  return (
    <div style={{ display: "flex", gap: 2, height: alto, borderRadius: 4, overflow: "hidden" }}>
      {data.map((d) => (
        <div key={d.name} title={`${d.name}: ${fmt(d.pct * 100, 1)}% de los hogares`} style={{ flex: d.pct, background: COLOR_NSE[d.name] }} />
      ))}
    </div>
  );
}

export function LeyendaNSE({ data }: { data: TramoNSE[] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", marginTop: 8 }}>
      {data.map((d) => (
        <span key={d.name} style={{ fontSize: 11, color: C.text2, display: "inline-flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: 2, background: COLOR_NSE[d.name] }} />
          {d.name} <b className="num" style={{ color: C.text }}>{pct0(d.pct * 100)}</b>
        </span>
      ))}
    </div>
  );
}

export function GraficoEdad({ data }: { data: { edad: string; pct: number }[] }) {
  return (
    <div style={{ height: 128, marginTop: 6 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 0, left: 0, bottom: 0 }}>
          <XAxis dataKey="edad" tick={{ fontSize: 10.5, fill: C.text3 }} axisLine={false} tickLine={false} />
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip formatter={(v: number) => [`${fmt(v, 1)}%`, "Población"]} cursor={{ fill: "rgba(11,26,46,0.04)" }} contentStyle={{ borderRadius: 8, fontSize: 11.5 }} />
          <Bar dataKey="pct" radius={[4, 4, 0, 0]} maxBarSize={38} isAnimationActive={false}
            label={{ position: "top", fontSize: 10.5, fill: C.text2, formatter: (v: number) => `${fmt(v)}%` }}>
            {data.map((t) => <Cell key={t.edad} fill={t.edad === "60+" ? C.accent : C.apagado} />)}
          </Bar>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Participación: barras = locales, línea = venta estimada ──────────────────
// Las dos medidas son % de la zona, así que comparten un solo eje.

const ALTO_FILA = 27;

function TooltipParticipacion({ active, payload }: { active?: boolean; payload?: { payload: FilaParticipacion }[] }) {
  const f = active ? payload?.[0]?.payload : null;
  if (!f) return null;
  return (
    <div style={{ background: C.bgCard, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 11.5, color: C.text2, boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }}>
      <div style={{ fontWeight: 700, color: C.text, marginBottom: 3 }}>{f.cadena}</div>
      <div><b className="num">{fmt(f.pctLocales, 1)}%</b> de los locales ({fmt(f.locales)})</div>
      {f.pctVenta != null && f.venta != null
        ? <div><b className="num">{fmt(f.pctVenta, 1)}%</b> de la venta estimada ({fmtMM(f.venta)}/mes)</div>
        : <div style={{ color: C.text3 }}>Sin venta estimada</div>}
    </div>
  );
}

function ColumnaCifras({ filas, valor, fuerte }: { filas: FilaParticipacion[]; valor: (f: FilaParticipacion) => string; fuerte?: boolean }) {
  return (
    <div>
      {filas.map((f) => (
        <div key={f.cadena} className="num" style={{ height: ALTO_FILA, lineHeight: `${ALTO_FILA}px`, fontSize: 11.5, textAlign: "right", color: fuerte ? C.text : C.text2, fontWeight: fuerte ? 700 : 500 }}>{valor(f)}</div>
      ))}
    </div>
  );
}

export function GraficoParticipacion({ filas, conVenta }: { filas: FilaParticipacion[]; conVenta: boolean }) {
  const max = Math.max(1, ...filas.map((f) => Math.max(f.pctLocales, f.pctVenta ?? 0)));
  const cabecera: React.CSSProperties = { fontSize: 10.5, color: C.text2, display: "flex", alignItems: "center", gap: 5, justifyContent: "flex-end", whiteSpace: "nowrap" };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 60px 60px", columnGap: 4, rowGap: 4, marginTop: 10 }}>
      <div />
      <div style={cabecera}><span style={{ width: 10, height: 8, borderRadius: 2, background: C.text3 }} /> Locales</div>
      <div style={{ ...cabecera, fontWeight: 700, color: C.text }}>
        <svg width="14" height="8" aria-hidden="true"><line x1="0" x2="14" y1="4" y2="4" stroke={C.text} strokeWidth="2" /><circle cx="7" cy="4" r="3" fill={C.text} /></svg> Venta
      </div>
      <div style={{ height: filas.length * ALTO_FILA }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={filas} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }} barCategoryGap={6}>
            <XAxis type="number" hide domain={[0, max]} />
            <YAxis dataKey="cadena" type="category" tick={{ fontSize: 11, fill: C.text2 }} axisLine={false} tickLine={false} width={86} interval={0} />
            <Tooltip content={<TooltipParticipacion />} cursor={{ fill: "rgba(11,26,46,0.05)" }} />
            <Bar dataKey="pctLocales" radius={[0, 4, 4, 0]} isAnimationActive={false}>
              {filas.map((f) => <Cell key={f.cadena} fill={COLORES_CADENA[f.cadena]} fillOpacity={0.8} />)}
            </Bar>
            {/* halo claro bajo la línea: cruza barras de cualquier color */}
            {conVenta && <Line dataKey="pctVenta" stroke={C.bgCard} strokeWidth={6} dot={false} activeDot={false} isAnimationActive={false} />}
            {conVenta && <Line dataKey="pctVenta" stroke={C.text} strokeWidth={2} dot={{ r: 4.5, fill: C.text, stroke: C.bgCard, strokeWidth: 2 }} activeDot={{ r: 5.5 }} isAnimationActive={false} />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ColumnaCifras filas={filas} valor={(f) => pct0(f.pctLocales)} />
      <ColumnaCifras filas={filas} valor={(f) => (f.pctVenta != null ? pct0(f.pctVenta) : "s/d")} fuerte />
    </div>
  );
}
