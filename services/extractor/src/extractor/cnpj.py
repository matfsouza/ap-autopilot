"""CNPJ helpers, numeric and the alphanumeric format the Receita adopts in 2026.

Each character maps to ord(c) - 48, so digits keep their value and "A" is 17.
The two check digits are mod 11 over that, same as the classic CNPJ.
"""

import re

_STRIP = re.compile(r"[.\-/\s]")
_SHAPE = re.compile(r"^[0-9A-Z]{12}[0-9]{2}$")
_FIRST = (5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2)
_SECOND = (6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2)


def normalize_cnpj(raw: str) -> str:
    return _STRIP.sub("", raw).upper()


def _check_digit(chars: str, weights: tuple[int, ...]) -> int:
    total = sum((ord(c) - 48) * w for c, w in zip(chars, weights, strict=True))
    remainder = total % 11
    return 0 if remainder < 2 else 11 - remainder


def check_digits(base: str) -> str:
    """Returns the two check digits for a 12-character base."""
    first = _check_digit(base, _FIRST)
    second = _check_digit(base + str(first), _SECOND)
    return f"{first}{second}"


def is_valid_cnpj(raw: str) -> bool:
    cnpj = normalize_cnpj(raw)
    if not _SHAPE.fullmatch(cnpj) or len(set(cnpj)) == 1:
        return False
    return cnpj[12:] == check_digits(cnpj[:12])


def format_cnpj(raw: str) -> str:
    cnpj = normalize_cnpj(raw)
    if not is_valid_cnpj(cnpj):
        raise ValueError("invalid CNPJ")
    return f"{cnpj[:2]}.{cnpj[2:5]}.{cnpj[5:8]}/{cnpj[8:12]}-{cnpj[12:]}"
