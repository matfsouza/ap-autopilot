import re
from datetime import date, datetime

_BRL = re.compile(r"(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d,])")
_SPACES = re.compile(r"\s+")
_DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y")


def squash(text: str) -> str:
    return _SPACES.sub(" ", text).strip()


def brl_amounts(text: str) -> list[int]:
    """All amounts written the Brazilian way ("1.150,00") in a text, in centavos."""
    return [int(whole.replace(".", "")) * 100 + int(cents) for whole, cents in _BRL.findall(text)]


def parse_centavos(value: str | int) -> int | None:
    if isinstance(value, int):
        return value
    amounts = brl_amounts(value)
    if len(amounts) == 1:
        return amounts[0]
    digits = value.strip()
    return int(digits) if digits.isdigit() else None


def parse_date(value: str | int) -> date | None:
    if isinstance(value, int):
        return None
    text = value.strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()  # noqa: DTZ007
        except ValueError:
            continue
    return None
