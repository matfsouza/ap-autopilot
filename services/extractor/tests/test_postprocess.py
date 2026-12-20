from datetime import date
from typing import Any

import pytest

from extractor.boleto import build_linha_digitavel
from extractor.postprocess import normalize
from extractor.schema import DocumentType, RawExtraction, WarningCode

SUPPLIER = "11222333000181"
OTHER_COMPANY = "12ABC34501DE35"
FREE_FIELD = "1234567890123456789012345"


def raw(fields: dict[str, Any], items: list[dict[str, Any]] | None = None) -> RawExtraction:
    return RawExtraction.model_validate(
        {
            "document_type": "danfe",
            "fields": {k: {"confidence": 0.95, **v} for k, v in fields.items()},
            "items": items or [],
        }
    )


def codes(result) -> set[WarningCode]:
    return {w.code for w in result.warnings}


def test_clean_extraction_passes_through_untouched():
    result = normalize(
        raw(
            {
                "supplier_cnpj": {
                    "value": "11.222.333/0001-81",
                    "evidence": "CNPJ: 11.222.333/0001-81",
                },
                "supplier_name": {"value": "  ACME   Ltda "},
                "issue_date": {"value": "2026-12-01"},
                "total_centavos": {"value": 115_000, "evidence": "VALOR TOTAL R$ 1.150,00"},
            },
            [
                {
                    "description": "Parafuso",
                    "quantity": 100,
                    "unit_price_centavos": 1_150,
                    "total_centavos": 115_000,
                }
            ],
        )
    )

    assert result.document_type is DocumentType.DANFE
    assert result.warnings == []
    assert result.fields.supplier_cnpj.value == SUPPLIER
    assert result.fields.supplier_cnpj.confidence == 0.95
    assert result.fields.supplier_name.value == "ACME Ltda"
    assert result.fields.issue_date.value == date(2026, 12, 1)
    assert result.fields.total_centavos.value == 115_000
    assert result.items[0].total_centavos == 115_000


def test_missing_fields_have_zero_confidence_and_no_evidence():
    result = normalize(raw({"supplier_name": {"value": "  ", "evidence": "x"}}))

    for name in ("supplier_name", "due_date", "pix_key"):
        assert getattr(result.fields, name).model_dump() == {
            "value": None,
            "confidence": 0.0,
            "evidence": None,
        }


def test_invalid_cnpj_is_kept_but_its_confidence_drops():
    result = normalize(raw({"supplier_cnpj": {"value": "11.222.333/0001-82"}}))

    assert result.fields.supplier_cnpj.value == "11222333000182"
    assert result.fields.supplier_cnpj.confidence <= 0.3
    assert codes(result) == {WarningCode.INVALID_CNPJ}


def test_alphanumeric_cnpj_is_accepted():
    result = normalize(raw({"supplier_cnpj": {"value": "12.abc.345/01de-35"}}))

    assert result.fields.supplier_cnpj.value == OTHER_COMPANY
    assert result.warnings == []


def test_brazilian_date_format_is_converted():
    result = normalize(raw({"due_date": {"value": "10/01/2027"}}))

    assert result.fields.due_date.value == date(2027, 1, 10)


@pytest.mark.parametrize(
    ("name", "value"),
    [("issue_date", "amanhã"), ("total_centavos", "mil reais"), ("total_centavos", -5)],
)
def test_unreadable_values_become_missing(name, value):
    result = normalize(raw({name: {"value": value}}))

    assert getattr(result.fields, name).value is None
    assert codes(result) == {WarningCode.UNPARSEABLE_VALUE}


def test_total_written_as_brl_text_is_converted():
    result = normalize(raw({"total_centavos": {"value": "R$ 1.150,00"}}))

    assert result.fields.total_centavos.value == 115_000


def test_total_that_disagrees_with_its_evidence_is_doubted():
    result = normalize(raw({"total_centavos": {"value": 11_500, "evidence": "TOTAL R$ 1.150,00"}}))

    assert result.fields.total_centavos.confidence == 0.5
    assert codes(result) == {WarningCode.VALUE_NOT_IN_EVIDENCE}


def test_items_that_do_not_add_up_lower_the_total_confidence():
    items = [
        {"description": "A", "quantity": 2, "unit_price_centavos": 1_000, "total_centavos": 2_000},
        {"description": "B", "quantity": 1, "unit_price_centavos": 500, "total_centavos": 500},
    ]
    result = normalize(raw({"total_centavos": {"value": 3_000}}, items))

    assert result.fields.total_centavos.confidence == 0.5
    assert codes(result) == {WarningCode.TOTAL_DIFFERS_FROM_ITEMS}


def test_item_with_wrong_arithmetic_is_flagged():
    items = [
        {"description": "A", "quantity": 3, "unit_price_centavos": 333, "total_centavos": 1_200}
    ]
    result = normalize(raw({"total_centavos": {"value": 1_200}}, items))

    assert codes(result) == {WarningCode.ITEM_ARITHMETIC}


def test_fractional_quantity_within_rounding_is_fine():
    items = [
        {"description": "Cabo", "quantity": 2.5, "unit_price_centavos": 333, "total_centavos": 833}
    ]
    result = normalize(raw({"total_centavos": {"value": 833}}, items))

    assert result.warnings == []


def test_incomplete_items_are_dropped():
    items = [
        {"description": "sem total", "quantity": 1, "unit_price_centavos": 100},
        {
            "description": "quantidade zero",
            "quantity": 0,
            "unit_price_centavos": 1,
            "total_centavos": 0,
        },
    ]
    result = normalize(raw({}, items))

    assert result.items == []
    assert [w.code for w in result.warnings] == [WarningCode.INCOMPLETE_ITEM] * 2


def test_boleto_fills_missing_total_and_due_date():
    linha = build_linha_digitavel("341", FREE_FIELD, 115_000, date(2027, 1, 10))
    result = normalize(raw({"linha_digitavel": {"value": linha}}))

    assert result.fields.total_centavos.value == 115_000
    assert result.fields.total_centavos.confidence == 0.99
    assert result.fields.due_date.value == date(2027, 1, 10)
    assert codes(result) == {WarningCode.FILLED_FROM_BOLETO}


def test_boleto_amount_and_due_date_override_nothing_but_lower_confidence():
    linha = build_linha_digitavel("341", FREE_FIELD, 115_000, date(2027, 1, 10))
    result = normalize(
        raw(
            {
                "linha_digitavel": {"value": linha},
                "total_centavos": {"value": 150_000},
                "due_date": {"value": "2027-01-20"},
            }
        )
    )

    assert result.fields.total_centavos.value == 150_000
    assert result.fields.total_centavos.confidence == 0.5
    assert result.fields.due_date.confidence == 0.5
    assert codes(result) == {
        WarningCode.TOTAL_DIFFERS_FROM_BOLETO,
        WarningCode.DUE_DATE_DIFFERS_FROM_BOLETO,
    }


def test_boleto_with_zero_amount_and_no_due_date_fills_nothing():
    linha = build_linha_digitavel("341", FREE_FIELD, 0, None)
    result = normalize(raw({"linha_digitavel": {"value": linha}}))

    assert result.fields.total_centavos.value is None
    assert result.warnings == []


def test_formatted_linha_is_stored_as_digits():
    linha = build_linha_digitavel("001", FREE_FIELD, 100, None)
    spaced = f"{linha[:5]}.{linha[5:10]} {linha[10:]}"

    assert (
        normalize(raw({"linha_digitavel": {"value": spaced}})).fields.linha_digitavel.value == linha
    )


def test_tampered_linha_is_flagged():
    linha = build_linha_digitavel("341", FREE_FIELD, 115_000, None)
    result = normalize(raw({"linha_digitavel": {"value": linha[:-1] + "1"}}))

    assert result.fields.linha_digitavel.confidence <= 0.3
    assert codes(result) == {WarningCode.INVALID_LINHA_DIGITAVEL}


def test_linha_without_digits_is_unreadable():
    result = normalize(raw({"linha_digitavel": {"value": "não informado"}}))

    assert codes(result) == {WarningCode.UNPARSEABLE_VALUE}


def test_beneficiary_different_from_supplier_is_flagged():
    result = normalize(
        raw({"supplier_cnpj": {"value": SUPPLIER}, "beneficiary_cnpj": {"value": OTHER_COMPANY}})
    )

    assert codes(result) == {WarningCode.BENEFICIARY_DIFFERS_FROM_SUPPLIER}


def test_long_evidence_is_truncated():
    result = normalize(raw({"supplier_name": {"value": "ACME", "evidence": "x" * 5_000}}))

    assert len(result.fields.supplier_name.evidence or "") == 200


def test_unknown_field_names_from_the_model_are_ignored():
    result = normalize(raw({"api_key": {"value": "nope"}}))

    assert "api_key" not in result.fields.model_dump()


@pytest.mark.parametrize(
    ("printed", "expected"),
    [
        ("000.001.234", "1234"),
        ("1234", "1234"),
        ("2026/118", "2026118"),
        ("NF-0042", "NF0042"),
        ("000", "0"),
    ],
)
def test_invoice_numbers_are_compacted(printed, expected):
    result = normalize(raw({"invoice_number": {"value": printed}}))

    assert result.fields.invoice_number.value == expected


def test_invoice_number_made_only_of_separators_is_unreadable():
    result = normalize(raw({"invoice_number": {"value": "./-"}}))

    assert codes(result) == {WarningCode.UNPARSEABLE_VALUE}
