// Canibalización predicha contra la real: el paso que calibra el modelo
// cuando la cadena entregue ventas antes y después de una apertura.
//
// La predicción es la del dosier (ventasHuff.simularApertura). Hasta 2026-12
// este archivo traía un Huff propio, en hogares y con todas las farmacias
// iguales: la comparación habría calibrado un modelo que nadie mostraba.

import { Farmacia } from "../types";
import { ResultadoApertura } from "./ventasHuff";

// Venta de cada tienda propia cercana antes y después (mismo mes de años
// distintos o promedio móvil, para aislar estacionalidad).
export interface ImpactoRealTienda {
  idFarmacia: string;
  ventaAntesCLP: number;
  ventaDespuesCLP: number;
}

export interface ComparacionCanibalizacion {
  farmacia: Farmacia;
  pctPredicho: number;
  pctReal: number;
  errorPuntos: number; // predicho - real, en puntos porcentuales
}

/**
 * Cruza por tienda. Las tiendas con dato real que el modelo no vio afectadas
 * no salen en `apertura.propias`: se comparan con una predicción de 0 si
 * vienen en `red`, porque dejarlas fuera escondería justo ese error.
 */
export function compararPrediccionVsReal(
  apertura: Pick<ResultadoApertura, "propias">,
  reales: ImpactoRealTienda[],
  red: Farmacia[],
): ComparacionCanibalizacion[] {
  const predicho = new Map(apertura.propias.map((t) => [t.farmacia.id, t.pctCanibalizado]));
  const porId = new Map(red.map((f) => [f.id, f]));
  return reales
    .filter((r) => porId.has(r.idFarmacia) && r.ventaAntesCLP > 0) // sin venta previa no hay % que medir
    .map((r) => {
      const pctPredicho = predicho.get(r.idFarmacia) ?? 0;
      const pctReal = (r.ventaAntesCLP - r.ventaDespuesCLP) / r.ventaAntesCLP;
      return {
        farmacia: porId.get(r.idFarmacia)!,
        pctPredicho, pctReal,
        errorPuntos: (pctPredicho - pctReal) * 100,
      };
    });
}
