// === FARMACIAS ===

export interface Farmacia {
  id: string;
  nombre: string;
  cadena: CadenaFarmaceutica;
  /** Segmento de retail. Siempre presente: el maestro lo garantiza. */
  tipo: SegmentoLocal;
  /** Modelo de tienda. Una perfumería vende farma, pero no es sustituto directo. */
  formato: FormatoLocal;
  direccion: string;
  comuna: string;
  /** CUT del INE — llave de join con el censo. Nulo si la coord cae fuera de comuna. */
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** Modalidad declarada en MINSAL (Privada, Turno, Municipal…). Vacía en cadenas. */
  modalidad?: string;
  telefono?: string;
  horario?: string;
  /**
   * El punto no cae en la comuna declarada y Google tampoco lo ubicó ahí. Se
   * cuenta, pero no se dibuja ni entra al motor territorial (utils/coordenadas).
   */
  coord_dudosa?: boolean;
  /**
   * activa | cerrada_temporal. Temporal = cerrada en el registro de
   * decisiones o ausente de la fuente hace < 3 meses: se dibuja y se cuenta,
   * marcada. A los 3 meses pasa a cerrada y deja de publicarse.
   */
  estado?: EstadoLocal;
  /** Corte 'AAAA-MM' desde el que está cerrada temporalmente. */
  cerrada_desde?: string;
  /** Mes del corte al que pertenece el dato, en ISO 'AAAA-MM'. */
  fecha_corte?: string;
}

/**
 * Cómo compite el local. Una cadena pelea con logística y precio nacional; una
 * independiente, por barrio. 'otra' agrupa lo no comercial (municipal, hospital,
 * veterinaria), que no debe contaminar el análisis de retail privado.
 */
export type SegmentoLocal = "cadena" | "independiente" | "otra";

export type FormatoLocal = "farmacia" | "perfumeria";

export type EstadoLocal = "activa" | "cerrada_temporal";

/**
 * Las 13 marcas del maestro. Ecofarmacia y La Rebaja tienen scraper propio pero
 * operan como independientes: conservan su marca acá y su `tipo` las clasifica.
 */
export type CadenaFarmaceutica =
  | "Cruz Verde"
  | "Salcobrand"
  | "Ahumada"
  | "Dr. Simi"
  | "Maicao"
  | "Preunic"
  | "Liquimax"
  | "Knop"
  | "Redfarma"
  | "Ecofarmacia"
  | "La Rebaja"
  | "Independiente"
  | "Otra";

// === CAPAS DE OTROS VERTICALES (bencineras, conveniencia, ferreterías, mascotas) ===

/**
 * Una estación de servicio del maestro CNE (scripts/exportar_verticales_app.py).
 * Es entorno del mapa, no competencia de una farmacia: no entra al motor territorial.
 */
export interface Bencinera {
  id: string;
  nombre: string;
  /** Bandera: Copec, Shell, Aramco… */
  cadena: string;
  tipo: SegmentoBencinera;
  /** Sale de lo que vende la estación, no de la bandera. */
  formato: FormatoBencinera;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  /** NaN si la CNE publica la estación sin punto: se cuenta, no se dibuja. */
  lat: number;
  lon: number;
  /** Códigos de la CNE separados por '|': 93, 95, 97, DI, GLP, GNC, KE. */
  combustibles?: string;
  atencion?: string;
  electrolinera?: boolean;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  fecha_corte?: string;
}

export type SegmentoBencinera = "mayorista" | "regional" | "independiente";

export type FormatoBencinera = "combustible" | "gas_vehicular" | "sin_dato";

/** Una tienda del maestro de conveniencia (buscador de cada marca). */
export interface TiendaConveniencia {
  id: string;
  nombre: string;
  cadena: MarcaConveniencia;
  /** calle | bencinera: solo la tipología que declara la marca. */
  formato: FormatoConveniencia;
  tipologia?: string;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** Estación CNE de la bandera del operador más cercana (tiendas de bencinera). */
  id_estacion_cne?: string;
  servicios?: string;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /**
   * Fecha del dato, 'AAAA-MM-DD'. Casi siempre la captura; una marca leída de
   * un archivo (Spid, sitio caído) trae la fecha de la copia.
   */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaConveniencia = "OXXO" | "Pronto" | "Upa" | "aStop" | "Spid";

export type FormatoConveniencia = "calle" | "bencinera";

/**
 * Una ferretería del maestro (buscador de cada marca + directorio SII).
 * Entorno del mapa, igual que bencineras y conveniencia.
 */
export interface Ferreteria {
  id: string;
  nombre: string;
  cadena: MarcaFerreteria;
  tipo: SegmentoFerreteria;
  /** hogar (Easy, Homecenter) | constructor | ferreteria de barrio. */
  formato: FormatoFerreteria;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** Servicios o rubros que publica la marca, separados por '|'. */
  rubros?: string;
  /**
   * Solo las del SII. DOMICILIO es la dirección tributaria de la sociedad:
   * a menudo la casa del dueño o el contador, no el local.
   */
  tipo_direccion?: TipoDireccionSII;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha del dato, 'AAAA-MM-DD' (captura del buscador o del SII). */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaFerreteria = "Easy" | "Sodimac" | "Imperial" | "Construmart" | "Chilemat" | "MTS" | "Independiente";

export type SegmentoFerreteria = "cadena" | "independiente";

export type FormatoFerreteria = "hogar" | "constructor" | "ferreteria";

export type TipoDireccionSII = "CASA MATRIZ" | "SUCURSAL" | "DOMICILIO";

/**
 * Una tienda de mascotas del maestro (buscador de cada marca). Los petshops
 * independientes del SII no llegan a la app: son solo densidad por comuna.
 */
export interface TiendaMascotas {
  id: string;
  nombre: string;
  cadena: MarcaMascotas;
  tipo: SegmentoMascotas;
  /** Un solo valor: ninguna marca publica por tienda si tiene clínica. */
  formato: FormatoMascotas;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** Lo que la marca publica de la tienda, separado por '|'. */
  servicios?: string;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha del dato, 'AAAA-MM-DD' (captura del buscador). */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaMascotas = "SuperZoo" | "Club de Perros y Gatos" | "Tus Mascotas" | "Razas Pet";

export type SegmentoMascotas = "cadena";

export type FormatoMascotas = "petshop";

/**
 * Un supermercado del maestro (buscador de cada marca). Los independientes
 * del SII no llegan a la app: son solo densidad por comuna.
 */
export interface Supermercado {
  id: string;
  nombre: string;
  cadena: MarcaSupermercado;
  tipo: SegmentoSupermercado;
  /** Formato de la marca, no medido por tienda. */
  formato: FormatoSupermercado;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** Lo que la marca publica de la tienda, separado por '|'. */
  servicios?: string;
  /** 'google' si la marca no publica punto o el suyo es el centro del pueblo. */
  fuente_punto?: FuentePunto;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha del dato, 'AAAA-MM-DD' (captura del buscador). */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaSupermercado =
  | "Jumbo" | "Santa Isabel" | "Unimarc" | "Tottus" | "Super 10" | "Mass"
  | "Lider" | "Lider Express" | "aCuenta" | "Central Mayorista" | "Alvi";

export type SegmentoSupermercado = "cadena";

export type FormatoSupermercado = "hipermercado" | "supermercado" | "descuento" | "mayorista";

export type FuentePunto = "marca" | "google";

/**
 * Una sede de gimnasio del maestro (buscador de cada marca, vertical 8). Los
 * gimnasios independientes del SII no llegan a la app: son solo densidad.
 */
export interface Gimnasio {
  id: string;
  nombre: string;
  cadena: MarcaGimnasio;
  tipo: SegmentoGimnasio;
  /** Un solo valor: ninguna marca publica una tipología comparable por sede. */
  formato: FormatoGimnasio;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha del dato, 'AAAA-MM-DD' (captura del buscador). */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaGimnasio = "SmartFit" | "Sportlife";

export type SegmentoGimnasio = "cadena";

export type FormatoGimnasio = "gimnasio";

/**
 * Una tienda de belleza del maestro (vertical 10): DBS, Maicao y otras. Preunic
 * y Liquimax no están acá, van con las farmacias. Los independientes del SII
 * son solo densidad por comuna.
 */
export interface TiendaBelleza {
  id: string;
  nombre: string;
  cadena: MarcaBelleza;
  tipo: SegmentoBelleza;
  /** multimarca (DBS, Blush Bar, Maicao) | profesional (Sally) | monomarca (Lush, Bath & Body Works). */
  formato: FormatoBelleza;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** MINSAL publica hoy una farmacia en la tienda (solo Maicao). */
  farmacia?: boolean;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha del dato, 'AAAA-MM-DD'. */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaBelleza = "DBS" | "Maicao" | "Sally Beauty" | "Blush Bar" | "Lush" | "Bath & Body Works";

export type SegmentoBelleza = "cadena";

export type FormatoBelleza = "multimarca" | "profesional" | "monomarca";

/**
 * Una sucursal bancaria del maestro (vertical 6): candidato del directorio SII
 * confirmado en Google Maps, contrastado con el conteo de la CMF por comuna.
 */
export interface SucursalBancaria {
  id: string;
  nombre: string;
  cadena: MarcaBanco;
  tipo: SegmentoBanco;
  /** sucursal | workcafe (Santander) | serviestado (express de BancoEstado). */
  formato: FormatoBanco;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha de la consulta a Google que confirmó la sucursal, 'AAAA-MM-DD'. */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type MarcaBanco =
  | "BancoEstado" | "Banco de Chile" | "BCI" | "Santander" | "Scotiabank" | "Itaú"
  | "Banco Falabella" | "BICE" | "Banco Ripley" | "Consorcio" | "Internacional";

export type SegmentoBanco = "estatal" | "privado" | "retail";

export type FormatoBanco = "sucursal" | "workcafe" | "serviestado";

/**
 * Un establecimiento de salud del registro DEIS (vertical 9): hospitales,
 * clínicas, APS, urgencias, postas y centros médicos. Laboratorios, dentales,
 * vacunatorios y diálisis no entran al maestro.
 */
export interface EstablecimientoSalud {
  id: string;
  nombre: string;
  /** Quién lo opera: la dependencia administrativa del DEIS, no una marca. */
  cadena: DependenciaSalud;
  tipo: SistemaSalud;
  formato: FormatoSalud;
  direccion: string;
  comuna: string;
  cod_comuna?: number;
  region: string;
  lat: number;
  lon: number;
  /** Nivel de atención del DEIS; vacío donde dice "No Aplica". */
  nivel?: NivelAtencionSalud;
  /** El DEIS declara servicio de urgencia. */
  urgencia?: boolean;
  coord_dudosa?: boolean;
  estado?: EstadoLocal;
  cerrada_desde?: string;
  /** Fecha del listado DEIS, 'AAAA-MM-DD'. */
  fecha_dato?: string;
  fecha_corte?: string;
}

export type DependenciaSalud =
  | "Municipal" | "Servicio de Salud" | "Privado" | "Fuerzas Armadas y de Orden"
  | "Gendarmería" | "Otra";

/** institucional = FFAA, Carabineros, PDI y Gendarmería: población cerrada. */
export type SistemaSalud = "publico" | "privado" | "institucional";

export type FormatoSalud = "hospital" | "clinica" | "aps" | "urgencia" | "posta" | "centro_medico";

export type NivelAtencionSalud = "primario" | "secundario" | "terciario";

// === DEMOGRAFÍA ===

/**
 * Una fila de `demografia_censo.csv`: Censo 2024 agregado por comuna, nacional
 * (scripts/agregar_censo.py). El NSE no vive acá: por comuna es el GSE AIM
 * (`GseComuna`, useGseAim) y por unidad vecinal la capa estimada (`PropsUV`).
 */
export interface DemografiaCenso {
  cod_comuna: string;
  nombre_comuna: string;
  region: string;
  poblacion: number;
  hombres: number;
  mujeres: number;
  edad_0_14: number;
  edad_15_29: number;
  edad_30_44: number;
  edad_45_59: number;
  edad_60_mas: number;
  escolaridad_promedio: number;
  hogares: number; // jefes de hogar del censo: pondera el GSE AIM entre comunas
}

// === APERTURAS / CIERRES ===

/**
 * Una fila de `movimientos.csv` (salida de diff_maestro.py, apilada por
 * scripts/exportar_movimientos_app.py). `mes_deteccion` es el corte en que el
 * id apareció o desapareció del registro — detección, no fecha de inauguración.
 */
export interface MovimientoFarmacia {
  id: string;
  movimiento: "apertura" | "cierre";
  mes_deteccion: string; // AAAA-MM
  cadena: CadenaFarmaceutica;
  tipo: SegmentoLocal;
  formato: FormatoLocal;
  nombre: string;
  direccion: string;
  comuna: string;
  region: string;
  lat: number;
  lon: number;
}

// === VENTAS ===

export interface VentasCadena {
  cadena: CadenaFarmaceutica;
  periodo: string; // "2026-01", "2026-02", etc.
  monto: number;
  unidades?: number;
}

// === FILTROS ===

export interface FiltrosActivos {
  cadenas: CadenaFarmaceutica[];
  regiones: string[];
  comunas: string[];
  zonas: string[]; // IDs de zonas geográficas del cliente
}

// === ZONAS GEOGRÁFICAS (GeoJSON) ===

export interface ZonaGeografica {
  type: "Feature";
  properties: {
    id: string;
    nombre: string;
    [key: string]: unknown;
  };
  geometry: GeoJSON.Geometry;
}

// === KPIs ===

export interface KPIs {
  total_farmacias: number;
  aperturas_mes: number;
  cierres_mes: number;
  farmacias_por_cadena: Record<CadenaFarmaceutica, number>;
  poblacion_zona: number;
  distribucion_nse: {
    abc1: number;
    c2: number;
    c3: number;
    d: number;
    e: number;
  };
}

// ── Modelo de ventas (SCRAPER/TERRITORIO/exportar_modelo_app.py) ─────────────

/** Demanda mensual de farmacia de un hexágono H3, en pesos de venta (ya ajustada al SII). */
export interface ZonaDemanda {
  h3: string;
  lat: number;
  lon: number;
  cod_comuna: number;
  comuna: string;
  region: string;
  demanda_mes: number;
  /** La de los que viven en la celda; demanda_mes − esto es el saldo de la gente de paso. */
  demanda_residente_mes?: number;
}

/** Demanda de los hogares rurales de una comuna; se reparte entre sus farmacias. */
export interface DemandaRural {
  cod_comuna: number;
  comuna: string;
  region: string;
  demanda_rural_mes: number;
}

/** Parámetros del Huff calibrado (public/data/modelo_ventas.json). */
export interface ModeloVentas {
  fecha_corte: string;
  uf: number;
  factor_sii: number;
  alfa: number;
  beta: number;
  piso_m: number;
  radio_m: number;
  vecinas_respaldo: number;
  atractivo_formato: Record<string, number>;
  /** Cadenas con atractivo propio; las que no están compiten como independiente (1). */
  atractivo_cadena: Record<string, number>;
  /** Lealtad a la marca del Huff anidado (1 = Huff simple). Supuesto, sin calibrar. */
  lambda_marca?: number;
  /** Atractivo extra de un local en un eje comercial: × (1 + gamma_eje × eje). Supuesto. */
  gamma_eje?: number;
  /** Eje comercial (0 a 1) de un punto. No viene en el JSON: lo agrega `conEje` (ejeComercial.ts). */
  valorEje?: (p: { lat: number; lon: number }) => number;
  /** Atractivo por cadena calibrado con el SII para cada λ que el dosier deja elegir. */
  atractivo_por_lambda?: Record<string, Record<string, number>>;
  /** Venta mensual de un local p75 de cada marca: lo que satura el score de un sitio. */
  venta_referencia_cadena?: Record<string, number>;
}
