from datetime import date

import pytest

from extractor.parsing import brl_amounts, parse_centavos, parse_date, squash


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("VALOR TOTAL R$ 1.150,00", [115_000]),
        ("R$ 0,99 e R$ 12,30", [99, 1_230]),
        ("1.234.567,89", [123_456_789]),
        ("1150,00", [115_000]),
        ("sem valor", []),
        ("11.222.333/0001-81", []),
        ("3,14159", []),
    ],
)
def test_brl_amounts(text, expected):
    assert brl_amounts(text) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [(115_000, 115_000), ("115000", 115_000), ("R$ 1.150,00", 115_000), ("mil reais", None)],
)
def test_parse_centavos(value, expected):
    assert parse_centavos(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2026-12-01", date(2026, 12, 1)),
        ("01/12/2026", date(2026, 12, 1)),
        (" 01.12.2026 ", date(2026, 12, 1)),
        ("31/02/2026", None),
        ("ontem", None),
        (20261201, None),
    ],
)
def test_parse_date(value, expected):
    assert parse_date(value) == expected


def test_squash_collapses_whitespace():
    assert squash("  ACME\n  Ltda \t") == "ACME Ltda"
