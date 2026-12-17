import { useEffect, useMemo, useRef, useState } from "react";
import { MovimientoFarmacia } from "../types";
import { COLORES_CADENA } from "../constants";
import { limpiarDireccion } from "../utils/resumen";

export type FiltroMovimiento = "todos" | "apertura" | "cierre";

interface Props {
  movimientos: MovimientoFarmacia[];
  /** Qué corte o cortes cubre la lista, para el encabezado. */
  periodo: string;
  inicial: FiltroMovimiento;
  onCerrar: () => void;
  /** Clic en una fila: ubicar el local en el mapa. */
  onUbicar: (m: MovimientoFarmacia) => void;
}

const C = {
  bgCard: "#FDFCFA", border: "#E3DFD3", text: "#0B1A2E", text2: "#3E4A61", text3: "#5D6880",
  accent: "#F5A524", green: "#23705A", red: "#B23434",
};

const th: React.CSSProperties = {
  textAlign: "left", fontWeight: 600, fontSize: 10, textTransform: "uppercase", color: C.text3,
  padding: "8px 10px", position: "sticky", top: 0, background: C.bgCard, borderBottom: `1px solid ${C.border}`,
};
const td: React.CSSProperties = { padding: "9px 10px", borderBottom: `1px solid ${C.border}`, verticalAlign: "top" };

/** Listado de aperturas y cierres con dirección y comuna. Se cierra con Esc o clic afuera. */
export default function ModalMovimientos({ movimientos, periodo, inicial, onCerrar, onUbicar }: Props) {
  const [filtro, setFiltro] = useState<FiltroMovimiento>(inicial);
  const cerrarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    cerrarRef.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("keydown", tecla); previo?.focus(); };
  }, [onCerrar]);

  const n = useMemo(() => ({
    todos: movimientos.length,
    apertura: movimientos.filter((m) => m.movimiento === "apertura").length,
    cierre: movimientos.filter((m) => m.movimiento === "cierre").length,
  }), [movimientos]);

  const filas = useMemo(
    () => movimientos
      .filter((m) => filtro === "todos" || m.movimiento === filtro)
      .sort((a, b) => b.mes_deteccion.localeCompare(a.mes_deteccion)
        || a.movimiento.localeCompare(b.movimiento) || a.cadena.localeCompare(b.cadena, "es")),
    [movimientos, filtro],
  );

  return (
    <div
      onClick={onCerrar}
      style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(11,26,46,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
    >
      <div
        role="dialog" aria-modal="true" aria-label="Aperturas y cierres"
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(820px, 100%)", maxHeight: "82vh", background: C.bgCard, borderRadius: 14, border: `1px solid ${C.border}`, boxShadow: "0 18px 50px rgba(11,26,46,0.28)", display: "flex", flexDirection: "column", overflow: "hidden" }}
      >
        <div style={{ padding: "16px 20px 12px", display: "flex", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>Aperturas y cierres</div>
            <div style={{ fontSize: 12, color: C.text3, marginTop: 2 }}>{periodo}</div>
          </div>
          <button ref={cerrarRef} onClick={onCerrar} aria-label="Cerrar"
            style={{ border: "none", background: "transparent", fontSize: 22, lineHeight: 1, color: C.text3, cursor: "pointer", alignSelf: "flex-start" }}>×</button>
        </div>
        <div style={{ display: "flex", gap: 6, padding: "0 20px 12px" }}>
          {([["todos", "Todos"], ["apertura", "Aperturas"], ["cierre", "Cierres"]] as const).map(([k, lbl]) => (
            <button key={k} onClick={() => setFiltro(k)} aria-pressed={filtro === k}
              style={{ fontSize: 11.5, fontWeight: filtro === k ? 700 : 500, padding: "5px 12px", borderRadius: 99, cursor: "pointer", border: `1px solid ${filtro === k ? C.accent : C.border}`, background: filtro === k ? C.accent : "transparent", color: filtro === k ? C.text : C.text2 }}>
              {lbl} <span className="num">{n[k]}</span>
            </button>
          ))}
        </div>
        <div style={{ overflow: "auto", padding: "0 10px" }}>
          {filas.length === 0 ? (
            <div style={{ padding: 24, fontSize: 12.5, color: C.text3 }}>Sin movimientos en la selección.</div>
          ) : (
            <table className="listado-movs" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, color: C.text2 }}>
              <thead>
                <tr>
                  <th style={th}>Movimiento</th><th style={th}>Marca</th><th style={th}>Dirección</th>
                  <th style={th}>Comuna</th><th style={th}>Corte</th><th style={th}><span className="sr-only">Mapa</span></th>
                </tr>
              </thead>
              <tbody>
                {filas.map((m) => {
                  const abre = m.movimiento === "apertura";
                  return (
                    <tr key={`${m.id}-${m.mes_deteccion}-${m.movimiento}`}>
                      <td style={{ ...td, fontWeight: 600, color: abre ? C.green : C.red, whiteSpace: "nowrap" }}>
                        {abre ? "▲ Apertura" : "▼ Cierre"}
                      </td>
                      <td style={{ ...td, color: C.text }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                          <span style={{ width: 8, height: 8, borderRadius: 2, background: COLORES_CADENA[m.cadena], flexShrink: 0 }} />
                          {m.cadena}
                        </div>
                        {m.cadena === "Independiente" && <div style={{ fontSize: 10.5, color: C.text3, marginTop: 2 }}>{m.nombre}</div>}
                      </td>
                      <td style={{ ...td, color: C.text }}>{limpiarDireccion(m.direccion) || "s/d"}</td>
                      <td style={td}>{m.comuna}</td>
                      <td className="num" style={{ ...td, whiteSpace: "nowrap" }}>{m.mes_deteccion}</td>
                      <td style={{ ...td, textAlign: "right" }}>
                        {Number.isFinite(m.lat) && Number.isFinite(m.lon) && (
                          <button onClick={() => onUbicar(m)}
                            style={{ border: "none", background: "transparent", color: "#9A6206", fontSize: 11.5, fontWeight: 600, cursor: "pointer", padding: 0, whiteSpace: "nowrap" }}>
                            Ver en el mapa
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div style={{ padding: "10px 20px 14px", fontSize: 10.5, color: C.text3, lineHeight: 1.4 }}>
          El corte es el mes en que el registro mostró el cambio, no la fecha de inauguración. Un cierre se cuenta
          cuando el local lleva 3 meses fuera del registro.
          {filas.some((m) => m.cadena === "Maicao" && m.movimiento === "cierre") && " En Maicao lo que cierra es la farmacia: la tienda puede seguir abierta."}
        </div>
      </div>
    </div>
  );
}
