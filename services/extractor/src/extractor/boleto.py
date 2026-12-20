"""Linha digitável of bank boletos (47 digits, FEBRABAN layout).

Fields 1 to 3 each end with a mod 10 digit, field 4 is the barcode's mod 11
digit and field 5 carries the due date factor and the amount in centavos.
"""

import re
from dataclasses import dataclass
from datetime import date, timedelta

# FEBRABAN restarted the factor at 1000 on 2025-02-22 after it hit 9999.
_FACTOR_BASE = date(2025, 2, 22)
_NON_DIGIT = re.compile(r"\D")


class InvalidLinhaDigitavelError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Boleto:
    linha_digitavel: str
    barcode: str
    bank_code: str
    amount_centavos: int
    due_date: date | None


def mod10(digits: str) -> int:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        product = int(ch) * (2 if i % 2 == 0 else 1)
        total += product // 10 + product % 10
    return (10 - total % 10) % 10


def mod11(digits: str) -> int:
    total = sum(int(ch) * (2 + i % 8) for i, ch in enumerate(reversed(digits)))
    dv = 11 - total % 11
    return 1 if dv in (0, 10, 11) else dv


def due_date_from_factor(factor: int) -> date | None:
    if factor == 0:
        return None
    return _FACTOR_BASE + timedelta(days=factor - 1000)


def factor_from_due_date(due: date | None) -> int:
    if due is None:
        return 0
    factor = (due - _FACTOR_BASE).days + 1000
    if not 1000 <= factor <= 9999:
        raise ValueError("due date outside the current factor cycle")
    return factor


def parse_linha_digitavel(raw: str) -> Boleto:
    linha = _NON_DIGIT.sub("", raw)
    if len(linha) != 47:
        raise InvalidLinhaDigitavelError("expected 47 digits")
    for start, end in ((0, 9), (10, 20), (21, 31)):
        if mod10(linha[start:end]) != int(linha[end]):
            raise InvalidLinhaDigitavelError("field check digit mismatch")

    free_field = linha[4:9] + linha[10:20] + linha[21:31]
    barcode = linha[0:4] + linha[32] + linha[33:47] + free_field
    if mod11(barcode[:4] + barcode[5:]) != int(barcode[4]):
        raise InvalidLinhaDigitavelError("general check digit mismatch")

    return Boleto(
        linha_digitavel=linha,
        barcode=barcode,
        bank_code=linha[0:3],
        amount_centavos=int(linha[37:47]),
        due_date=due_date_from_factor(int(linha[33:37])),
    )


def build_linha_digitavel(
    bank_code: str, free_field: str, amount_centavos: int, due: date | None
) -> str:
    """Inverse of parse_linha_digitavel. Used to generate test documents."""
    if len(bank_code) != 3 or len(free_field) != 25 or not (bank_code + free_field).isdigit():
        raise ValueError("bank code needs 3 digits and free field 25 digits")
    if not 0 <= amount_centavos < 10**10:
        raise ValueError("amount does not fit in 10 digits")

    tail = f"{factor_from_due_date(due):04d}{amount_centavos:010d}"
    prefix = bank_code + "9"
    general_dv = mod11(prefix + tail + free_field)
    f1 = prefix + free_field[:5]
    f2 = free_field[5:15]
    f3 = free_field[15:25]
    return f"{f1}{mod10(f1)}{f2}{mod10(f2)}{f3}{mod10(f3)}{general_dv}{tail}"


def format_linha_digitavel(linha: str) -> str:
    return (
        f"{linha[0:5]}.{linha[5:10]} {linha[10:15]}.{linha[15:21]} "
        f"{linha[21:26]}.{linha[26:32]} {linha[32]} {linha[33:47]}"
    )
