# Manzanas del Censo 2024 como puntos: centroide, comuna, personas y hogares.
#
# Fuente: knowledge/microdatos_manzana/Microdatos_Manzana.shp (INE, 151.545
# manzanas, en Web Mercator). Solo trae manzanas urbanas y aldeas: suman
# ~15,3 M de los 18,5 M de habitantes del censo. Lo rural disperso no está, y
# quien use estos puntos lo tiene que decir (`cobertura` en la capa de zonas).
#
# Los conteos que el INE enmascara por privacidad vienen como texto
# ("Indeterminado"): quedan en None, nunca en 0, para que una suma pueda
# distinguir "no hay gente" de "no se publica".
#
# La primera lectura del shapefile tarda ~1 min; el resultado se guarda en
# knowledge/microdatos_manzana/centroides.parquet y las siguientes lo leen
# de ahí (se rehace si el shapefile es más nuevo).

import math
from pathlib import Path

import pandas as pd
import shapefile  # pyshp
from shapely.geometry import shape

BASE = Path(__file__).resolve().parent.parent
SHP = BASE / "knowledge" / "microdatos_manzana" / "Microdatos_Manzana.shp"
CACHE = SHP.with_name("centroides.parquet")

RADIO_TIERRA = 6378137.0


def mercator_a_lonlat(x: float, y: float) -> tuple[float, float]:
    """EPSG:3857 → (lon, lat) en grados. Fórmula cerrada, sin pyproj."""
    lon = math.degrees(x / RADIO_TIERRA)
    lat = math.degrees(2 * math.atan(math.exp(y / RADIO_TIERRA)) - math.pi / 2)
    return lon, lat


def conteo(valor) -> int | None:
    """Número del DBF, o None si el INE lo enmascaró."""
    try:
        return int(valor)
    except (TypeError, ValueError):
        return None


def _leer_shapefile() -> pd.DataFrame:
    sf = shapefile.Reader(str(SHP), encoding="latin-1")
    campos = [f[0] for f in sf.fields[1:]]
    filas = []
    for sr in sf.iterShapeRecords():
        r = dict(zip(campos, sr.record))
        # representative_point cae siempre dentro de la manzana (el centroide
        # de una manzana en L puede caer en la de al lado)
        p = shape(sr.shape.__geo_interface__).representative_point()
        lon, lat = mercator_a_lonlat(p.x, p.y)
        filas.append({
            "manzent": str(r["MANZENT"]),
            "cut": int(r["CUT"]),
            "lat": lat,
            "lon": lon,
            "personas": conteo(r["TOTAL_PERS"]),
            "hogares": conteo(r["CANTIDAD_H"]),
            "personas_65": conteo(r["PERSONAS_M"]),
        })
    return pd.DataFrame(filas)


def leer_manzanas() -> pd.DataFrame:
    """Manzanas con centroide en WGS84. Columnas: manzent, cut, lat, lon,
    personas, hogares, personas_65 (estas tres pueden venir vacías)."""
    if CACHE.exists() and CACHE.stat().st_mtime >= SHP.stat().st_mtime:
        return pd.read_parquet(CACHE)
    df = _leer_shapefile()
    for col in ("personas", "hogares", "personas_65"):
        df[col] = df[col].astype("Int64")
    df.to_parquet(CACHE, index=False)
    return df


if __name__ == "__main__":
    m = leer_manzanas()
    print(f"{len(m):,} manzanas · {int(m.personas.sum()):,} personas · "
          f"{int(m.hogares.sum()):,} hogares")
    print("Sin hogares publicados:", int(m.hogares.isna().sum()))
