"""Peso censal del NSE por UV y proyección de las manzanas del censo."""
import pytest

from censo_manzanas import mercator_a_lonlat
from generar_nse_uv import peso_hogares


def test_peso_censal_manda_y_rsh_cubre_lo_rural():
    assert peso_hogares(500, 120) == 500
    assert peso_hogares(0, 120) == 120


def test_mercator_a_lonlat():
    lon, lat = mercator_a_lonlat(-7_847_000, -3_955_000)  # Santiago centro
    assert lon == pytest.approx(-70.49, abs=0.01)
    assert lat == pytest.approx(-33.44, abs=0.05)
