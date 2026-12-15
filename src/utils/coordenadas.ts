import { Farmacia } from "../types";

/**
 * Locales cuyo punto se puede dibujar y usar en cálculos de distancia.
 *
 * Un local con `coord_dudosa` existe y se cuenta en KPIs, tablas y movimientos,
 * pero su coordenada no cae en la comuna que declara y Google tampoco lo ubicó
 * ahí (ver process_minsal.resolver_local). Dibujarlo pone una farmacia de
 * Linares en el centro de Santiago; meterlo al motor territorial inventa
 * competencia donde no la hay.
 */
export function conCoordConfiable<T extends Pick<Farmacia, "coord_dudosa">>(fs: T[]): T[] {
  return fs.filter((f) => !f.coord_dudosa);
}

/**
 * ¿El local compite por la venta? Los institucionales (`tipo` = otra:
 * municipales, ligas, Coopercarab, clínicas) se muestran y se cuentan como
 * acceso, pero no entran al modelo de ventas ni al score (decidido 2026-12).
 * Misma regla que `cargar_tiendas` en SCRAPER/TERRITORIO/ventas_estimadas.py.
 */
export function compite(f: Pick<Farmacia, "tipo">): boolean {
  return f.tipo !== "otra";
}

/**
 * Locales de las capas de bencineras y conveniencia que se pueden dibujar:
 * punto confiable y presente. La CNE publica alguna estación sin coordenada;
 * se cuenta en la capa, pero no tiene dónde ir en el mapa.
 */
export function dibujables<T extends { coord_dudosa?: boolean; lat: number; lon: number }>(fs: T[]): T[] {
  return conCoordConfiable(fs).filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon));
}
