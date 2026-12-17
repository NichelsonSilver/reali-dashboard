"""exportar_movimientos_app: la apertura de un traslado no se publica."""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from exportar_movimientos_app import sin_traslados  # noqa: E402


def test_solo_se_quita_la_apertura_del_traslado():
    maestro = pd.DataFrame({"id": ["viejo", "nuevo"], "estado": ["trasladada", "activa"],
                            "duplicado_de": ["nuevo", None], "cerrada_desde": ["2026-08", None]})
    mov = pd.DataFrame({"id": ["nuevo", "nuevo", "nuevo", "otro"],
                        "movimiento": ["apertura", "cierre", "apertura", "apertura"],
                        "mes_deteccion": ["2026-08", "2027-05", "2027-09", "2026-08"]})
    assert sin_traslados(mov, maestro).index.tolist() == [1, 2, 3]
