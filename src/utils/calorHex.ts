// Capas de calor del Mapa: cada hexágono H3 de la demanda (demanda_hex.csv)
// pintado con un número auditable. Dos lecturas:
//
// - **Demanda**: lo que se gasta en farmacia en esa celda al mes (residentes
//   y flujo, escalado a las ventas 477201 del SII). Es el insumo del Huff, no
//   su resultado: dice dónde está la plata, no quién se la lleva.
// - **Score**: el que tendría una farmacia nueva de la cadena cliente en el
//   centro de la celda, con el mismo motor de Evaluar Sitio (scoring.ts sobre
//   el vector de sitio + la apertura del Huff de ventasHuff.ts).
//
// Fuera de los hexágonos cargados no hay celda: sin dato, nunca cero.

import { CadenaFarmaceutica, DemandaRural, Farmacia, ModeloVentas, ZonaDemanda } from "../types";
import { CapaNSE, Punto, calcularVectorSitio, haversineM } from "./territorio";
import { rasgosDesdeVector } from "./analogos";
import { InsumosVentas } from "../hooks/useModeloVentas";
import { Grilla, atractivoEn, referenciaVenta, tiendasDe } from "./ventasHuff";
import { ScoreSitio, calcularScore } from "./scoring";
import { tieneRed } from "../constants";

// ── Geometría ────────────────────────────────────────────────────────────────
// Los CSV traen el centro de cada celda, no su borde. En un área chica la
// grilla H3 es una red hexagonal regular: el hexágono se reconstruye con la
// distancia entre centros vecinos (√3 × lado) y la dirección hacia ellos (un
// vecino queda al frente de una arista, así que los vértices van a ±30°).
// El error es de metros; el número que se pinta es el de la celda.

const GRADO_M = 111_320;

export interface CentroHex {
  h3: string;
  lat: number;
  lon: number;
}

/** Polígono [lat, lon] de cada celda, por h3. */
export function poligonosHex(centros: CentroHex[]): Map<string, [number, number][]> {
  const out = new Map<string, [number, number][]>();
  if (centros.length === 0) return out;

  // posición aproximada en metros, solo para indexar en la grilla
  const xy = centros.map((c) => ({
    x: c.lon * GRADO_M * Math.cos((c.lat * Math.PI) / 180),
    y: c.lat * GRADO_M,
  }));

  // separación entre centros: la mediana del vecino más cercano, con una
  // grilla para no comparar todos contra todos (el país son ~30 mil celdas)
  const celdaM = 1000;
  const grilla = new Map<string, number[]>();
  const clave = (x: number, y: number) => `${Math.floor(x / celdaM)}:${Math.floor(y / celdaM)}`;
  xy.forEach((p, i) => {
    const k = clave(p.x, p.y);
    const l = grilla.get(k);
    if (l) l.push(i); else grilla.set(k, [i]);
  });
  const cerca = (i: number, radio: number): { j: number; dx: number; dy: number; d: number }[] => {
    const p = xy[i];
    // la x absoluta solo indexa (cada punto la escala con su coseno); las
    // distancias se miden con diferencias locales, con el coseno del punto
    const n = Math.ceil(radio / celdaM) + 1;
    const fx = Math.floor(p.x / celdaM), fy = Math.floor(p.y / celdaM);
    const c0 = centros[i];
    const mLon = GRADO_M * Math.cos((c0.lat * Math.PI) / 180);
    const res: { j: number; dx: number; dy: number; d: number }[] = [];
    for (let a = -n; a <= n; a++) {
      for (let b = -n; b <= n; b++) {
        for (const j of grilla.get(`${fx + a}:${fy + b}`) ?? []) {
          if (j === i) continue;
          const dx = (centros[j].lon - c0.lon) * mLon, dy = (centros[j].lat - c0.lat) * GRADO_M;
          const d = Math.hypot(dx, dy);
          if (d <= radio) res.push({ j, dx, dy, d });
        }
      }
    }
    return res;
  };

  const masCercano = xy.map((_, i) => Math.min(...cerca(i, celdaM).map((v) => v.d), Infinity));
  const finitos = masCercano.filter(Number.isFinite).sort((a, b) => a - b);
  // una celda sola (sin vecinas a 1 km) no tiene contra qué medirse: la
  // separación de H3 res 9 es ~300 m
  const sep = finitos.length ? finitos[Math.floor(finitos.length / 2)] : 300;

  // orientación: media circular de 6·ángulo (los 6 vecinos dan el mismo valor)
  const orient = (vec: { dx: number; dy: number }[]): number | null => {
    if (vec.length === 0) return null;
    let s = 0, c = 0;
    for (const v of vec) {
      const a = 6 * Math.atan2(v.dy, v.dx);
      s += Math.sin(a); c += Math.cos(a);
    }
    return Math.atan2(s, c) / 6;
  };
  const vecinos = xy.map((_, i) => cerca(i, sep * 1.25));
  const global = orient(vecinos.flat()) ?? 0;

  centros.forEach((c, i) => {
    const v = vecinos[i];
    const theta = orient(v) ?? global;
    const dLocal = v.length >= 2 ? v.reduce((s, w) => s + w.d, 0) / v.length : sep;
    const r = dLocal / Math.sqrt(3); // radio al vértice = lado del hexágono
    const mLat = GRADO_M, mLon = GRADO_M * Math.cos((c.lat * Math.PI) / 180);
    const anillo: [number, number][] = [];
    for (let k = 0; k < 6; k++) {
      const a = theta + Math.PI / 6 + (k * Math.PI) / 3;
      anillo.push([c.lat + (r * Math.sin(a)) / mLat, c.lon + (r * Math.cos(a)) / mLon]);
    }
    out.set(c.h3, anillo);
  });
  return out;
}

// ── Score por celda ──────────────────────────────────────────────────────────

// Apertura rápida: el mismo Huff que simularApertura (ventasHuff.ts), sin
// rehacer el reparto entero por cada candidato. En un hexágono con suma de
// pesos W (W_p de la red propia), un candidato de peso w se lleva
// D·w/(W+w), y la red propia pierde D·W_p·w/(W·(W+w)): basta con W y W_p,
// que se calculan una vez. simularApertura cuesta ~45 ms por sitio en la
// muestra (reparte dos veces todo el entorno); esto, una fracción de ms.
// calorHex.test.ts verifica que los dos den lo mismo.
//
// Con el anidado por marca (λ = lambda_marca) la cuenta es por nidos: un
// hexágono tiene A = Σ_nidos S^λ, y el candidato entra al nido de su marca
// (suma S_c): A' = A − S_c^λ + (S_c + w)^λ, y se lleva
// D · (S_c + w)^λ / A' · w / (S_c + w). La red propia de una cadena es su
// nido: pierde D · [S_c^λ / A − (S_c + w)^λ / A' · S_c / (S_c + w)]. Con
// λ = 1 es la cuenta del Huff simple.

interface Peso { w: number; nido: string; propia: boolean }

/** Lo que se lleva el candidato y lo que pierde la red propia en un origen de demanda 1. */
export function efectoCandidato(
  antes: Peso[], despues: Peso[], w: number, nidoCand: string, lam: number,
): { cuota: number; perdidaPropia: number } {
  const resumen = (xs: Peso[]) => {
    const suma = new Map<string, number>();
    const sumaPropia = new Map<string, number>();
    for (const x of xs) {
      suma.set(x.nido, (suma.get(x.nido) ?? 0) + x.w);
      if (x.propia) sumaPropia.set(x.nido, (sumaPropia.get(x.nido) ?? 0) + x.w);
    }
    return { suma, sumaPropia };
  };
  const a = resumen(antes), d = resumen(despues);
  d.suma.set(nidoCand, (d.suma.get(nidoCand) ?? 0) + w);
  let A = 0, A2 = 0;
  for (const v of a.suma.values()) A += v ** lam;
  for (const v of d.suma.values()) A2 += v ** lam;
  if (!(A2 > 0)) return { cuota: 0, perdidaPropia: 0 };
  const Sc2 = d.suma.get(nidoCand)!;
  const cuota = ((Sc2 ** lam) / A2) * (w / Sc2);
  // cuota de la red propia: Σ por nido (S^λ / A) · (S_propia / S)
  const propia = (r: ReturnType<typeof resumen>, tot: number) => {
    let c = 0;
    for (const [n, sp] of r.sumaPropia) {
      const S = r.suma.get(n)!;
      if (S > 0 && tot > 0) c += ((S ** lam) / tot) * (sp / S);
    }
    return c;
  };
  return { cuota, perdidaPropia: propia(a, A) - propia(d, A2) };
}

export interface AperturaRapida {
  ventaEstimadaMes: number;
  pctDesdePropias: number;
}

export function preparaAperturas(
  farmacias: Farmacia[],
  zonas: ZonaDemanda[],
  rural: DemandaRural[],
  m: ModeloVentas,
  cadena: CadenaFarmaceutica,
  formato: Farmacia["formato"] = "farmacia",
): (sitio: Punto) => AperturaRapida {
  const { tiendas, farmacias: compiten } = tiendasDe(farmacias, m);
  const propia = compiten.map((f) => tieneRed(cadena) && f.cadena === cadena);
  const peso = (d: number, atr: number) => atr / Math.max(d, m.piso_m) ** m.beta;
  const lam = m.lambda_marca ?? 1;
  const nidoCand = tieneRed(cadena) ? cadena : "i:__sitio__";
  const grillaT = new Grilla(tiendas, m.radio_m);

  // Por hexágono: W y W_p de las tiendas en el radio; sin ninguna, el
  // respaldo (las `vecinas_respaldo` más cercanas, ordenadas).
  const pesos: (Peso[] | null)[] = zonas.map(() => null);
  const respaldo: ((Peso & { d: number })[] | null)[] = zonas.map(() => null);
  const nido = (i: number) => tiendas[i].nido ?? `#${i}`;
  zonas.forEach((z, k) => {
    if (!(z.demanda_mes > 0)) return;
    const idx = grillaT.cerca(z, m.radio_m);
    if (idx.length > 0) {
      pesos[k] = idx.map((i) => ({ w: peso(haversineM(z, tiendas[i]), tiendas[i].atractivo), nido: nido(i), propia: propia[i] }));
    } else {
      respaldo[k] = tiendas
        .map((t, i) => ({ d: haversineM(z, t), i }))
        .sort((a, b) => a.d - b.d)
        .slice(0, m.vecinas_respaldo)
        .map(({ d, i }) => ({ d, w: peso(d, tiendas[i].atractivo), nido: nido(i), propia: propia[i] }));
    }
  });
  const conRespaldo = zonas.map((_, k) => k).filter((k) => respaldo[k]);
  const grillaZ = new Grilla(zonas, m.radio_m);

  // Rural: partes iguales entre las farmacias de la comuna.
  const ruralPorCut = new Map(rural.map((r) => [r.cod_comuna, r.demanda_rural_mes]));
  const nCut = new Map<number, number>(), nPropiaCut = new Map<number, number>();
  tiendas.forEach((t, i) => {
    if (t.cod_comuna == null) return;
    nCut.set(t.cod_comuna, (nCut.get(t.cod_comuna) ?? 0) + 1);
    if (propia[i]) nPropiaCut.set(t.cod_comuna, (nPropiaCut.get(t.cod_comuna) ?? 0) + 1);
  });

  return (sitio: Punto): AperturaRapida => {
    const atr = atractivoEn({ cadena, formato }, sitio, m);
    let venta = 0, perdidaPropia = 0;
    const cercanos = grillaZ.cerca(sitio, m.radio_m);
    for (const k of cercanos) {
      if (respaldo[k]) continue; // se ven abajo
      const D = zonas[k].demanda_mes;
      if (!(D > 0)) continue;
      const w = peso(haversineM(sitio, zonas[k]), atr);
      const p = pesos[k] ?? [];
      const e = efectoCandidato(p, p, w, nidoCand, lam);
      venta += D * e.cuota;
      perdidaPropia += D * e.perdidaPropia;
    }
    for (const k of conRespaldo) {
      const D = zonas[k].demanda_mes;
      const r = respaldo[k]!;
      const d = haversineM(sitio, zonas[k]);
      // dentro del radio, el candidato es la única tienda y se lleva todo;
      // fuera, entra al respaldo si queda entre las más cercanas
      const conjunto = d <= m.radio_m
        ? []
        : r.length < m.vecinas_respaldo
          ? r
          : d < r[r.length - 1].d ? r.slice(0, m.vecinas_respaldo - 1) : null;
      if (!conjunto) continue;
      const e = efectoCandidato(r, conjunto, peso(d, atr), nidoCand, lam);
      venta += D * e.cuota;
      perdidaPropia += D * e.perdidaPropia;
    }
    // comuna del sitio: la del hexágono más cercano
    let cut: number | undefined, mejor = Infinity;
    for (const k of cercanos.length ? cercanos : zonas.map((_, i) => i)) {
      const d = haversineM(sitio, zonas[k]);
      if (d < mejor) { mejor = d; cut = zonas[k].cod_comuna; }
    }
    if (cut != null) {
      const R = ruralPorCut.get(cut) ?? 0, n = nCut.get(cut) ?? 0, np = nPropiaCut.get(cut) ?? 0;
      venta += R / (n + 1);
      if (n > 0) perdidaPropia += np * (R / n - R / (n + 1));
    }
    return { ventaEstimadaMes: venta, pctDesdePropias: venta > 0 ? perdidaPropia / venta : 0 };
  };
}

export interface ScoreCelda {
  score: ScoreSitio;
  apertura: AperturaRapida;
}

/**
 * Score de una farmacia nueva de `cadena` en el centro de cada celda. Corre
 * por tandas y cede el hilo entre una y otra, para que el mapa no se congele
 * con el país entero; `onProgreso` recibe cuántas van. Una celda sin venta
 * estimada queda sin score: no se pinta. `soloCuts` calcula solo las celdas de
 * esas comunas (la competencia sigue siendo toda).
 */
export async function scorePorHex(
  farmacias: Farmacia[],
  capaNSE: CapaNSE,
  insumos: InsumosVentas,
  cadena: CadenaFarmaceutica,
  onProgreso?: (hechas: number, total: number) => void,
  soloCuts?: Set<number>,
): Promise<Map<string, ScoreCelda>> {
  const { modelo, zonas, rural, eje } = insumos;
  const abrir = preparaAperturas(farmacias, zonas, rural, modelo, cadena);
  const referencia = referenciaVenta(modelo, cadena);
  const conRed = tieneRed(cadena);
  const out = new Map<string, ScoreCelda>();
  const celdas = soloCuts ? zonas.filter((z) => soloCuts.has(z.cod_comuna)) : zonas;
  const TANDA = 200;
  for (let i = 0; i < celdas.length; i += TANDA) {
    for (const z of celdas.slice(i, i + TANDA)) {
      const centro = { lat: z.lat, lon: z.lon };
      const apertura = abrir(centro);
      if (!(apertura.ventaEstimadaMes > 0)) continue;
      const rasgos = rasgosDesdeVector(calcularVectorSitio(centro, farmacias, capaNSE, null), cadena);
      out.set(z.h3, { score: calcularScore(rasgos, apertura, eje(centro), referencia, conRed), apertura });
    }
    onProgreso?.(Math.min(i + TANDA, celdas.length), celdas.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}

// ── Vecinos o de paso ────────────────────────────────────────────────────────
// En el Gran Santiago el modelo mueve una fracción (alfa) del gasto residente
// a donde suben pasajeros por la tarde (DTPM). La diferencia entre la demanda
// de la celda y la de sus residentes es el saldo de esa gente de paso:
//   > 0  la celda atrae: parte de lo que se gasta ahí es de gente de afuera
//         → saldo = (D − R) / D, la parte de la demanda que viene de paso
//   < 0  la celda es dormitorio: sus vecinos compran afuera
//         → saldo = (D − R) / R, la parte del gasto residente que sale
// El signo no depende de alfa (solo de si la celda recibe más flujo que su
// peso residente); la magnitud sí, y alfa no está calibrado.

export function saldoPaso(z: Pick<ZonaDemanda, "demanda_mes" | "demanda_residente_mes">): number | null {
  const D = z.demanda_mes, R = z.demanda_residente_mes;
  // sin columna, o sin flujo modelado (fuera del Gran Santiago D = R)
  if (R == null || !Number.isFinite(R) || !(D > 0) || D === R) return null;
  return D > R ? (D - R) / D : (D - R) / R;
}

/** Cortes de la escala divergente: mediana de los negativos, 0, mediana de los positivos. */
export function cortesSaldo(saldos: number[]): number[] {
  const med = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    return s.length ? s[Math.floor(s.length / 2)] : 0;
  };
  return [med(saldos.filter((s) => s < 0)), 0, med(saldos.filter((s) => s > 0))];
}

// ── Qué mirar en cada capa ───────────────────────────────────────────────────
// Los números salen de las celdas cargadas; nada fijo.

export interface InsightDemanda {
  celdas: number;
  pctTopQuintil: number; // parte del gasto que concentra el 20% de celdas con más demanda
  max: { demanda: number; comuna: string };
}

export function insightDemanda(zonas: ZonaDemanda[]): InsightDemanda | null {
  const v = zonas.filter((z) => z.demanda_mes > 0).sort((a, b) => b.demanda_mes - a.demanda_mes);
  if (v.length === 0) return null;
  const total = v.reduce((s, z) => s + z.demanda_mes, 0);
  const top = v.slice(0, Math.ceil(v.length / 5)).reduce((s, z) => s + z.demanda_mes, 0);
  return { celdas: v.length, pctTopQuintil: top / total, max: { demanda: v[0].demanda_mes, comuna: v[0].comuna } };
}

export interface InsightScore {
  celdas: number;
  atractivas: number; // atractivo o alto potencial
  desdeAtractivo: number;
  mejor: { score: number; comuna: string; venta: number };
}

export function insightScore(zonas: ZonaDemanda[], scores: Map<string, ScoreCelda>, desdeAtractivo: number): InsightScore | null {
  let mejor: InsightScore["mejor"] | null = null, atractivas = 0, celdas = 0;
  for (const z of zonas) {
    const s = scores.get(z.h3);
    if (!s) continue;
    celdas++;
    if (s.score.score >= desdeAtractivo) atractivas++;
    if (!mejor || s.score.score > mejor.score
      || (s.score.score === mejor.score && s.apertura.ventaEstimadaMes > mejor.venta)) {
      mejor = { score: s.score.score, comuna: z.comuna, venta: s.apertura.ventaEstimadaMes };
    }
  }
  return mejor ? { celdas, atractivas, desdeAtractivo, mejor } : null;
}

export interface InsightPaso {
  destino: number;
  dormitorio: number;
  pctDemandaEnDestino: number;
  /** Solo si el score ya está calculado. */
  cruce: {
    scoreDestino: number;
    scoreDormitorio: number;
    veces: number;
    /** Componente que más baja a las destino frente a las dormitorio
     * (diferencia de valor × peso, en puntos de score). Null si no hay brecha. */
    brecha: { nombre: string; puntos: number } | null;
  } | null;
}

export function insightPaso(zonas: ZonaDemanda[], scores: Map<string, ScoreCelda> | null): InsightPaso | null {
  const con = zonas.map((z) => ({ z, s: saldoPaso(z) })).filter((x) => x.s != null) as { z: ZonaDemanda; s: number }[];
  if (con.length === 0) return null;
  const dest = con.filter((x) => x.s > 0), dorm = con.filter((x) => x.s < 0);
  const suma = (xs: typeof con) => xs.reduce((s, x) => s + x.z.demanda_mes, 0);
  const prom = (xs: typeof con, f: (x: (typeof con)[number]) => number | undefined) => {
    const v = xs.map(f).filter((n): n is number => n != null);
    return v.length ? v.reduce((s, n) => s + n, 0) / v.length : null;
  };
  let cruce: InsightPaso["cruce"] = null;
  if (scores && dest.length && dorm.length) {
    const sDest = prom(dest, (x) => scores.get(x.z.h3)?.score.score);
    const sDorm = prom(dorm, (x) => scores.get(x.z.h3)?.score.score);
    const dDest = suma(dest) / dest.length, dDorm = suma(dorm) / dorm.length;
    let brecha: { nombre: string; puntos: number } | null = null;
    const ref = scores.get(dest[0].z.h3) ?? scores.get(dorm[0].z.h3);
    for (const [i, c] of (ref?.score.componentes ?? []).entries()) {
      const vDest = prom(dest, (x) => scores.get(x.z.h3)?.score.componentes[i]?.valor);
      const vDorm = prom(dorm, (x) => scores.get(x.z.h3)?.score.componentes[i]?.valor);
      if (vDest == null || vDorm == null) continue;
      const puntos = (vDorm - vDest) * c.peso * 100;
      if (puntos > 0 && (!brecha || puntos > brecha.puntos)) brecha = { nombre: c.nombre, puntos };
    }
    if (sDest != null && sDorm != null && dDorm > 0) {
      cruce = { scoreDestino: sDest, scoreDormitorio: sDorm, veces: dDest / dDorm, brecha };
    }
  }
  return { destino: dest.length, dormitorio: dorm.length, pctDemandaEnDestino: suma(dest) / suma(con), cruce };
}

// ── Escalas ──────────────────────────────────────────────────────────────────

/** Cortes por quintil de los valores cargados (4 cortes → 5 clases). */
export function cortesQuintil(valores: number[]): number[] {
  const v = valores.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return [];
  return [1, 2, 3, 4].map((q) => v[Math.min(v.length - 1, Math.floor((q * v.length) / 5))]);
}

/** Clase 0..cortes.length del valor. */
export function claseDe(valor: number, cortes: number[]): number {
  let k = 0;
  while (k < cortes.length && valor >= cortes[k]) k++;
  return k;
}
