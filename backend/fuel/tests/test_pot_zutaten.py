"""Referenz-Topf: 500 g Clever Parboiled + 5 Freiland-Eier M (5 x 50 g) und Goldhirse-Variante."""
import pytest

from fuel.pot_zutaten import compute_pot, parse_zutat



def _cat():
    # Minimalkatalog (Werte pro 100 g) — gleiche Struktur wie fuel-dev catalogs/nutrition/ingredients
    return {
        "reis": {"id": "reis", "name": "Reis", "source": "label", "macros": {"kcal": 351, "protein": 7.4, "carbs": 76, "fat": 1.7, "fiber": 1.4},
                 "micros": {"magnesium_mg": 25, "iron_mg": 0.7}},
        "ei": {"id": "ei", "name": "Ei", "source": "bls", "macros": {"kcal": 137, "protein": 12.6, "carbs": 0.7, "fat": 9.9, "fiber": 0},
               "micros": {"iron_mg": 1.8, "vitamin_b12_ug": 1.9}},
    }


def test_parse_zutat():
    assert parse_zutat("reis=500") == ("reis", 500)
    assert parse_zutat("ei=5x50") == ("ei", 250)
    assert parse_zutat("ei=250g") == ("ei", 250)
    with pytest.raises(ValueError):
        parse_zutat("reis")


def test_sum_macros_and_micros():
    pot = compute_pot([("reis", 500), ("ei", 250)], _cat())
    m = pot["macros"]
    assert m["kcal"] == round(351 * 5 + 137 * 2.5)
    assert (m["protein"], m["carbs"], m["fat"]) == pytest.approx((68.5, 381.75, 33.25), abs=0.06)
    assert pot["micros"]["iron_mg"] == pytest.approx(0.7 * 5 + 1.8 * 2.5)
    assert pot["micros"]["magnesium_mg"] == 125  # nur Reis
    assert pot["micros"]["vitamin_b12_ug"] == pytest.approx(4.75)  # nur Ei; Reis = unbekannt, nicht 0
    assert pot["micros"]["fiber_g"] == pytest.approx(7)
    assert len(pot["components"]) == 2 and pot["components"][0]["per_100g"]["iron_mg"] == 0.7


def test_other_amount_is_per_ingredient_not_linear():
    full = compute_pot([("reis", 500), ("ei", 250)], _cat())
    more_egg = compute_pot([("reis", 500), ("ei", 400)], _cat())
    assert more_egg["micros"]["vitamin_b12_ug"] > full["micros"]["vitamin_b12_ug"]
    assert more_egg["micros"]["magnesium_mg"] == full["micros"]["magnesium_mg"]


def test_unknown_ingredient():
    with pytest.raises(KeyError):
        compute_pot([("nix", 100)], _cat())
