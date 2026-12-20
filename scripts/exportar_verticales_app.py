"""
exportar_verticales_app.py — Maestros de los verticales 2 a 9 → base de la app.

Mismo papel que exportar_farmacias_app.py para los verticales 2 a 5: la
traducción dominio → UI vive acá y solo acá (`lng` → `lon`, `nombre_local` →
`nombre`, región oficial → corta con la misma REGION_CORTA, sin fallback).

Lo que NO viaja a la app:
  · `operador` de conveniencia: dice quién opera la marca, y la guarda del
    espejo público bloquea el nombre del cliente. El dato vive en el maestro.
    En ferreterías tampoco viaja, por la misma regla aunque hoy no choque.
  · `fuente`, `id_fuente`, `requiere_revision`, `en_fuente`: plomería del pipeline.
  · las filas `cerrada`, igual que en farmacias.

`fecha_dato` (conveniencia) es la fecha del dato, no la del corte: casi siempre
la de la captura, pero una marca leída de un archivo (Spid desde Wayback)
trae la de la copia. Así la edad del dato llega al popup.

`tipo_direccion` (ferreterías SII) viaja: el DOMICILIO de una sociedad chica
suele ser la casa del dueño o el contador, no el local, y el popup lo dice.

Escribe los maestros privados en datos_maestros/; de ahí manda
tools/generar_demo.py, que recorta la muestra publicable.

Uso:
    python scripts/exportar_verticales_app.py \
        --bencineras  SCRAPER/BENCINERAS/EXCEL_WS/MAESTRO_BENCINERAS_<corte>.xlsx \
        --conveniencia SCRAPER/CONVENIENCIA/EXCEL_WS/MAESTRO_CONVENIENCIA_<corte>.xlsx         --ferreterias SCRAPER/FERRETERIAS/EXCEL_WS/MAESTRO_FERRETERIAS_<corte>.xlsx         --mascotas    SCRAPER/MASCOTAS/EXCEL_WS/MAESTRO_MASCOTAS_<corte>.xlsx         --gimnasios   SCRAPER/GIMNASIOS/EXCEL_WS/MAESTRO_GIMNASIOS_<corte>.xlsx         --salud       SCRAPER/SALUD/EXCEL_WS/MAESTRO_SALUD_<corte>.xlsx
    # --verificar: valida sin escribir
"""

import argparse
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from exportar_farmacias_app import REGION_CORTA  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

RAIZ = Path(__file__).resolve().parents[1]
MAESTROS = RAIZ / "datos_maestros"

# Esquemas que consumen src/hooks/useCapasVerticales.ts. Cambiarlos obliga a
# tocar `Bencinera` / `TiendaConveniencia` / `Ferreteria` / `TiendaMascotas` en
# src/types.ts en el mismo commit.
ESQUEMA_BENCINERAS = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                      "comuna", "cod_comuna", "region", "lat", "lon", "combustibles",
                      "atencion", "electrolinera", "coord_dudosa", "estado",
                      "cerrada_desde", "fecha_corte"]
ESQUEMA_CONVENIENCIA = ["id", "nombre", "cadena", "formato", "tipologia", "direccion",
                        "comuna", "cod_comuna", "region", "lat", "lon", "id_estacion_cne",
                        "servicios", "coord_dudosa", "estado", "cerrada_desde",
                        "fecha_dato", "fecha_corte"]
ESQUEMA_FERRETERIAS = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                       "comuna", "cod_comuna", "region", "lat", "lon", "rubros",
                       "tipo_direccion", "coord_dudosa", "estado", "cerrada_desde",
                       "fecha_dato", "fecha_corte"]

ESQUEMA_MASCOTAS = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                    "comuna", "cod_comuna", "region", "lat", "lon", "servicios",
                    "coord_dudosa", "estado", "cerrada_desde", "fecha_dato", "fecha_corte"]

# `Supermercado` en src/types.ts. `operador` no viaja, como en conveniencia.
ESQUEMA_SUPERMERCADOS = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                         "comuna", "cod_comuna", "region", "lat", "lon", "servicios",
                         "fuente_punto", "coord_dudosa", "estado", "cerrada_desde",
                         "fecha_dato", "fecha_corte"]

# Vertical 8. Cambiarlo obliga a tocar `Gimnasio` en src/types.ts.
ESQUEMA_GIMNASIOS = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                     "comuna", "cod_comuna", "region", "lat", "lon",
                     "coord_dudosa", "estado", "cerrada_desde", "fecha_dato", "fecha_corte"]

# Vertical 6. Cambiarlo obliga a tocar `SucursalBancaria` en src/types.ts. La
# dirección es la de la ficha de Google que confirmó la sucursal; la del SII
# (`direccion_sii`) queda en el maestro para auditar y no viaja.
ESQUEMA_BANCOS = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                  "comuna", "cod_comuna", "region", "lat", "lon", "coord_dudosa",
                  "estado", "cerrada_desde", "fecha_dato", "fecha_corte"]

# Vertical 9. Cambiarlo obliga a tocar `EstablecimientoSalud` en src/types.ts.
# `cadena` es la dependencia (Municipal, Servicio de Salud, Privado…), no una marca.
ESQUEMA_SALUD = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                 "comuna", "cod_comuna", "region", "lat", "lon", "nivel", "urgencia",
                 "coord_dudosa", "estado", "cerrada_desde", "fecha_dato", "fecha_corte"]
# Vertical 10. Cambiarlo obliga a tocar `TiendaBelleza` en src/types.ts.
ESQUEMA_BELLEZA = ["id", "nombre", "cadena", "tipo", "formato", "direccion",
                   "comuna", "cod_comuna", "region", "lat", "lon", "farmacia",
                   "coord_dudosa", "estado", "cerrada_desde", "fecha_dato", "fecha_corte"]

TIPOS_BENCINERAS = {"mayorista", "regional", "independiente"}
FORMATOS_BENCINERAS = {"combustible", "gas_vehicular", "sin_dato"}
FORMATOS_CONVENIENCIA = {"calle", "bencinera"}
TIPOS_FERRETERIAS = {"cadena", "independiente"}
FORMATOS_FERRETERIAS = {"hogar", "constructor", "ferreteria"}
TIPOS_MASCOTAS = {"cadena"}
FORMATOS_MASCOTAS = {"petshop"}
TIPOS_SUPERMERCADOS = {"cadena"}
FORMATOS_SUPERMERCADOS = {"hipermercado", "supermercado", "descuento", "mayorista"}
FUENTES_PUNTO = {"marca", "google"}
TIPOS_GIMNASIOS = {"cadena"}
FORMATOS_GIMNASIOS = {"gimnasio"}
TIPOS_BANCOS = {"estatal", "privado", "retail"}
FORMATOS_BANCOS = {"sucursal", "workcafe", "serviestado"}
TIPOS_SALUD = {"publico", "privado", "institucional"}
FORMATOS_SALUD = {"hospital", "clinica", "aps", "urgencia", "posta", "centro_medico"}
NIVELES_SALUD = {"", "primario", "secundario", "terciario"}
TIPOS_BELLEZA = {"cadena"}
FORMATOS_BELLEZA = {"multimarca", "profesional", "monomarca"}
TIPOS_DIRECCION = {"", "CASA MATRIZ", "SUCURSAL", "DOMICILIO"}


def _texto(serie):
    """Opcionales: Excel devuelve NaN donde había vacío, y un astype(str) lo
    llevaría como el literal 'nan' hasta el popup."""
    return serie.fillna("").astype(str).str.strip().replace({"nan": "", "None": ""})


def _comunes(maestro):
    return {
        "id":            maestro["id"],
        "nombre":        maestro["nombre_local"],
        "cadena":        maestro["cadena"],
        "formato":       maestro["formato"],
        "direccion":     _texto(maestro["direccion"]),
        "comuna":        maestro["comuna"],
        "cod_comuna":    pd.to_numeric(maestro["cod_comuna"], errors="coerce").astype("Int64"),
        "region":        maestro["region"].map(REGION_CORTA),
        "lat":           maestro["lat"],
        "lon":           maestro["lng"],
        "coord_dudosa":  maestro["coord_dudosa"].fillna(0).astype(bool).astype(int),
        "estado":        maestro["estado"],
        "cerrada_desde": _texto(maestro["cerrada_desde"]),
        "fecha_corte":   maestro["fecha_corte"],
    }


def traducir_bencineras(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":          maestro["tipo"],
        "combustibles":  _texto(maestro["combustibles"]),
        "atencion":      _texto(maestro["atencion"]),
        "electrolinera": maestro["electrolinera"].fillna(0).astype(bool).astype(int),
    })
    return df[ESQUEMA_BENCINERAS]


def traducir_conveniencia(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipologia":       _texto(maestro["tipologia"]),
        "id_estacion_cne": _texto(maestro["id_estacion_cne"]),
        "servicios":       _texto(maestro["servicios"]),
        "fecha_dato":      _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_CONVENIENCIA]


def _fecha_de_fuente(maestro):
    # "pronto 2026-10-18" · "spid archivo 2026-07-31 + decisión 2026-09":
    # la primera fecha completa es la del dato.
    return maestro["fuente"].astype(str).str.extract(r"(\d{4}-\d{2}-\d{2})")[0]


def traducir_ferreterias(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":           maestro["tipo"],
        "rubros":         _texto(maestro["rubros"]),
        # Solo las del SII lo traen; las de buscador quedan vacías.
        "tipo_direccion": _texto(maestro.get("tipo_direccion", pd.Series(index=maestro.index, dtype=object))).str.upper(),
        "fecha_dato":     _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_FERRETERIAS]


def traducir_mascotas(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":       maestro["tipo"],
        "servicios":  _texto(maestro["servicios"]),
        "fecha_dato": _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_MASCOTAS]


def traducir_supermercados(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":         maestro["tipo"],
        "servicios":    _texto(maestro["servicios"]),
        "fuente_punto": _texto(maestro["fuente_punto"]),
        "fecha_dato":   _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_SUPERMERCADOS]


def traducir_gimnasios(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":       maestro["tipo"],
        "fecha_dato": _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_GIMNASIOS]


def traducir_bancos(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":       maestro["tipo"],
        "fecha_dato": _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_BANCOS]


def traducir_salud(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":       maestro["tipo"],
        "nivel":      _texto(maestro["nivel"]),
        "urgencia":   maestro["urgencia"].fillna(0).astype(int),
        "fecha_dato": _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_SALUD]


def traducir_belleza(maestro):
    df = pd.DataFrame({
        **_comunes(maestro),
        "tipo":       maestro["tipo"],
        "farmacia":   maestro["farmacia"].fillna(0).astype(int),
        "fecha_dato": _fecha_de_fuente(maestro),
    })
    return df[ESQUEMA_BELLEZA]


def validar(df, maestro, tipos=None, formatos=None):
    """(problemas, avisos), con el mismo criterio que farmacias: un problema
    para el export, un aviso se publica igual para que se vea."""
    problemas, avisos = [], []
    if df["id"].duplicated().any():
        problemas.append(f"{int(df['id'].duplicated().sum())} ids duplicados")
    # A diferencia de farmacias, no es problema: la CNE publica estaciones reales
    # sin punto (una Shell de Quillota en 2026-09). Se cuentan, no se dibujan.
    sin_coord = int(df["lat"].isna().sum())
    if sin_coord:
        avisos.append(f"{sin_coord} locales sin coordenada: se cuentan pero no se dibujan")
    sin_region = maestro.loc[df["region"].isna(), "region"].dropna().unique()
    if len(sin_region):
        problemas.append(f"regiones sin mapeo en REGION_CORTA: {sorted(sin_region)}")
    if tipos is not None:
        raros = set(df["tipo"].dropna()) - tipos
        if raros or df["tipo"].isna().any():
            problemas.append(f"tipos fuera del catálogo o vacíos: {sorted(raros)}")
    raros = set(df["formato"].dropna()) - formatos
    if raros or df["formato"].isna().any():
        problemas.append(f"formatos fuera del catálogo o vacíos: {sorted(raros)}")
    if df["fecha_corte"].nunique() != 1:
        problemas.append(f"fecha_corte no es única: {sorted(df['fecha_corte'].unique())}")
    if "tipo_direccion" in df:
        raros = set(df["tipo_direccion"]) - TIPOS_DIRECCION
        if raros:
            problemas.append(f"tipo_direccion fuera del catálogo: {sorted(raros)}")
    if "nivel" in df:
        raros = set(df["nivel"]) - NIVELES_SALUD
        if raros:
            problemas.append(f"nivel fuera del catálogo: {sorted(raros)}")
    # Lo que viene de otro maestro ("maicao minsal 2026-11") trae el corte y no el día.
    con_dia = ~maestro["fuente"].astype(str).str.contains(" minsal ") if "fuente" in maestro else True
    if "fecha_dato" in df and (df["fecha_dato"].isna() & con_dia).any():
        problemas.append(f"{int((df['fecha_dato'].isna() & con_dia).sum())} filas sin fecha_dato "
                         "(la `fuente` del maestro no trae fecha)")
    huerfanas = int(df["region"].isna().sum())
    if huerfanas:
        avisos.append(f"{huerfanas} locales sin región: mapean, pero no salen en filtros")
    dudosas = int(df["coord_dudosa"].sum())
    if dudosas:
        avisos.append(f"{dudosas} locales con coord_dudosa: se cuentan pero no se dibujan")
    return problemas, avisos


VERTICALES = {
    "bencineras":   (traducir_bencineras, TIPOS_BENCINERAS, FORMATOS_BENCINERAS),
    "conveniencia": (traducir_conveniencia, None, FORMATOS_CONVENIENCIA),
    "ferreterias":  (traducir_ferreterias, TIPOS_FERRETERIAS, FORMATOS_FERRETERIAS),
    "mascotas":     (traducir_mascotas, TIPOS_MASCOTAS, FORMATOS_MASCOTAS),
    "supermercados": (traducir_supermercados, TIPOS_SUPERMERCADOS, FORMATOS_SUPERMERCADOS),
    "gimnasios":    (traducir_gimnasios, TIPOS_GIMNASIOS, FORMATOS_GIMNASIOS),
    "bancos":       (traducir_bancos, TIPOS_BANCOS, FORMATOS_BANCOS),
    "salud":        (traducir_salud, TIPOS_SALUD, FORMATOS_SALUD),
    "belleza":      (traducir_belleza, TIPOS_BELLEZA, FORMATOS_BELLEZA),
}


def exportar(vertical, maestro_path, salida, solo_verificar=False):
    traducir, tipos, formatos = VERTICALES[vertical]
    maestro = pd.read_excel(maestro_path)
    # cerradas y los estados fuera de conteo (duplicado, reemplazada,
    # trasladada) quedan en el maestro y no se publican
    cerradas = ~maestro["estado"].isin(("activa", "cerrada_temporal"))
    maestro = maestro[~cerradas].reset_index(drop=True)
    df = traducir(maestro)
    problemas, avisos = validar(df, maestro, tipos, formatos)

    print(f"  {vertical}: {Path(maestro_path).name} → {len(df)} locales "
          f"({int(cerradas.sum())} cerradas no se publican), corte {df['fecha_corte'].iloc[0]}")
    print(f"  → por cadena: {df['cadena'].value_counts().head(8).to_dict()}")
    for a in avisos:
        print(f"  ⚠  {a}")
    if problemas:
        print("  ✗ PROBLEMAS (no se escribe nada):")
        for p in problemas:
            print(f"      · {p}")
        return problemas
    if not solo_verificar:
        Path(salida).parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(salida, index=False, encoding="utf-8")
        print(f"  ✓ Escrito → {salida}")
    return problemas


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Maestros de los verticales → base de la app")
    ap.add_argument("--bencineras", help="MAESTRO_BENCINERAS_<corte>.xlsx")
    ap.add_argument("--conveniencia", help="MAESTRO_CONVENIENCIA_<corte>.xlsx")
    ap.add_argument("--ferreterias", help="MAESTRO_FERRETERIAS_<corte>.xlsx")
    ap.add_argument("--mascotas", help="MAESTRO_MASCOTAS_<corte>.xlsx")
    ap.add_argument("--supermercados", help="MAESTRO_SUPERMERCADOS_<corte>.xlsx")
    ap.add_argument("--gimnasios", help="MAESTRO_GIMNASIOS_<corte>.xlsx")
    ap.add_argument("--bancos", help="MAESTRO_BANCOS_<corte>.xlsx")
    ap.add_argument("--salud", help="MAESTRO_SALUD_<corte>.xlsx")
    ap.add_argument("--belleza", help="MAESTRO_BELLEZA_<corte>.xlsx")
    ap.add_argument("--verificar", action="store_true", help="valida sin escribir; exit 1 si hay problemas")
    args = ap.parse_args()
    if not any(getattr(args, v) for v in VERTICALES):
        ap.error("indica al menos uno de " + ", ".join(f"--{v}" for v in VERTICALES))
    problemas = []
    for vertical in VERTICALES:
        ruta = getattr(args, vertical)
        if ruta:
            problemas += exportar(vertical, ruta, MAESTROS / f"{vertical}.csv", args.verificar)
    if not problemas:
        print("  Siguiente: python tools/generar_demo.py  (recorta la muestra publicable)")
    sys.exit(1 if problemas else 0)
