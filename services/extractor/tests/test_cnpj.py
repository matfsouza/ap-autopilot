import pytest

from extractor.cnpj import check_digits, format_cnpj, is_valid_cnpj, normalize_cnpj


@pytest.mark.parametrize(
    "cnpj",
    [
        "11.222.333/0001-81",
        "11222333000181",
        "12.ABC.345/01DE-35",
        "12abc34501de35",
    ],
)
def test_accepts_valid_numeric_and_alphanumeric_cnpjs(cnpj):
    assert is_valid_cnpj(cnpj)


@pytest.mark.parametrize(
    "cnpj",
    [
        "11.222.333/0001-82",
        "12.ABC.345/01DE-36",
        "00000000000000",
        "11111111111111",
        "1122233300018",
        "112223330001811",
        "11222333000A81",
        "12ABC34501DEAB",
        "",
        "ÁÉÍ.ÓÚÇ.345/01DE-35",
    ],
)
def test_rejects_invalid_cnpjs(cnpj):
    assert not is_valid_cnpj(cnpj)


def test_normalize_strips_punctuation_and_uppercases():
    assert normalize_cnpj(" 12.abc.345/01de-35 ") == "12ABC34501DE35"


def test_check_digits_match_the_receita_example():
    assert check_digits("12ABC34501DE") == "35"


def test_format_adds_the_mask():
    assert format_cnpj("12abc34501de35") == "12.ABC.345/01DE-35"


def test_format_refuses_an_invalid_cnpj():
    with pytest.raises(ValueError, match="invalid CNPJ"):
        format_cnpj("11222333000182")
