"""Contrato de datos entre el pipeline (Python) y la app (TypeScript).

El maestro y la app hablan esquemas distintos a propósito (`lng`/`lon`,
`nombre_local`/`nombre`, región oficial/corta) y la traducción vive solo en
los exportadores. Lo que estos tests cuidan es que los dos lados no se
desincronicen en silencio: una columna que el exportador deja de emitir, o
una marca que el maestro clasifica y la app no conoce, no rompen el build —
la app lee el CSV con `?raw` y un campo faltante llega como vacío. Por eso
el chequeo tiene que ser explícito.

Leen archivos fuente, no datos de un corte: prueban el contrato, no un mes.

El repo público (reali-dashboard) recibe este archivo pero no el pipeline
(`SCRAPER/`): ahí los tests del catálogo se saltan y los de esquema corren.
"""
import csv
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "SCRAPER" / "MINSAL_scraper"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "CONVENIENCIA"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "FERRETERIAS"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "MASCOTAS"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "SUPERMERCADOS"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "GIMNASIOS"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "BANCOS"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "SALUD"))
sys.path.insert(0, str(RAIZ / "SCRAPER" / "BELLEZA"))

import pytest  # noqa: E402

import exportar_farmacias_app  # noqa: E402
import exportar_movimientos_app  # noqa: E402
import exportar_verticales_app  # noqa: E402

try:
    from maestro_farmacias import CLASIFICACION
except ImportError:  # repo público: sin pipeline
    CLASIFICACION = None

requiere_pipeline = pytest.mark.skipif(CLASIFICACION is None,
                                       reason="sin SCRAPER/ (repo público)")

TYPES = (RAIZ / "src" / "types.ts").read_text(encoding="utf-8")
CONSTANTS = (RAIZ / "src" / "constants.ts").read_text(encoding="utf-8")


def campos_interface(nombre):
    """Campos de una `export interface` de types.ts, en orden."""
    m = re.search(rf"export interface {nombre} \{{(.*?)\n\}}", TYPES, re.S)
    assert m, f"no encontré la interface {nombre} en src/types.ts"
    return re.findall(r"^\s+(\w+)\??:", m.group(1), re.M)


def literales(texto):
    return re.findall(r'"([^"]+)"', texto)


def cabecera(ruta):
    with open(ruta, encoding="utf-8", newline="") as f:
        return next(csv.reader(f))


# ── B3: un solo catálogo de cadenas ───────────────────────────────────────────

@requiere_pipeline
def test_catalogo_de_cadenas_igual_en_pipeline_tipo_y_constantes():
    union = re.search(r"export type CadenaFarmaceutica =(.*?);", TYPES, re.S)
    lista = re.search(r"export const CADENAS: CadenaFarmaceutica\[\] = \[(.*?)\];",
                      CONSTANTS, re.S)
    assert union and lista
    pipeline = set(CLASIFICACION)
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ CLASIFICACION"
    assert set(literales(lista.group(1))) == pipeline, "CADENAS (constants.ts) ≠ CLASIFICACION"


def test_cada_cadena_tiene_color():
    union = re.search(r"export type CadenaFarmaceutica =(.*?);", TYPES, re.S)
    bloque = re.search(r"export const COLORES_CADENA[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and bloque
    con_color = set(re.findall(r'"([^"]+)":', bloque.group(1)))
    assert set(literales(union.group(1))) <= con_color


# ── B2: el CSV que emite el exportador es el que lee la app ──────────────────

def test_farmacias_exportador_coincide_con_tipo_farmacia():
    assert exportar_farmacias_app.ESQUEMA_APP == campos_interface("Farmacia")


def test_movimientos_exportador_coincide_con_tipo_movimiento():
    assert exportar_movimientos_app.ESQUEMA_APP == campos_interface("MovimientoFarmacia")


def test_csvs_publicados_respetan_el_esquema():
    datos = RAIZ / "src" / "data"
    assert cabecera(datos / "farmacias.csv") == exportar_farmacias_app.ESQUEMA_APP
    assert cabecera(datos / "movimientos.csv") == exportar_movimientos_app.ESQUEMA_APP


@requiere_pipeline
def test_tipos_y_formatos_del_exportador_son_los_del_pipeline():
    assert exportar_farmacias_app.TIPOS_VALIDOS == {t for t, _ in CLASIFICACION.values()}
    assert exportar_farmacias_app.FORMATOS_VALIDOS == {f for _, f in CLASIFICACION.values()}


# ── B4: capas de bencineras, conveniencia, ferreterías, mascotas y gimnasios ───────────────────────────────────

def test_verticales_exportador_coincide_con_sus_tipos():
    assert exportar_verticales_app.ESQUEMA_BENCINERAS == campos_interface("Bencinera")
    assert exportar_verticales_app.ESQUEMA_CONVENIENCIA == campos_interface("TiendaConveniencia")
    assert exportar_verticales_app.ESQUEMA_FERRETERIAS == campos_interface("Ferreteria")
    assert exportar_verticales_app.ESQUEMA_MASCOTAS == campos_interface("TiendaMascotas")
    assert exportar_verticales_app.ESQUEMA_SUPERMERCADOS == campos_interface("Supermercado")
    assert exportar_verticales_app.ESQUEMA_GIMNASIOS == campos_interface("Gimnasio")
    assert exportar_verticales_app.ESQUEMA_BANCOS == campos_interface("SucursalBancaria")
    assert exportar_verticales_app.ESQUEMA_SALUD == campos_interface("EstablecimientoSalud")
    assert exportar_verticales_app.ESQUEMA_BELLEZA == campos_interface("TiendaBelleza")


def test_csvs_de_verticales_publicados_respetan_el_esquema():
    datos = RAIZ / "src" / "data"
    assert cabecera(datos / "bencineras.csv") == exportar_verticales_app.ESQUEMA_BENCINERAS
    assert cabecera(datos / "conveniencia.csv") == exportar_verticales_app.ESQUEMA_CONVENIENCIA
    assert cabecera(datos / "ferreterias.csv") == exportar_verticales_app.ESQUEMA_FERRETERIAS
    assert cabecera(datos / "mascotas.csv") == exportar_verticales_app.ESQUEMA_MASCOTAS
    assert cabecera(datos / "supermercados.csv") == exportar_verticales_app.ESQUEMA_SUPERMERCADOS
    assert cabecera(datos / "gimnasios.csv") == exportar_verticales_app.ESQUEMA_GIMNASIOS
    assert cabecera(datos / "bancos.csv") == exportar_verticales_app.ESQUEMA_BANCOS
    assert cabecera(datos / "salud.csv") == exportar_verticales_app.ESQUEMA_SALUD
    assert cabecera(datos / "belleza.csv") == exportar_verticales_app.ESQUEMA_BELLEZA


def test_catalogos_de_verticales_igual_en_tipos_y_exportador():
    for union, catalogo in (("SegmentoBencinera", exportar_verticales_app.TIPOS_BENCINERAS),
                            ("FormatoBencinera", exportar_verticales_app.FORMATOS_BENCINERAS),
                            ("FormatoConveniencia", exportar_verticales_app.FORMATOS_CONVENIENCIA),
                            ("SegmentoFerreteria", exportar_verticales_app.TIPOS_FERRETERIAS),
                            ("FormatoFerreteria", exportar_verticales_app.FORMATOS_FERRETERIAS),
                            ("SegmentoMascotas", exportar_verticales_app.TIPOS_MASCOTAS),
                            ("FormatoMascotas", exportar_verticales_app.FORMATOS_MASCOTAS),
                            ("SegmentoSupermercado", exportar_verticales_app.TIPOS_SUPERMERCADOS),
                            ("FormatoSupermercado", exportar_verticales_app.FORMATOS_SUPERMERCADOS),
                            ("FuentePunto", exportar_verticales_app.FUENTES_PUNTO),
                            ("SegmentoGimnasio", exportar_verticales_app.TIPOS_GIMNASIOS),
                            ("FormatoGimnasio", exportar_verticales_app.FORMATOS_GIMNASIOS),
                            ("SegmentoBelleza", exportar_verticales_app.TIPOS_BELLEZA),
                            ("FormatoBelleza", exportar_verticales_app.FORMATOS_BELLEZA),
                            ("SegmentoBanco", exportar_verticales_app.TIPOS_BANCOS),
                            ("FormatoBanco", exportar_verticales_app.FORMATOS_BANCOS),
                            ("SistemaSalud", exportar_verticales_app.TIPOS_SALUD),
                            ("FormatoSalud", exportar_verticales_app.FORMATOS_SALUD),
                            ("NivelAtencionSalud", exportar_verticales_app.NIVELES_SALUD - {""}),
                            ("TipoDireccionSII", exportar_verticales_app.TIPOS_DIRECCION - {""})):
        m = re.search(rf"export type {union} =(.*?);", TYPES, re.S)
        assert m and set(literales(m.group(1))) == catalogo, union


@requiere_pipeline
def test_marcas_de_conveniencia_iguales_en_pipeline_tipo_y_constantes():
    from maestro_conveniencia import ADAPTADORES, OPERADOR
    union = re.search(r"export type MarcaConveniencia =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_CONVENIENCIA[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_CONVENIENCIA[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    pipeline = set(OPERADOR)
    assert len(ADAPTADORES) == len(pipeline), "una marca del scraper sin operador"
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ OPERADOR"
    assert set(literales(lista.group(1))) == pipeline, "MARCAS_CONVENIENCIA ≠ OPERADOR"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == pipeline


@requiere_pipeline
def test_marcas_de_ferreteria_iguales_en_pipeline_tipo_y_constantes():
    from maestro_ferreterias import TIPO
    union = re.search(r"export type MarcaFerreteria =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_FERRETERIA[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_FERRETERIA[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    pipeline = set(TIPO)
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ TIPO"
    assert set(literales(lista.group(1))) == pipeline, "MARCAS_FERRETERIA ≠ TIPO"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == pipeline


@requiere_pipeline
def test_marcas_de_mascotas_iguales_en_pipeline_tipo_y_constantes():
    from maestro_mascotas import ADAPTADORES, CADENA, FORMATOS, TIPOS
    union = re.search(r"export type MarcaMascotas =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_MASCOTAS[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_MASCOTAS[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    pipeline = set(CADENA.values())
    assert set(ADAPTADORES) == set(CADENA), "una marca del scraper sin cadena"
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ CADENA"
    assert set(literales(lista.group(1))) == pipeline, "MARCAS_MASCOTAS ≠ CADENA"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == pipeline
    assert set(TIPOS) == exportar_verticales_app.TIPOS_MASCOTAS
    assert set(FORMATOS) == exportar_verticales_app.FORMATOS_MASCOTAS


@requiere_pipeline
def test_marcas_de_gimnasio_iguales_en_pipeline_tipo_y_constantes():
    from maestro_gimnasios import ADAPTADORES, CADENA, FORMATOS, TIPOS
    union = re.search(r"export type MarcaGimnasio =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_GIMNASIO[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_GIMNASIO[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    pipeline = set(CADENA.values())
    assert set(ADAPTADORES) == set(CADENA), "una marca del scraper sin cadena"
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ CADENA"
    assert set(literales(lista.group(1))) == pipeline, "MARCAS_GIMNASIO ≠ CADENA"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == pipeline
    assert set(TIPOS) == exportar_verticales_app.TIPOS_GIMNASIOS
    assert set(FORMATOS) == exportar_verticales_app.FORMATOS_GIMNASIOS


@requiere_pipeline
def test_marcas_de_belleza_iguales_en_pipeline_tipo_y_constantes():
    from maestro_belleza import ADAPTADORES, CADENA, FORMATO, FORMATOS, TIPOS
    union = re.search(r"export type MarcaBelleza =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_BELLEZA[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_BELLEZA[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    pipeline = set(CADENA.values())
    assert set(ADAPTADORES) == set(CADENA) == set(FORMATO), "una marca del scraper sin cadena"
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ CADENA"
    assert set(literales(lista.group(1))) == pipeline, "MARCAS_BELLEZA ≠ CADENA"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == pipeline
    assert set(TIPOS) == exportar_verticales_app.TIPOS_BELLEZA
    assert set(FORMATOS) == exportar_verticales_app.FORMATOS_BELLEZA


@requiere_pipeline
def test_marcas_de_supermercado_iguales_en_pipeline_tipo_y_constantes():
    from maestro_supermercados import ADAPTADORES, CADENA, FORMATO, FORMATOS, MARCAS_SII, TIPOS
    union = re.search(r"export type MarcaSupermercado =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_SUPERMERCADO[^=_]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_SUPERMERCADO[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    # siigoogle no es una marca: sus cadenas salen del nombre de la ficha (MARCAS_SII)
    pipeline = set(CADENA.values()) | set(MARCAS_SII)
    assert set(ADAPTADORES) == set(CADENA) | {"siigoogle"}, "una marca del scraper sin cadena"
    assert set(FORMATO) == pipeline and set(FORMATO.values()) <= set(FORMATOS)
    assert set(literales(union.group(1))) == pipeline, "types.ts ≠ CADENA"
    assert set(literales(lista.group(1))) == pipeline, "MARCAS_SUPERMERCADO ≠ CADENA"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == pipeline
    assert set(TIPOS) == exportar_verticales_app.TIPOS_SUPERMERCADOS
    assert set(FORMATOS) == exportar_verticales_app.FORMATOS_SUPERMERCADOS


def test_bancos_iguales_en_catalogo_tipo_y_constantes():
    # bancos.py no lee datos ni red: no necesita requiere_pipeline
    from bancos import BANCOS, FORMATOS, TIPOS
    union = re.search(r"export type MarcaBanco =(.*?);", TYPES, re.S)
    lista = re.search(r"export const MARCAS_BANCO[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_BANCO[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    catalogo = set(BANCOS)
    assert set(literales(union.group(1))) == catalogo, "types.ts ≠ BANCOS"
    assert set(literales(lista.group(1))) == catalogo, "MARCAS_BANCO ≠ BANCOS"
    assert set(re.findall(r'"([^"]+)":', colores.group(1))) == catalogo
    assert set(TIPOS) == exportar_verticales_app.TIPOS_BANCOS
    assert set(FORMATOS) == exportar_verticales_app.FORMATOS_BANCOS


# ── B1: la demografía tipada es la del CSV real ──────────────────────────────

def test_demografia_censo_coincide_con_su_tipo():
    ruta = RAIZ / "src" / "data" / "demografia_censo.csv"
    assert cabecera(ruta) == campos_interface("DemografiaCenso")


@requiere_pipeline
def test_catalogos_de_salud_iguales_en_pipeline_tipo_y_constantes():
    from maestro_salud import CADENAS, FORMATOS, NIVELES, TIPOS
    union = re.search(r"export type DependenciaSalud =(.*?);", TYPES, re.S)
    lista = re.search(r"export const FORMATOS_SALUD[^=]*= \[(.*?)\];", CONSTANTS, re.S)
    colores = re.search(r"export const COLORES_SALUD[^=]*= \{(.*?)\};", CONSTANTS, re.S)
    assert union and lista and colores
    assert set(literales(union.group(1))) == set(CADENAS), "types.ts ≠ CADENAS"
    assert set(literales(lista.group(1))) == set(FORMATOS), "FORMATOS_SALUD ≠ FORMATOS"
    assert set(re.findall(r"^\s*(\w+):", colores.group(1), re.M)) == set(FORMATOS)
    assert set(TIPOS) == exportar_verticales_app.TIPOS_SALUD
    assert set(FORMATOS) == exportar_verticales_app.FORMATOS_SALUD
    assert set(NIVELES) == exportar_verticales_app.NIVELES_SALUD
