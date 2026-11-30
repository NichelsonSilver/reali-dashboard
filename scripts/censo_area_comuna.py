# Hogares y personas urbanos y rurales por comuna, del microdato de personas
# del Censo 2024 (variable `area`: 1 urbano, 2 rural; hogar = parentesco 1,
# el mismo criterio de agregar_censo.py).
#
# Para qué: el archivo de manzanas no cubre a todos los urbanos (Ñuñoa tiene
# 14% de su población fuera de manzanas y no tiene un solo rural), así que la
# población que falta en las manzanas no sirve para medir lo rural. Esto sí.
#
# Salida: datos_maestros/censo_area_comuna.csv (dato público, agregado)
# Uso:    python scripts/censo_area_comuna.py   (~20 s)

from pathlib import Path

import pandas as pd

BASE = Path(__file__).resolve().parent.parent
PERSONAS = BASE / "knowledge" / "personas_censo2024" / "personas_censo2024.csv"
SALIDA = BASE / "datos_maestros" / "censo_area_comuna.csv"


def main() -> None:
    d = pd.read_csv(PERSONAS, sep=";", usecols=["comuna", "area", "parentesco"], dtype="int32")
    hog = d[d["parentesco"] == 1].groupby(["comuna", "area"]).size().unstack(fill_value=0)
    per = d.groupby(["comuna", "area"]).size().unstack(fill_value=0)
    out = pd.DataFrame({
        "hogares_urbanos": hog.get(1, 0), "hogares_rurales": hog.get(2, 0),
        "personas_urbanas": per.get(1, 0), "personas_rurales": per.get(2, 0),
    }).fillna(0).astype(int)
    out.index.name = "cod_comuna"
    out.to_csv(SALIDA)
    print(f"Exportado: {SALIDA} ({len(out)} comunas, "
          f"{out['hogares_rurales'].sum() / (out['hogares_urbanos'].sum() + out['hogares_rurales'].sum()):.1%} "
          f"de hogares rurales)")


if __name__ == "__main__":
    main()
