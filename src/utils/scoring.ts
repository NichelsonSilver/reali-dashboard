// Motor de scoring de sitios: combina demanda, calidad socioeconómica,
// presión competitiva y canibalización en un score 0-100 con desglose por
// componente (el desglose es lo que el analista de expansión defiende ante
// el comité — el número solo no basta).

import { RasgosSitio } from "./analogos";

// Lo que el score lee de la apertura simulada (ventasHuff.simularApertura o
// calorHex.preparaAperturas): cuánto vende el sitio y qué parte de eso se le
// quita a la red propia.
export interface AperturaScore {
  ventaEstimadaMes: number;
  pctDesdePropias: number;
}

// ── Pesos ────────────────────────────────────────────────────────────────────
// La venta incremental manda: es lo que el sitio le suma a la red, y ya trae
// adentro la demanda, el poder de compra (gasto EPF por grupo) y la
// competencia (el atractivo de las vecinas). Canibalizar pesa aparte porque
// además de restar venta debilita tiendas que ya pagan arriendo. Calibrables
// cuando existan ventas reales (regresión sobre análogos).

export interface PesosScoring {
  ventaIncremental: number;
  calidadNSE: number;
  competencia: number;
  canibalizacion: number;
}

export const PESOS_DEFAULT: PesosScoring = {
  ventaIncremental: 0.45,
  calidadNSE: 0.15,
  competencia: 0.15,
  canibalizacion: 0.25,
};

// Parte de la venta del sitio sacada a la red propia que anula el componente
// de canibalización. Hasta 2026-12 era 30%, pensado para el Huff simple: con
// el anidado (λ 0,7) la mediana de una Cruz Verde nueva en el Gran Santiago
// es 42% y el componente valía 0 en el 90% de las celdas.
export const CANIBALIZACION_ANULA = 0.6;

// ── Resultado ────────────────────────────────────────────────────────────────

export interface ComponenteScore {
  nombre: string;
  valor: number;  // 0..1 (1 = favorable)
  peso: number;
  detalle: string;
}

export interface ScoreSitio {
  score: number; // 0..100
  clasificacion: "Alto potencial" | "Atractivo" | "Evaluar con cautela" | "Descartable";
  componentes: ComponenteScore[];
}

// Cortes de la clasificación, de menor a mayor (los usa también la leyenda
// del mapa de calor, para que las dos lean igual).
export const CLASES_SCORE: { desde: number; clasificacion: ScoreSitio["clasificacion"] }[] = [
  { desde: 0, clasificacion: "Descartable" },
  { desde: 35, clasificacion: "Evaluar con cautela" },
  { desde: 55, clasificacion: "Atractivo" },
  { desde: 75, clasificacion: "Alto potencial" },
];

function clasificar(score: number): ScoreSitio["clasificacion"] {
  let c = CLASES_SCORE[0].clasificacion;
  for (const k of CLASES_SCORE) if (score >= k.desde) c = k.clasificacion;
  return c;
}

const millones = (clp: number) =>
  `$${Math.round(clp / 1e6).toLocaleString("es-CL")} M`;

// ── Cálculo ──────────────────────────────────────────────────────────────────

/**
 * `referenciaMes`: la venta que satura el componente de venta incremental, la
 * de un local p75 de la marca evaluada (`modelo_ventas.json`,
 * `venta_referencia_cadena`). `conRed` = false para una independiente: no
 * tiene red que canibalizar y el peso de ese componente se reparte entre los
 * otros, en vez de regalarle el máximo.
 *
 * Hasta 2026-12 el primer componente era el gasto en farmacia a 1 km, con un
 * tope (700 M$/mes) que el Gran Santiago denso pasa varias veces (Pedro de
 * Valdivia: 4.345 M$): ahí sumaba siempre lo máximo y, con NSE alto, el sitio
 * partía con 58 puntos aunque la competencia y la canibalización fueran las
 * peores. Lo que la zona gasta no dice cuánto de eso se lleva un local nuevo.
 */
export function calcularScore(
  rasgos: RasgosSitio,
  apertura: AperturaScore,
  referenciaMes: number,
  conRed = true,
  pesos: PesosScoring = PESOS_DEFAULT,
): ScoreSitio {
  const pctCanib = conRed ? apertura.pctDesdePropias : 0;
  const incremental = apertura.ventaEstimadaMes * (1 - pctCanib);
  const venta = referenciaMes > 0 ? Math.min(incremental / referenciaMes, 1) : 0;

  // NSE como poder de compra relativo del entorno (alto=1, medio=0.6, bajo=0.3
  // — escala propia del score). Ticket y mezcla (dermo, marcas) más que volumen.
  const calidadNSE =
    rasgos.pctNSEAlto * 1 + rasgos.pctNSEMedio * 0.6 + rasgos.pctNSEBajo * 0.3;

  // Presión competitiva: 10+ farmacias de otras marcas a 500 m saturan.
  const competencia = 1 - Math.min(rasgos.competidores500 / 10, 1);

  const canib = 1 - Math.min(pctCanib / CANIBALIZACION_ANULA, 1);

  const componentes: ComponenteScore[] = [
    {
      nombre: "Venta incremental",
      valor: venta,
      peso: pesos.ventaIncremental,
      detalle: conRed
        ? `${millones(incremental)} al mes que el sitio le suma a la red (vende ${millones(apertura.ventaEstimadaMes)}, ${Math.round(pctCanib * 100)}% sale de tiendas propias) · satura en ${millones(referenciaMes)}, un local p75 de la marca`
        : `${millones(incremental)} al mes · satura en ${millones(referenciaMes)}, un local p75 de su tipo`,
    },
    {
      nombre: "Calidad NSE",
      valor: calidadNSE,
      peso: pesos.calidadNSE,
      detalle: `${Math.round(rasgos.pctNSEAlto * 100)}% NSE alto · ${Math.round(rasgos.pctNSEMedio * 100)}% medio · ${Math.round(rasgos.pctNSEBajo * 100)}% bajo`,
    },
    {
      nombre: "Competencia",
      valor: competencia,
      peso: pesos.competencia,
      detalle: `${rasgos.competidores500} farmacias de otras marcas a 500 m`,
    },
  ];
  if (conRed) {
    componentes.push({
      nombre: "Canibalización",
      valor: canib,
      peso: pesos.canibalizacion,
      detalle: `${Math.round(pctCanib * 100)}% de la venta del sitio saldría de tiendas propias (anula el componente desde ${Math.round(CANIBALIZACION_ANULA * 100)}%)`,
    });
  }

  // sin red propia, los pesos que quedan se reescalan para sumar 1
  const total = componentes.reduce((s, c) => s + c.peso, 0);
  for (const c of componentes) c.peso = c.peso / total;

  const score = Math.round(
    componentes.reduce((s, c) => s + c.valor * c.peso, 0) * 100,
  );

  return { score, clasificacion: clasificar(score), componentes };
}
