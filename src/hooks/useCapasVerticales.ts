import { useEffect, useState } from "react";
import Papa from "papaparse";
import { Ancla, TIPOS_ANCLA, anclasDeFilas } from "../utils/ejeComercial";
import {
  Bencinera, EstadoLocal, Ferreteria, FormatoBencinera, FormatoConveniencia,
  FormatoFerreteria, FormatoMascotas, MarcaConveniencia, MarcaFerreteria, MarcaMascotas,
  SegmentoBencinera, SegmentoFerreteria, SegmentoMascotas, TiendaConveniencia, TiendaMascotas,
  TipoDireccionSII, Gimnasio, MarcaGimnasio, SegmentoGimnasio, FormatoGimnasio,
  FormatoSupermercado, FuentePunto, MarcaSupermercado, SegmentoSupermercado, Supermercado,
  FormatoBanco, MarcaBanco, SegmentoBanco, SucursalBancaria,
  DependenciaSalud, EstablecimientoSalud, FormatoSalud, NivelAtencionSalud, SistemaSalud,
  FormatoBelleza, MarcaBelleza, SegmentoBelleza, TiendaBelleza,
} from "../types";

// Las capas de otros verticales se piden recién al encenderlas: el
// import dinámico de `?raw` deja cada CSV en su propio chunk, fuera del bundle
// que carga la página. Una promesa por capa: encender y apagar no re-descarga.
const CARGAS = {
  bencineras: () => import("../data/bencineras.csv?raw").then((m) => m.default),
  conveniencia: () => import("../data/conveniencia.csv?raw").then((m) => m.default),
  ferreterias: () => import("../data/ferreterias.csv?raw").then((m) => m.default),
  mascotas: () => import("../data/mascotas.csv?raw").then((m) => m.default),
  supermercados: () => import("../data/supermercados.csv?raw").then((m) => m.default),
  gimnasios: () => import("../data/gimnasios.csv?raw").then((m) => m.default),
  bancos: () => import("../data/bancos.csv?raw").then((m) => m.default),
  salud: () => import("../data/salud.csv?raw").then((m) => m.default),
  belleza: () => import("../data/belleza.csv?raw").then((m) => m.default),
};
type Capa = keyof typeof CARGAS;
const cache = new Map<Capa, Promise<string>>();

type Fila = Record<string, string>;

function pedir(capa: Capa): Promise<string> {
  let p = cache.get(capa);
  if (!p) {
    p = CARGAS[capa]();
    p.catch(() => cache.delete(capa)); // un fallo de red se puede reintentar
    cache.set(capa, p);
  }
  return p;
}

const filas = (raw: string) => Papa.parse<Fila>(raw, { header: true, skipEmptyLines: true }).data;

/** Anclas del componente "Eje comercial" del score. Comparte la descarga con las capas del mapa. */
export async function cargarAnclas(): Promise<Ancla[]> {
  const porTipo = await Promise.all(
    TIPOS_ANCLA.map(async (t) => anclasDeFilas(t, filas(await pedir(t)))),
  );
  return porTipo.flat();
}

const texto = (v?: string) => v?.trim() || undefined;
// lat/lon vacíos quedan en NaN: el local se cuenta, la capa no lo dibuja.
const num = (v?: string) => (v?.trim() ? Number(v) : NaN);
const estado = (v?: string): EstadoLocal => (v?.trim() === "cerrada_temporal" ? "cerrada_temporal" : "activa");

function base(row: Fila) {
  return {
    id: row.id?.trim() ?? "",
    nombre: row.nombre?.trim() ?? "",
    direccion: row.direccion?.trim() ?? "",
    comuna: row.comuna?.trim() ?? "",
    cod_comuna: row.cod_comuna ? Number(row.cod_comuna) : undefined,
    region: row.region?.trim() ?? "",
    lat: num(row.lat),
    lon: num(row.lon),
    coord_dudosa: row.coord_dudosa?.trim() === "1",
    estado: estado(row.estado),
    cerrada_desde: texto(row.cerrada_desde),
    fecha_corte: texto(row.fecha_corte),
  };
}

const PARSERS = {
  bencineras: (row: Fila): Bencinera => ({
    ...base(row),
    cadena: row.cadena?.trim() ?? "",
    tipo: row.tipo?.trim() as SegmentoBencinera,
    formato: row.formato?.trim() as FormatoBencinera,
    combustibles: texto(row.combustibles),
    atencion: texto(row.atencion),
    electrolinera: row.electrolinera?.trim() === "1",
  }),
  conveniencia: (row: Fila): TiendaConveniencia => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaConveniencia,
    formato: row.formato?.trim() as FormatoConveniencia,
    tipologia: texto(row.tipologia),
    id_estacion_cne: texto(row.id_estacion_cne),
    servicios: texto(row.servicios),
    fecha_dato: texto(row.fecha_dato),
  }),
  ferreterias: (row: Fila): Ferreteria => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaFerreteria,
    tipo: row.tipo?.trim() as SegmentoFerreteria,
    formato: row.formato?.trim() as FormatoFerreteria,
    rubros: texto(row.rubros),
    tipo_direccion: texto(row.tipo_direccion) as TipoDireccionSII | undefined,
    fecha_dato: texto(row.fecha_dato),
  }),
  mascotas: (row: Fila): TiendaMascotas => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaMascotas,
    tipo: row.tipo?.trim() as SegmentoMascotas,
    formato: row.formato?.trim() as FormatoMascotas,
    servicios: texto(row.servicios),
    fecha_dato: texto(row.fecha_dato),
  }),
  supermercados: (row: Fila): Supermercado => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaSupermercado,
    tipo: row.tipo?.trim() as SegmentoSupermercado,
    formato: row.formato?.trim() as FormatoSupermercado,
    servicios: texto(row.servicios),
    fuente_punto: texto(row.fuente_punto) as FuentePunto | undefined,
    fecha_dato: texto(row.fecha_dato),
  }),
  gimnasios: (row: Fila): Gimnasio => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaGimnasio,
    tipo: row.tipo?.trim() as SegmentoGimnasio,
    formato: row.formato?.trim() as FormatoGimnasio,
    fecha_dato: texto(row.fecha_dato),
  }),
  bancos: (row: Fila): SucursalBancaria => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaBanco,
    tipo: row.tipo?.trim() as SegmentoBanco,
    formato: row.formato?.trim() as FormatoBanco,
    fecha_dato: texto(row.fecha_dato),
  }),
  salud: (row: Fila): EstablecimientoSalud => ({
    ...base(row),
    cadena: row.cadena?.trim() as DependenciaSalud,
    tipo: row.tipo?.trim() as SistemaSalud,
    formato: row.formato?.trim() as FormatoSalud,
    nivel: texto(row.nivel) as NivelAtencionSalud | undefined,
    urgencia: row.urgencia?.trim() === "1",
  }),
  belleza: (row: Fila): TiendaBelleza => ({
    ...base(row),
    cadena: row.cadena?.trim() as MarcaBelleza,
    tipo: row.tipo?.trim() as SegmentoBelleza,
    formato: row.formato?.trim() as FormatoBelleza,
    farmacia: row.farmacia?.trim() === "1",
    fecha_dato: texto(row.fecha_dato),
  }),
};

function useCapa<T>(capa: Capa, activa: boolean, parse: (r: Fila) => T) {
  const [datos, setDatos] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activa || datos) return;
    let cancelado = false;
    setLoading(true);
    pedir(capa)
      .then((raw) => {
        if (!cancelado) setDatos(filas(raw).map(parse));
      })
      .catch((e) => { if (!cancelado) setError(e instanceof Error ? e.message : `Error al cargar ${capa}`); })
      .finally(() => { if (!cancelado) setLoading(false); });
    return () => { cancelado = true; };
  }, [capa, activa, datos, parse]);

  return { datos, loading, error };
}

export function useBencineras(activa: boolean) {
  return useCapa("bencineras", activa, PARSERS.bencineras);
}

export function useConveniencia(activa: boolean) {
  return useCapa("conveniencia", activa, PARSERS.conveniencia);
}

export function useFerreterias(activa: boolean) {
  return useCapa("ferreterias", activa, PARSERS.ferreterias);
}

export function useMascotas(activa: boolean) {
  return useCapa("mascotas", activa, PARSERS.mascotas);
}

export function useSupermercados(activa: boolean) {
  return useCapa("supermercados", activa, PARSERS.supermercados);
}

export function useGimnasios(activa: boolean) {
  return useCapa("gimnasios", activa, PARSERS.gimnasios);
}

export function useBancos(activa: boolean) {
  return useCapa("bancos", activa, PARSERS.bancos);
}

export function useSalud(activa: boolean) {
  return useCapa("salud", activa, PARSERS.salud);
}

export function useBelleza(activa: boolean) {
  return useCapa("belleza", activa, PARSERS.belleza);
}
