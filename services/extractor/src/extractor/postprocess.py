"""Deterministic checks on top of whatever the model returned.

The model proposes values; this module normalizes them and lowers the
confidence of anything a rule can prove wrong, so the API routes it to a
human instead of trusting it.
"""

from dataclasses import dataclass, field
from datetime import date
from typing import Any

from extractor.boleto import Boleto, InvalidLinhaDigitavelError, parse_linha_digitavel
from extractor.cnpj import is_valid_cnpj, normalize_cnpj
from extractor.parsing import brl_amounts, parse_centavos, parse_date, squash
from extractor.schema import (
    FIELD_NAMES,
    MAX_EVIDENCE_CHARS,
    DocumentType,
    ExtractedField,
    ExtractionWarning,
    Fields,
    LineItem,
    RawExtraction,
    RawField,
    RawItem,
    WarningCode,
)

INVALID_CEILING = 0.3
DOUBTFUL_CEILING = 0.5
FROM_BOLETO_CONFIDENCE = 0.99
ITEM_ROUNDING_CENTAVOS = 1

_DATE_FIELDS = frozenset({"issue_date", "due_date"})
_CNPJ_FIELDS = frozenset({"supplier_cnpj", "beneficiary_cnpj"})


@dataclass(frozen=True, slots=True)
class Normalized:
    document_type: DocumentType
    fields: Fields
    items: list[LineItem]
    warnings: list[ExtractionWarning]


@dataclass(slots=True)
class _Draft:
    values: dict[str, ExtractedField[Any]] = field(default_factory=dict)
    warnings: list[ExtractionWarning] = field(default_factory=list)

    def warn(self, code: WarningCode, name: str | None, message: str) -> None:
        self.warnings.append(ExtractionWarning(code=code, field=name, message=message))

    def cap(self, name: str, ceiling: float) -> None:
        current = self.values[name]
        if current.confidence > ceiling:
            self.values[name] = current.model_copy(update={"confidence": ceiling})

    def get(self, name: str) -> Any:  # noqa: ANN401
        return self.values[name].value


def _evidence(raw: RawField) -> str | None:
    if raw.evidence is None:
        return None
    text = squash(raw.evidence)
    return text[:MAX_EVIDENCE_CHARS] or None


def _invoice_number(raw: str) -> str | None:
    """ "000.001.234" and "1234" are the same invoice; the dedupe key needs one form."""
    compact = "".join(ch for ch in raw if ch not in "./- ").upper()
    return compact.lstrip("0") or ("0" if compact else None)


def _coerce(name: str, raw: RawField, draft: _Draft) -> ExtractedField[Any]:
    value = raw.value
    if value is None or (isinstance(value, str) and not value.strip()):
        return ExtractedField[Any]()

    parsed: Any
    if name in _DATE_FIELDS:
        parsed = parse_date(value)
    elif name == "total_centavos":
        parsed = parse_centavos(value)
        if parsed is not None and parsed < 0:
            parsed = None
    elif name in _CNPJ_FIELDS:
        parsed = normalize_cnpj(str(value))
    elif name == "linha_digitavel":
        parsed = "".join(ch for ch in str(value) if ch.isdigit()) or None
    elif name == "invoice_number":
        parsed = _invoice_number(str(value))
    else:
        parsed = squash(str(value))

    if parsed is None:
        draft.warn(
            WarningCode.UNPARSEABLE_VALUE, name, f"could not read {name} from the model output"
        )
        return ExtractedField[Any]()
    return ExtractedField[Any](value=parsed, confidence=raw.confidence, evidence=_evidence(raw))


def _check_cnpjs(draft: _Draft) -> None:
    for name in sorted(_CNPJ_FIELDS):
        cnpj = draft.get(name)
        if cnpj is not None and not is_valid_cnpj(cnpj):
            draft.cap(name, INVALID_CEILING)
            draft.warn(WarningCode.INVALID_CNPJ, name, "CNPJ check digits do not match")

    supplier, beneficiary = draft.get("supplier_cnpj"), draft.get("beneficiary_cnpj")
    if supplier and beneficiary and supplier != beneficiary:
        draft.warn(
            WarningCode.BENEFICIARY_DIFFERS_FROM_SUPPLIER,
            "beneficiary_cnpj",
            "boleto beneficiary is not the supplier",
        )


def _check_total_evidence(draft: _Draft) -> None:
    total = draft.values["total_centavos"]
    if total.value is None or total.evidence is None:
        return
    seen = brl_amounts(total.evidence)
    if seen and total.value not in seen:
        draft.cap("total_centavos", DOUBTFUL_CEILING)
        draft.warn(
            WarningCode.VALUE_NOT_IN_EVIDENCE,
            "total_centavos",
            "total does not match the amount quoted as evidence",
        )


def _boleto(draft: _Draft) -> Boleto | None:
    linha = draft.get("linha_digitavel")
    if linha is None:
        return None
    try:
        return parse_linha_digitavel(linha)
    except InvalidLinhaDigitavelError as exc:
        draft.cap("linha_digitavel", INVALID_CEILING)
        draft.warn(WarningCode.INVALID_LINHA_DIGITAVEL, "linha_digitavel", str(exc))
        return None


def _check_boleto(draft: _Draft) -> None:
    boleto = _boleto(draft)
    if boleto is None:
        return
    draft.values["linha_digitavel"] = draft.values["linha_digitavel"].model_copy(
        update={"value": boleto.linha_digitavel}
    )

    if boleto.amount_centavos > 0:
        _reconcile(
            draft, "total_centavos", boleto.amount_centavos, WarningCode.TOTAL_DIFFERS_FROM_BOLETO
        )
    if boleto.due_date is not None:
        _reconcile(draft, "due_date", boleto.due_date, WarningCode.DUE_DATE_DIFFERS_FROM_BOLETO)


def _reconcile(draft: _Draft, name: str, truth: int | date, code: WarningCode) -> None:
    current = draft.values[name]
    if current.value is None:
        draft.values[name] = ExtractedField[Any](
            value=truth, confidence=FROM_BOLETO_CONFIDENCE, evidence="linha digitável"
        )
        draft.warn(WarningCode.FILLED_FROM_BOLETO, name, f"{name} read from the linha digitável")
    elif current.value != truth:
        draft.cap(name, DOUBTFUL_CEILING)
        draft.warn(code, name, f"{name} does not match the linha digitável")


def _items(raw_items: list[RawItem], draft: _Draft) -> list[LineItem]:
    items: list[LineItem] = []
    for index, raw in enumerate(raw_items, start=1):
        if (
            raw.quantity is None
            or raw.quantity <= 0
            or raw.unit_price_centavos is None
            or raw.unit_price_centavos < 0
            or raw.total_centavos is None
            or raw.total_centavos < 0
        ):
            draft.warn(WarningCode.INCOMPLETE_ITEM, None, f"item {index} dropped: incomplete")
            continue
        item = LineItem(
            description=squash(raw.description)[:MAX_EVIDENCE_CHARS],
            quantity=raw.quantity,
            unit_price_centavos=raw.unit_price_centavos,
            total_centavos=raw.total_centavos,
        )
        expected = round(item.quantity * item.unit_price_centavos)
        if abs(expected - item.total_centavos) > ITEM_ROUNDING_CENTAVOS:
            draft.warn(
                WarningCode.ITEM_ARITHMETIC, None, f"item {index}: quantity x unit price != total"
            )
        items.append(item)
    return items


def _check_items_sum(items: list[LineItem], draft: _Draft) -> None:
    total = draft.get("total_centavos")
    if not items or total is None:
        return
    if sum(item.total_centavos for item in items) != total:
        draft.cap("total_centavos", DOUBTFUL_CEILING)
        draft.warn(
            WarningCode.TOTAL_DIFFERS_FROM_ITEMS,
            "total_centavos",
            "line items do not add up to the total",
        )


def normalize(raw: RawExtraction) -> Normalized:
    draft = _Draft()
    for name in FIELD_NAMES:
        draft.values[name] = _coerce(name, raw.fields.get(name, RawField()), draft)

    _check_cnpjs(draft)
    _check_total_evidence(draft)
    _check_boleto(draft)
    items = _items(raw.items, draft)
    _check_items_sum(items, draft)

    return Normalized(
        document_type=raw.document_type,
        fields=Fields.model_validate({k: v.model_dump() for k, v in draft.values.items()}),
        items=items,
        warnings=draft.warnings,
    )
