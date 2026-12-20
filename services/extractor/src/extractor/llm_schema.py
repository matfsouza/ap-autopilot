"""JSON schema the models must answer with. Mirrors schema.RawExtraction."""

from typing import Any

from extractor.schema import FIELD_NAMES, DocumentType

JsonSchema = dict[str, Any]

_INTEGER_FIELDS = frozenset({"total_centavos"})


def _field(value_type: str) -> JsonSchema:
    return {
        "type": "object",
        "properties": {
            "value": {"type": [value_type, "null"]},
            "confidence": {"type": "number", "minimum": 0, "maximum": 1},
            "evidence": {"type": ["string", "null"]},
        },
        "required": ["value", "confidence", "evidence"],
        "additionalProperties": False,
    }


_ITEM: JsonSchema = {
    "type": "object",
    "properties": {
        "description": {"type": "string"},
        "quantity": {"type": "number"},
        "unit_price_centavos": {"type": "integer"},
        "total_centavos": {"type": "integer"},
    },
    "required": ["description", "quantity", "unit_price_centavos", "total_centavos"],
    "additionalProperties": False,
}

EXTRACTION_SCHEMA: JsonSchema = {
    "type": "object",
    "properties": {
        "document_type": {"type": "string", "enum": [t.value for t in DocumentType]},
        "fields": {
            "type": "object",
            "properties": {
                name: _field("integer" if name in _INTEGER_FIELDS else "string")
                for name in FIELD_NAMES
            },
            "required": list(FIELD_NAMES),
            "additionalProperties": False,
        },
        "items": {"type": "array", "items": _ITEM},
    },
    "required": ["document_type", "fields", "items"],
    "additionalProperties": False,
}
