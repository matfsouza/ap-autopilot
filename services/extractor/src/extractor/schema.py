from datetime import date
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from extractor.settings import ProviderName

Confidence = Annotated[float, Field(ge=0.0, le=1.0)]
Centavos = int

MAX_EVIDENCE_CHARS = 200


class DocumentType(StrEnum):
    DANFE = "danfe"
    NFSE = "nfse"
    BOLETO = "boleto"
    INVOICE = "invoice"
    UNKNOWN = "unknown"


class ExtractedField[T](BaseModel):
    model_config = ConfigDict(frozen=True)

    value: T | None = None
    confidence: Confidence = 0.0
    evidence: str | None = None


class Fields(BaseModel):
    supplier_cnpj: ExtractedField[str] = ExtractedField[str]()
    supplier_name: ExtractedField[str] = ExtractedField[str]()
    invoice_number: ExtractedField[str] = ExtractedField[str]()
    series: ExtractedField[str] = ExtractedField[str]()
    issue_date: ExtractedField[date] = ExtractedField[date]()
    due_date: ExtractedField[date] = ExtractedField[date]()
    total_centavos: ExtractedField[Centavos] = ExtractedField[Centavos]()
    linha_digitavel: ExtractedField[str] = ExtractedField[str]()
    beneficiary_cnpj: ExtractedField[str] = ExtractedField[str]()
    pix_key: ExtractedField[str] = ExtractedField[str]()


FIELD_NAMES: tuple[str, ...] = tuple(Fields.model_fields)


class LineItem(BaseModel):
    description: str
    quantity: float = Field(gt=0)
    unit_price_centavos: Centavos = Field(ge=0)
    total_centavos: Centavos = Field(ge=0)


class WarningCode(StrEnum):
    INVALID_CNPJ = "invalid_cnpj"
    INVALID_LINHA_DIGITAVEL = "invalid_linha_digitavel"
    UNPARSEABLE_VALUE = "unparseable_value"
    TOTAL_DIFFERS_FROM_ITEMS = "total_differs_from_items"
    TOTAL_DIFFERS_FROM_BOLETO = "total_differs_from_boleto"
    DUE_DATE_DIFFERS_FROM_BOLETO = "due_date_differs_from_boleto"
    VALUE_NOT_IN_EVIDENCE = "value_not_in_evidence"
    ITEM_ARITHMETIC = "item_arithmetic"
    INCOMPLETE_ITEM = "incomplete_item"
    BENEFICIARY_DIFFERS_FROM_SUPPLIER = "beneficiary_differs_from_supplier"
    FILLED_FROM_BOLETO = "filled_from_boleto"


class ExtractionWarning(BaseModel):
    code: WarningCode
    field: str | None = None
    message: str


class Usage(BaseModel):
    input_tokens: int = Field(default=0, ge=0)
    output_tokens: int = Field(default=0, ge=0)
    cost_usd: float = Field(default=0.0, ge=0)


class ExtractionResponse(BaseModel):
    document_type: DocumentType
    provider: ProviderName
    model: str
    prompt_version: str
    fields: Fields
    items: list[LineItem]
    warnings: list[ExtractionWarning]
    usage: Usage
    latency_ms: int


class RawField(BaseModel):
    """A field as the model returned it, before any normalization."""

    value: str | int | None = None
    confidence: Confidence = 0.0
    evidence: str | None = None


class RawItem(BaseModel):
    description: str = ""
    quantity: float | None = None
    unit_price_centavos: int | None = None
    total_centavos: int | None = None


class RawExtraction(BaseModel):
    document_type: DocumentType = DocumentType.UNKNOWN
    fields: dict[str, RawField] = Field(default_factory=dict)
    items: list[RawItem] = Field(default_factory=list, max_length=500)
