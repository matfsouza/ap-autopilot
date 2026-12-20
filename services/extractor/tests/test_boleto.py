from datetime import date

import pytest

from extractor.boleto import (
    InvalidLinhaDigitavelError,
    build_linha_digitavel,
    due_date_from_factor,
    factor_from_due_date,
    format_linha_digitavel,
    mod10,
    mod11,
    parse_linha_digitavel,
)

FREE_FIELD = "1234567890123456789012345"


def test_mod10_follows_the_febraban_weights():
    assert mod10("001900000") == 9
    assert mod10("0") == 0


def test_mod11_maps_0_10_and_11_to_1():
    assert mod11("0" * 43) == 1


def test_factor_1000_is_the_restart_date():
    assert due_date_from_factor(1000) == date(2025, 2, 22)
    assert due_date_from_factor(1001) == date(2025, 2, 23)
    assert due_date_from_factor(0) is None


def test_factor_round_trips():
    assert factor_from_due_date(date(2027, 1, 10)) == 1000 + 687
    assert factor_from_due_date(None) == 0


def test_factor_outside_the_cycle_is_rejected():
    with pytest.raises(ValueError, match="cycle"):
        factor_from_due_date(date(2020, 1, 1))


def test_built_linha_parses_back_to_the_same_values():
    linha = build_linha_digitavel("341", FREE_FIELD, 115_000, date(2027, 1, 10))

    boleto = parse_linha_digitavel(format_linha_digitavel(linha))

    assert len(linha) == 47
    assert boleto.linha_digitavel == linha
    assert boleto.bank_code == "341"
    assert boleto.amount_centavos == 115_000
    assert boleto.due_date == date(2027, 1, 10)
    assert len(boleto.barcode) == 44
    assert boleto.barcode[19:] == FREE_FIELD


def test_boleto_without_due_date_has_factor_zero():
    linha = build_linha_digitavel("001", FREE_FIELD, 5_000, None)

    assert parse_linha_digitavel(linha).due_date is None


@pytest.mark.parametrize("position", [9, 20, 31, 32, 40])
def test_any_changed_digit_is_caught(position):
    linha = build_linha_digitavel("237", FREE_FIELD, 99_999, date(2026, 12, 30))
    tampered = linha[:position] + str((int(linha[position]) + 1) % 10) + linha[position + 1 :]

    with pytest.raises(InvalidLinhaDigitavelError):
        parse_linha_digitavel(tampered)


@pytest.mark.parametrize("raw", ["", "123", "1" * 48, "abc"])
def test_wrong_length_is_rejected(raw):
    with pytest.raises(InvalidLinhaDigitavelError, match="47 digits"):
        parse_linha_digitavel(raw)


@pytest.mark.parametrize(
    ("bank", "free", "amount"),
    [("34", FREE_FIELD, 1), ("341", "123", 1), ("34a", FREE_FIELD, 1), ("341", FREE_FIELD, -1)],
)
def test_build_validates_its_input(bank, free, amount):
    with pytest.raises(ValueError, match="digits"):
        build_linha_digitavel(bank, free, amount, None)
