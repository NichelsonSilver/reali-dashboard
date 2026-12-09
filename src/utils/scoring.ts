// Motor de scoring de sitios: combina demanda, calidad socioeconómica,
// presión competitiva y canibalización en un score 0-100 con desglose por
// componente (el desglose es lo que el analista de expansión defiende ante
// el comité — el número solo no basta).

import { RasgosSitio } from "./analogos";
// Basta con la parte de la venta nueva que sale de la red propia: la da
// tanto el Huff de canibalizacion.ts como la apertura de ventasHuff.ts.
export interface CanibalizacionScore {
  pctDesdePropias: number;
}

// ── Pesos ────────────────────────────────────────────────────────────────────
// Punto de partida razonable para farmacia de cercanía: la demanda manda,
// canibalizar la red propia pesa más que enfrentar competencia (la venta
// canibalizada es pérdida neta para la cadena; la competencia solo reparte).
// Calibrables cuando existan ventas reales (regresión sobre análogos).

export interface PesosScoring {
  demanda: number;
  calidadNSE: number;
  competencia: number;
  canibalizacion: number;
}

export const PESOS_DEFAULT: PesosScoring = {
  demanda: 0.40,
  calidadNSE: 0.20,
  competencia: 0.15,
  canibalizacion: 0.25,
};

// Gasto mensual en farmacia a 1 km que satura el componente de demanda.
// Hasta 2026-12 la demanda eran hogares a 1 km, saturando en 15.000: no veía
// el flujo, y las celdas destino (metro, comercio) puntuaban menos que las
// dormitorio teniendo 3,4 veces su demanda. El tope se eligió para que sature
// la misma parte de las celdas del Gran Santiago que antes (43%, medido
// 2026-12 en el maestro con el SII 2025: el cuantil da 694 M$), así las bandas
// 35 / 55 / 75 conservan su sentido y lo que cambia es el orden entre celdas.
export const DEMANDA_SATURACION_MES = 700_000_000;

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
 * `demanda1kmMes`: gasto mensual en farmacia de los hexágonos a 1 km
 * (`ventasHuff.demandaEnRadio`), con el de la gente de paso incluido.
 */
export function calcularScore(
  rasgos: RasgosSitio,
  demanda1kmMes: number,
  canibalizacion: CanibalizacionScore | null,
  pesos: PesosScoring = PESOS_DEFAULT,
): ScoreSitio {
  const demanda = Math.min(demanda1kmMes / DEMANDA_SATURACION_MES, 1);

  // NSE como poder de compra relativo del entorno (alto=1, medio=0.6, bajo=0.3
  // — escala propia del score).
  const calidadNSE =
    rasgos.pctNSEAlto * 1 + rasgos.pctNSEMedio * 0.6 + rasgos.pctNSEBajo * 0.3;

  // Presión competitiva: 10+ farmacias de otras cadenas a 500 m saturan.
  const competencia = 1 - Math.min(rasgos.competidores500 / 10, 1);

  // Canibalización: 30%+ de la venta nueva saliendo de tiendas propias anula
  // el componente. Sin capa NSE (o sin tiendas propias cerca) = neutro (1).
  const pctCanib = canibalizacion?.pctDesdePropias ?? 0;
  const canib = 1 - Math.min(pctCanib / 0.3, 1);

  const componentes: ComponenteScore[] = [
    {
      nombre: "Demanda",
      valor: demanda,
      peso: pesos.demanda,
      detalle: `${millones(demanda1kmMes)} al mes de gasto en farmacia a 1 km, con el de paso (satura en ${millones(DEMANDA_SATURACION_MES)}) · ${rasgos.hogares1km.toLocaleString("es-CL")} hogares`,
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
      detalle: `${rasgos.competidores500} farmacias de otras cadenas a 500 m`,
    },
    {
      nombre: "Canibalización",
      valor: canib,
      peso: pesos.canibalizacion,
      detalle: canibalizacion
        ? `${Math.round(pctCanib * 100)}% de la venta nueva saldría de tiendas propias`
        : "Sin tiendas propias en el radio de análisis",
    },
  ];

  const score = Math.round(
    componentes.reduce((s, c) => s + c.valor * c.peso, 0) * 100,
  );

  return { score, clasificacion: clasificar(score), componentes };
}
