"""Generates the synthetic DANFE, NFS-e and boleto PDFs under fixtures/.

Every company, CNPJ, address and amount is made up. CNPJs and boleto lines
carry valid check digits unless a scenario breaks them on purpose. Each PDF
gets a golden <name>.expected.json with what a perfect extraction returns
and the warnings the post-validation should raise.

    uv run python scripts/generate_fixtures.py [output_dir]
"""

import io
import json
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any

from reportlab.graphics.barcode.common import I2of5
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

from extractor.boleto import (
    build_linha_digitavel,
    format_linha_digitavel,
    parse_linha_digitavel,
)
from extractor.cnpj import check_digits, format_cnpj

DEFAULT_OUTPUT = Path(__file__).resolve().parent.parent / "fixtures"
WIDTH, HEIGHT = A4
MARGIN = 28.0


def cnpj(base: str) -> str:
    return base + check_digits(base)


def broken_cnpj(base: str) -> str:
    digits = check_digits(base)
    return base + digits[0] + str((int(digits[1]) + 1) % 10)


def brl(centavos: int) -> str:
    whole, cents = divmod(centavos, 100)
    return f"{whole:,}".replace(",", ".") + f",{cents:02d}"


def br_date(value: date) -> str:
    return value.strftime("%d/%m/%Y")


def nfe_access_key(uf: str, issued: date, cnpj_: str, series: str, number: int) -> str:
    body = f"{uf}{issued:%y%m}{cnpj_}55{int(series):03d}{number:09d}1{number * 7919 % 10**8:08d}"
    total = sum(int(ch) * (2 + i % 8) for i, ch in enumerate(reversed(body)))
    dv = 11 - total % 11
    return body + str(0 if dv >= 10 else dv)


@dataclass(frozen=True)
class Company:
    name: str
    cnpj: str
    address: str
    city: str


@dataclass(frozen=True)
class Item:
    code: str
    description: str
    quantity: float
    unit: str
    unit_price: int

    @property
    def total(self) -> int:
        return round(self.quantity * self.unit_price)


@dataclass
class Golden:
    document_type: str
    scenario: str
    fields: dict[str, dict[str, Any]] = field(default_factory=dict)
    items: list[dict[str, Any]] = field(default_factory=list)
    expected_warnings: list[str] = field(default_factory=list)

    def put(self, name: str, value: str | int, evidence: str) -> None:
        self.fields[name] = {"value": value, "confidence": 1.0, "evidence": evidence}

    def add_items(self, items: list[Item]) -> None:
        self.items = [
            {
                "description": i.description,
                "quantity": i.quantity,
                "unit_price_centavos": i.unit_price,
                "total_centavos": i.total,
            }
            for i in items
        ]

    def to_json(self) -> str:
        data = {
            "scenario": self.scenario,
            "expected_warnings": sorted(self.expected_warnings),
            "document_type": self.document_type,
            "fields": self.fields,
            "items": self.items,
        }
        return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


ACME = Company(
    "Metalúrgica Horizonte Fictícia Ltda",
    cnpj("481739260001"),
    "Rua das Lâminas, 120 - Distrito Industrial",
    "Contagem - MG",
)
SERRA = Company(
    "Serra Azul Componentes Fictícios S.A.",
    cnpj("7Q2KX8M40001"),
    "Avenida dos Engenheiros, 455",
    "Joinville - SC",
)
CODIGO = Company(
    "Código Aberto Consultoria Fictícia Ltda",
    cnpj("305918470001"),
    "Rua Fradique Coutinho, 900, sala 12",
    "São Paulo - SP",
)
LOCAFACIL = Company(
    "LocaFácil Equipamentos Fictícios Eireli",
    cnpj("592063180001"),
    "Rodovia BR-116, km 32",
    "Curitiba - PR",
)
COBRA_RAPIDO = Company(
    "Cobrança Rápida Serviços Fictícios Ltda",
    cnpj("846275190001"),
    "Rua do Ouvidor, 77",
    "Rio de Janeiro - RJ",
)
BUYER = Company(
    "Padaria Exemplo Fictícia Ltda",
    cnpj("130572840001"),
    "Rua Exemplo, 10",
    "Belo Horizonte - MG",
)


class Page:
    """Small drawing helpers so each layout reads top to bottom."""

    def __init__(self, canvas: Canvas) -> None:
        self.c = canvas

    def box(self, x: float, top: float, w: float, h: float, label: str, value: str = "") -> None:
        self.c.setLineWidth(0.6)
        self.c.rect(x, top - h, w, h)
        self.c.setFont("Helvetica", 5.5)
        self.c.drawString(x + 2, top - 7, label.upper())
        if value:
            self.c.setFont("Helvetica-Bold", 8.5)
            self.c.drawString(x + 3, top - h + 4, value)

    def text(self, x: float, y: float, value: str, size: float = 8, *, bold: bool = False) -> None:
        self.c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        self.c.drawString(x, y, value)

    def right(self, x: float, y: float, value: str, size: float = 8) -> None:
        self.c.setFont("Helvetica", size)
        self.c.drawRightString(x, y, value)

    def section(self, y: float, title: str) -> None:
        self.text(MARGIN, y, title.upper(), size=6.5, bold=True)


def _new_canvas(buffer: io.BytesIO, title: str) -> Canvas:
    canvas = Canvas(buffer, pagesize=A4, invariant=True, pageCompression=0)
    canvas.setTitle(title)
    canvas.setAuthor("ap-autopilot fixtures")
    canvas.setCreator("generate_fixtures.py")
    return canvas


@dataclass(frozen=True)
class Danfe:
    number: int
    series: str
    issued: date
    supplier: Company
    supplier_cnpj_printed: str
    items: list[Item]
    freight: int = 0
    due: date | None = None


def render_danfe(spec: Danfe) -> bytes:
    buffer = io.BytesIO()
    c = _new_canvas(buffer, "DANFE")
    p = Page(c)
    products = sum(i.total for i in spec.items)
    total = products + spec.freight
    number = f"{spec.number:09d}"
    printed_number = f"{number[:3]}.{number[3:6]}.{number[6:]}"
    key = nfe_access_key(
        "31",
        spec.issued,
        "".join(ch for ch in spec.supplier.cnpj if ch.isdigit())[:14].ljust(14, "0"),
        spec.series,
        spec.number,
    )
    top = HEIGHT - MARGIN
    usable = WIDTH - 2 * MARGIN

    p.box(MARGIN, top, usable * 0.45, 70, "Identificacao do emitente")
    p.text(MARGIN + 6, top - 22, spec.supplier.name, 9, bold=True)
    p.text(MARGIN + 6, top - 34, spec.supplier.address, 7)
    p.text(MARGIN + 6, top - 44, spec.supplier.city, 7)
    mid = MARGIN + usable * 0.45
    p.box(mid, top, usable * 0.2, 70, "")
    p.text(mid + 22, top - 16, "DANFE", 12, bold=True)
    p.text(mid + 6, top - 27, "Documento Auxiliar da", 6)
    p.text(mid + 6, top - 34, "Nota Fiscal Eletrônica", 6)
    p.text(mid + 6, top - 46, "1 - SAÍDA", 7)
    p.text(mid + 6, top - 57, f"Nº {printed_number}", 8, bold=True)
    p.text(mid + 6, top - 66, f"SÉRIE {spec.series}", 7)
    right = mid + usable * 0.2
    p.box(right, top, usable * 0.35, 35, "Chave de acesso")
    p.text(right + 4, top - 26, " ".join(key[i : i + 4] for i in range(0, 44, 4)), 6.5)
    p.box(right, top - 35, usable * 0.35, 35, "Consulta de autenticidade")
    p.text(right + 4, top - 58, "www.nfe.fazenda.gov.br/portal", 6.5)

    y = top - 78
    p.box(MARGIN, y, usable * 0.6, 22, "Natureza da operacao", "VENDA DE MERCADORIA")
    p.box(
        MARGIN + usable * 0.6, y, usable * 0.4, 22, "Protocolo de autorizacao", f"1312{key[-11:]}"
    )
    y -= 22
    p.box(MARGIN, y, usable * 0.34, 22, "Inscricao estadual", "0012345670088")
    p.box(MARGIN + usable * 0.34, y, usable * 0.33, 22, "CNPJ", spec.supplier_cnpj_printed)
    p.box(MARGIN + usable * 0.67, y, usable * 0.33, 22, "Data da emissao", br_date(spec.issued))

    y -= 32
    p.section(y + 3, "Destinatario / remetente")
    p.box(MARGIN, y, usable * 0.6, 22, "Nome / razao social", BUYER.name)
    p.box(MARGIN + usable * 0.6, y, usable * 0.4, 22, "CNPJ / CPF", format_cnpj(BUYER.cnpj))
    y -= 22
    p.box(MARGIN, y, usable * 0.6, 22, "Endereco", BUYER.address)
    p.box(MARGIN + usable * 0.6, y, usable * 0.4, 22, "Municipio", BUYER.city)

    y -= 32
    p.section(y + 3, "Fatura / duplicatas")
    if spec.due:
        p.box(
            MARGIN,
            y,
            usable,
            22,
            "Duplicatas",
            f"Dup. 001   Venc. {br_date(spec.due)}   Valor R$ {brl(total)}",
        )
    else:
        p.box(MARGIN, y, usable, 22, "Duplicatas", "Pagamento a vista")

    y -= 32
    p.section(y + 3, "Calculo do imposto")
    cols = [
        ("Base de calculo do ICMS", brl(products)),
        ("Valor do ICMS", brl(products * 18 // 100)),
        ("Valor total dos produtos", brl(products)),
        ("Valor do frete", brl(spec.freight)),
        ("Valor total da nota", brl(total)),
    ]
    w = usable / len(cols)
    for i, (label, value) in enumerate(cols):
        p.box(MARGIN + i * w, y, w, 22, label, value)

    y -= 32
    p.section(y + 3, "Dados dos produtos / servicos")
    headers = [
        ("Codigo", 0.1),
        ("Descricao do produto", 0.38),
        ("NCM", 0.1),
        ("CFOP", 0.07),
        ("UN", 0.05),
        ("Qtd", 0.1),
        ("V. unit", 0.1),
        ("V. total", 0.1),
    ]
    x = MARGIN
    for label, frac in headers:
        p.box(x, y, usable * frac, 12, label)
        x += usable * frac
    y -= 12
    for item in spec.items:
        y -= 12
        x = MARGIN
        qty = f"{item.quantity:,.4f}".replace(",", "X").replace(".", ",").replace("X", ".")
        row = [
            item.code,
            item.description,
            "73181500",
            "5102",
            item.unit,
            qty,
            brl(item.unit_price),
            brl(item.total),
        ]
        for (_, frac), value in zip(headers, row, strict=True):
            p.text(x + 3, y + 3, value, 7)
            x += usable * frac
        c.line(MARGIN, y, MARGIN + usable, y)

    p.text(MARGIN, MARGIN, "Documento fictício gerado para testes. Sem valor fiscal.", 6)
    c.showPage()
    c.save()
    return buffer.getvalue()


def danfe_golden(spec: Danfe, scenario: str, warnings: list[str]) -> Golden:
    total = sum(i.total for i in spec.items) + spec.freight
    number = f"{spec.number:09d}"
    g = Golden("danfe", scenario, expected_warnings=warnings)
    g.put("supplier_cnpj", spec.supplier_cnpj_printed, spec.supplier_cnpj_printed)
    g.put("supplier_name", spec.supplier.name, spec.supplier.name)
    printed = f"{number[:3]}.{number[3:6]}.{number[6:]}"
    g.put("invoice_number", printed, f"Nº {printed}")
    g.put("series", spec.series, f"SÉRIE {spec.series}")
    g.put("issue_date", spec.issued.isoformat(), br_date(spec.issued))
    if spec.due:
        g.put("due_date", spec.due.isoformat(), f"Venc. {br_date(spec.due)}")
    g.put("total_centavos", total, brl(total))
    g.add_items(spec.items)
    return g


@dataclass(frozen=True)
class Nfse:
    number: int
    issued: date
    provider: Company
    services: list[Item]
    due: date | None
    city: str = "SAO PAULO"
    extra_lines: int = 0


def render_nfse(spec: Nfse) -> bytes:
    buffer = io.BytesIO()
    c = _new_canvas(buffer, "NFS-e")
    p = Page(c)
    total = sum(s.total for s in spec.services)
    usable = WIDTH - 2 * MARGIN
    top = HEIGHT - MARGIN

    p.box(MARGIN, top, usable * 0.7, 50, "")
    p.text(MARGIN + 8, top - 18, f"PREFEITURA DO MUNICIPIO DE {spec.city}", 10, bold=True)
    p.text(MARGIN + 8, top - 30, "SECRETARIA MUNICIPAL DA FAZENDA", 7)
    p.text(MARGIN + 8, top - 42, "NOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e", 8, bold=True)
    p.box(MARGIN + usable * 0.7, top, usable * 0.3, 17, "Numero da nota", f"{spec.number:08d}")
    p.box(
        MARGIN + usable * 0.7,
        top - 17,
        usable * 0.3,
        17,
        "Data e hora de emissao",
        f"{br_date(spec.issued)} 10:15:00",
    )
    p.box(MARGIN + usable * 0.7, top - 34, usable * 0.3, 16, "Codigo de verificacao", "K7QX-29PM")

    y = top - 60
    p.section(y + 3, "Prestador de servicos")
    p.box(MARGIN, y, usable * 0.35, 22, "CPF/CNPJ", format_cnpj(spec.provider.cnpj))
    p.box(MARGIN + usable * 0.35, y, usable * 0.65, 22, "Nome / razao social", spec.provider.name)
    y -= 22
    p.box(MARGIN, y, usable, 22, "Endereco", f"{spec.provider.address} - {spec.provider.city}")

    y -= 32
    p.section(y + 3, "Tomador de servicos")
    p.box(MARGIN, y, usable * 0.35, 22, "CPF/CNPJ", format_cnpj(BUYER.cnpj))
    p.box(MARGIN + usable * 0.35, y, usable * 0.65, 22, "Nome / razao social", BUYER.name)

    y -= 32
    p.section(y + 3, "Discriminacao dos servicos")
    y -= 14
    lines = [
        f"{s.description} - {brl_qty(s.quantity)} {s.unit} x R$ {brl(s.unit_price)}"
        f" = R$ {brl(s.total)}"
        for s in spec.services
    ]
    lines += [
        f"Detalhamento do período, linha {n + 1}: atividades conforme contrato 2026/07."
        for n in range(spec.extra_lines)
    ]
    if spec.due:
        lines.append(f"Vencimento: {br_date(spec.due)}")
    for line in lines:
        if y < MARGIN + 140:
            p.text(MARGIN, MARGIN, "continua na próxima página", 6)
            c.showPage()
            y = HEIGHT - MARGIN - 20
            p.text(MARGIN, y + 8, f"NFS-e {spec.number:08d} - continuação", 7, bold=True)
            y -= 14
        p.text(MARGIN + 4, y, line, 7.5)
        y -= 12

    y -= 10
    c.setLineWidth(1)
    c.rect(MARGIN, y - 22, usable, 22)
    p.text(MARGIN + 8, y - 15, f"VALOR TOTAL DO SERVIÇO = R$ {brl(total)}", 10, bold=True)
    y -= 32
    iss = total * 5 // 100
    for i, (label, value) in enumerate(
        [
            ("Código do serviço", "01.07 - Suporte técnico em informática"),
            ("Aliquota", "5,00%"),
            ("Valor do ISS", f"R$ {brl(iss)}"),
        ]
    ):
        p.box(MARGIN + i * usable / 3, y, usable / 3, 22, label, value)

    p.text(MARGIN, MARGIN, "Documento fictício gerado para testes. Sem valor fiscal.", 6)
    c.showPage()
    c.save()
    return buffer.getvalue()


def brl_qty(quantity: float) -> str:
    return f"{quantity:g}".replace(".", ",")


def nfse_golden(spec: Nfse, scenario: str, warnings: list[str]) -> Golden:
    total = sum(s.total for s in spec.services)
    g = Golden("nfse", scenario, expected_warnings=warnings)
    g.put("supplier_cnpj", format_cnpj(spec.provider.cnpj), format_cnpj(spec.provider.cnpj))
    g.put("supplier_name", spec.provider.name, spec.provider.name)
    g.put("invoice_number", f"{spec.number:08d}", f"{spec.number:08d}")
    g.put("issue_date", spec.issued.isoformat(), f"{br_date(spec.issued)} 10:15:00")
    if spec.due:
        g.put("due_date", spec.due.isoformat(), f"Vencimento: {br_date(spec.due)}")
    g.put("total_centavos", total, f"VALOR TOTAL DO SERVIÇO = R$ {brl(total)}")
    g.add_items(spec.services)
    return g


@dataclass(frozen=True)
class BoletoSpec:
    bank: str
    bank_name: str
    beneficiary: Company
    document_number: str
    issued: date
    due: date | None
    amount: int
    payer: Company = BUYER
    guarantor: Company | None = None
    tamper: bool = False
    nosso_numero: str = "00012345"

    @property
    def linha(self) -> str:
        free = f"109{self.nosso_numero}{self.document_number[-4:].zfill(4)}0123456780"[:25].ljust(
            25, "0"
        )
        linha = build_linha_digitavel(self.bank, free, self.amount, self.due)
        if self.tamper:
            linha = linha[:9] + str((int(linha[9]) + 1) % 10) + linha[10:]
        return linha


def render_boleto(spec: BoletoSpec) -> bytes:
    buffer = io.BytesIO()
    c = _new_canvas(buffer, "Boleto")
    p = Page(c)
    usable = WIDTH - 2 * MARGIN
    linha = spec.linha
    printed = format_linha_digitavel(linha)
    due = br_date(spec.due) if spec.due else "Contra apresentação"
    beneficiary = f"{spec.beneficiary.name} - CNPJ {format_cnpj(spec.beneficiary.cnpj)}"

    top = HEIGHT - MARGIN
    p.text(MARGIN, top - 12, spec.bank_name, 11, bold=True)
    p.text(MARGIN + 150, top - 12, "RECIBO DO PAGADOR", 9, bold=True)
    y = top - 20
    p.box(MARGIN, y, usable * 0.7, 22, "Beneficiario", beneficiary)
    p.box(MARGIN + usable * 0.7, y, usable * 0.3, 22, "Vencimento", due)
    y -= 22
    p.box(
        MARGIN,
        y,
        usable * 0.7,
        22,
        "Pagador",
        f"{spec.payer.name} - CNPJ {format_cnpj(spec.payer.cnpj)}",
    )
    p.box(
        MARGIN + usable * 0.7, y, usable * 0.3, 22, "Valor do documento", f"R$ {brl(spec.amount)}"
    )
    y -= 40
    c.setDash(3, 3)
    c.line(MARGIN, y, MARGIN + usable, y)
    c.setDash()
    p.text(MARGIN + usable - 70, y + 3, "corte aqui", 6)

    y -= 24
    p.text(MARGIN, y, spec.bank_name, 11, bold=True)
    c.setLineWidth(1.2)
    c.line(MARGIN + 142, y - 4, MARGIN + 142, y + 14)
    p.text(MARGIN + 148, y, f"{spec.bank}-{_bank_dv(spec.bank)}", 12, bold=True)
    c.line(MARGIN + 190, y - 4, MARGIN + 190, y + 14)
    p.text(MARGIN + 196, y, printed, 10, bold=True)
    y -= 8
    left = usable * 0.72
    rows: list[tuple[list[tuple[str, str, float]], tuple[str, str]]] = [
        (
            [("Local de pagamento", "Pagável em qualquer banco até o vencimento", 1.0)],
            ("Vencimento", due),
        ),
        ([("Beneficiario", beneficiary, 1.0)], ("Agencia / codigo beneficiario", "1234 / 56789-0")),
        (
            [
                ("Data do documento", br_date(spec.issued), 0.25),
                ("Numero do documento", spec.document_number, 0.25),
                ("Especie doc.", "DM", 0.15),
                ("Aceite", "N", 0.1),
                ("Data processamento", br_date(spec.issued), 0.25),
            ],
            ("Nosso numero", f"109/{spec.nosso_numero}-7"),
        ),
        (
            [
                ("Uso do banco", "", 0.25),
                ("Carteira", "109", 0.15),
                ("Especie", "R$", 0.15),
                ("Quantidade", "", 0.2),
                ("Valor", "", 0.25),
            ],
            ("(=) Valor do documento", f"R$ {brl(spec.amount)}"),
        ),
    ]
    for cells, (label, value) in rows:
        x = MARGIN
        for cell_label, cell_value, frac in cells:
            p.box(x, y, left * frac, 22, cell_label, cell_value)
            x += left * frac
        p.box(MARGIN + left, y, usable - left, 22, label, value)
        y -= 22
    p.box(MARGIN, y, left, 66, "Instrucoes (texto de responsabilidade do beneficiario)")
    p.text(MARGIN + 4, y - 20, "Não receber após 30 dias do vencimento.", 7)
    p.text(MARGIN + 4, y - 30, "Multa de 2,00% após o vencimento. Juros de 0,033% ao dia.", 7)
    for i, label in enumerate(
        ["(-) Desconto / abatimento", "(+) Mora / multa", "(=) Valor cobrado"]
    ):
        p.box(MARGIN + left, y - i * 22, usable - left, 22, label)
    y -= 66
    p.box(MARGIN, y, usable, 34, "Pagador")
    p.text(MARGIN + 4, y - 17, f"{spec.payer.name} - CNPJ {format_cnpj(spec.payer.cnpj)}", 8)
    p.text(MARGIN + 4, y - 27, f"{spec.payer.address} - {spec.payer.city}", 7)
    y -= 34
    if spec.guarantor:
        p.text(
            MARGIN,
            y - 10,
            f"Sacador/Avalista: {spec.guarantor.name} - CNPJ {format_cnpj(spec.guarantor.cnpj)}",
            7.5,
        )
    barcode = parse_linha_digitavel(linha).barcode if not spec.tamper else _barcode_of(linha)
    I2of5(barcode, barWidth=0.95, barHeight=40, ratio=3, checksum=0, bearers=0, quiet=0).drawOn(
        c, MARGIN, y - 60
    )
    p.text(MARGIN, MARGIN, "Documento fictício gerado para testes. Não pague.", 6)
    c.showPage()
    c.save()
    return buffer.getvalue()


def _bank_dv(bank: str) -> str:
    return {"341": "7", "001": "9", "237": "2", "104": "0"}[bank]


def _barcode_of(linha: str) -> str:
    return linha[0:4] + linha[32] + linha[33:47] + linha[4:9] + linha[10:20] + linha[21:31]


def boleto_golden(spec: BoletoSpec, scenario: str, warnings: list[str]) -> Golden:
    supplier = spec.guarantor or spec.beneficiary
    g = Golden("boleto", scenario, expected_warnings=warnings)
    g.put("supplier_cnpj", format_cnpj(supplier.cnpj), f"CNPJ {format_cnpj(supplier.cnpj)}")
    g.put("supplier_name", supplier.name, supplier.name)
    g.put("invoice_number", spec.document_number, spec.document_number)
    g.put("issue_date", spec.issued.isoformat(), br_date(spec.issued))
    if spec.due:
        g.put("due_date", spec.due.isoformat(), br_date(spec.due))
    g.put("total_centavos", spec.amount, f"R$ {brl(spec.amount)}")
    g.put("linha_digitavel", spec.linha, format_linha_digitavel(spec.linha))
    g.put(
        "beneficiary_cnpj",
        format_cnpj(spec.beneficiary.cnpj),
        f"CNPJ {format_cnpj(spec.beneficiary.cnpj)}",
    )
    return g


@dataclass(frozen=True)
class Fatura:
    number: str
    issued: date
    due: date
    supplier: Company
    items: list[Item]
    pix_key: str


def render_fatura(spec: Fatura) -> bytes:
    buffer = io.BytesIO()
    c = _new_canvas(buffer, "Fatura")
    p = Page(c)
    usable = WIDTH - 2 * MARGIN
    total = sum(i.total for i in spec.items)
    top = HEIGHT - MARGIN
    p.text(MARGIN, top - 16, spec.supplier.name, 13, bold=True)
    p.text(
        MARGIN,
        top - 28,
        f"CNPJ {format_cnpj(spec.supplier.cnpj)}  |  {spec.supplier.address}, {spec.supplier.city}",
        7.5,
    )
    p.text(MARGIN, top - 60, f"FATURA DE LOCAÇÃO Nº {spec.number}", 12, bold=True)
    y = top - 72
    p.box(MARGIN, y, usable * 0.5, 22, "Cliente", BUYER.name)
    p.box(MARGIN + usable * 0.5, y, usable * 0.25, 22, "Emissao", br_date(spec.issued))
    p.box(MARGIN + usable * 0.75, y, usable * 0.25, 22, "Vencimento", br_date(spec.due))
    y -= 40
    p.text(MARGIN, y, "Descricao", 8, bold=True)
    p.right(MARGIN + usable * 0.65, y, "Qtd", 8)
    p.right(MARGIN + usable * 0.82, y, "Valor unit.", 8)
    p.right(MARGIN + usable, y, "Total", 8)
    for item in spec.items:
        y -= 14
        p.text(MARGIN, y, item.description, 8)
        p.right(MARGIN + usable * 0.65, y, brl_qty(item.quantity), 8)
        p.right(MARGIN + usable * 0.82, y, brl(item.unit_price), 8)
        p.right(MARGIN + usable, y, brl(item.total), 8)
    y -= 24
    p.text(MARGIN + usable * 0.55, y, f"TOTAL A PAGAR R$ {brl(total)}", 11, bold=True)
    y -= 40
    p.text(MARGIN, y, "Pagamento via Pix", 9, bold=True)
    p.text(MARGIN, y - 13, f"Chave Pix (aleatória): {spec.pix_key}", 8)
    p.text(MARGIN, MARGIN, "Documento fictício gerado para testes. Não pague.", 6)
    c.showPage()
    c.save()
    return buffer.getvalue()


def fatura_golden(spec: Fatura, scenario: str, warnings: list[str]) -> Golden:
    total = sum(i.total for i in spec.items)
    g = Golden("invoice", scenario, expected_warnings=warnings)
    g.put(
        "supplier_cnpj", format_cnpj(spec.supplier.cnpj), f"CNPJ {format_cnpj(spec.supplier.cnpj)}"
    )
    g.put("supplier_name", spec.supplier.name, spec.supplier.name)
    g.put("invoice_number", spec.number, f"FATURA DE LOCAÇÃO Nº {spec.number}")
    g.put("issue_date", spec.issued.isoformat(), br_date(spec.issued))
    g.put("due_date", spec.due.isoformat(), br_date(spec.due))
    g.put("total_centavos", total, f"TOTAL A PAGAR R$ {brl(total)}")
    g.put("pix_key", spec.pix_key, f"Chave Pix (aleatória): {spec.pix_key}")
    g.add_items(spec.items)
    return g


SCREWS = Item("PF-0814", "Parafuso sextavado M8 x 40 zincado", 100, "UN", 1_150)
NUTS = Item("PO-0800", "Porca sextavada M8 zincada", 250, "UN", 38)
WASHERS = Item("AR-0816", "Arruela lisa M8", 250, "UN", 12)
BRACKET = Item("SU-2210", "Suporte em L chapa 3 mm", 40, "UN", 1_890)
STEEL = Item("CH-1020", "Chapa aço 1020 2 mm (kg)", 12.5, "KG", 1_396)

Fixture = tuple[str, Callable[[], bytes], Golden]


def fixtures() -> list[Fixture]:
    out: list[Fixture] = []

    def danfe(name: str, spec: Danfe, scenario: str, warnings: list[str] | None = None) -> None:
        out.append(
            (
                f"danfe/{name}",
                lambda: render_danfe(spec),
                danfe_golden(spec, scenario, warnings or []),
            )
        )

    def nfse(name: str, spec: Nfse, scenario: str, warnings: list[str] | None = None) -> None:
        out.append(
            (f"nfse/{name}", lambda: render_nfse(spec), nfse_golden(spec, scenario, warnings or []))
        )

    def boleto(
        name: str, spec: BoletoSpec, scenario: str, warnings: list[str] | None = None
    ) -> None:
        out.append(
            (
                f"boleto/{name}",
                lambda: render_boleto(spec),
                boleto_golden(spec, scenario, warnings or []),
            )
        )

    acme_cnpj = format_cnpj(ACME.cnpj)
    danfe(
        "simple",
        Danfe(1234, "1", date(2026, 12, 1), ACME, acme_cnpj, [SCREWS], due=date(2027, 1, 10)),
        "one product, one duplicata",
    )
    danfe(
        "multiple-items",
        Danfe(
            1235,
            "1",
            date(2026, 12, 2),
            ACME,
            acme_cnpj,
            [SCREWS, NUTS, WASHERS, BRACKET, STEEL],
            due=date(2027, 1, 15),
        ),
        "five products, one with a fractional quantity in kg",
    )
    danfe(
        "freight-not-in-items",
        Danfe(
            1236,
            "1",
            date(2026, 12, 3),
            ACME,
            acme_cnpj,
            [BRACKET],
            freight=15_000,
            due=date(2027, 1, 5),
        ),
        "total includes freight, so the items add up to less than the total",
        ["total_differs_from_items"],
    )
    bad = broken_cnpj("481739260001")
    danfe(
        "invalid-cnpj",
        Danfe(
            1237,
            "1",
            date(2026, 12, 4),
            ACME,
            f"{bad[:2]}.{bad[2:5]}.{bad[5:8]}/{bad[8:12]}-{bad[12:]}",
            [NUTS],
            due=date(2027, 1, 20),
        ),
        "supplier CNPJ printed with a wrong check digit",
        ["invalid_cnpj"],
    )
    danfe(
        "alphanumeric-cnpj",
        Danfe(
            88,
            "2",
            date(2026, 12, 5),
            SERRA,
            format_cnpj(SERRA.cnpj),
            [WASHERS, NUTS],
            due=date(2027, 1, 4),
        ),
        "supplier uses the new alphanumeric CNPJ",
    )
    danfe(
        "no-due-date",
        Danfe(1238, "1", date(2026, 12, 6), ACME, acme_cnpj, [SCREWS, NUTS]),
        "paid upfront, there is no duplicata and no due date",
    )

    consulting = Item("", "Consultoria em arquitetura de software", 40, "h", 21_250)
    support = Item("", "Suporte técnico mensal", 1, "mes", 350_000)
    training = Item("", "Treinamento da equipe", 8, "h", 18_000)
    nfse(
        "simple",
        Nfse(4567, date(2026, 12, 1), CODIGO, [consulting], due=date(2027, 1, 10)),
        "one service line with hours and hourly rate",
    )
    nfse(
        "no-due-date",
        Nfse(4568, date(2026, 12, 7), CODIGO, [support], due=None),
        "service invoice without a due date anywhere",
    )
    nfse(
        "two-pages",
        Nfse(
            4569,
            date(2026, 12, 8),
            CODIGO,
            [consulting, support, training],
            due=date(2027, 1, 12),
            extra_lines=48,
        ),
        "long description that pushes the total to page two",
    )

    boleto(
        "simple",
        BoletoSpec(
            "341",
            "Banco Itaú Fictício",
            ACME,
            "1234",
            date(2026, 12, 1),
            date(2027, 1, 10),
            115_000,
        ),
        "beneficiary is the supplier, no sacador/avalista",
    )
    boleto(
        "beneficiary-differs",
        BoletoSpec(
            "237",
            "Banco Bradesco Fictício",
            COBRA_RAPIDO,
            "1239",
            date(2026, 12, 9),
            date(2027, 1, 18),
            115_000,
            guarantor=ACME,
        ),
        "money goes to a third party, not to the supplier named as sacador/avalista",
        ["beneficiary_differs_from_supplier"],
    )
    boleto(
        "no-due-date",
        BoletoSpec(
            "001",
            "Banco do Brasil Fictício",
            LOCAFACIL,
            "2026118",
            date(2026, 12, 10),
            None,
            289_900,
        ),
        "due date factor is zero (contra apresentacao)",
    )
    boleto(
        "invalid-linha",
        BoletoSpec(
            "104",
            "Caixa Fictícia",
            ACME,
            "1240",
            date(2026, 12, 11),
            date(2027, 1, 22),
            47_500,
            tamper=True,
        ),
        "first field check digit of the linha digitavel is wrong",
        ["invalid_linha_digitavel"],
    )

    rental = [
        Item("", "Locação de betoneira 400 L (diárias)", 15, "dia", 8_500),
        Item("", "Locação de andaime tubular (peças x mês)", 20, "pc", 3_200),
        Item("", "Frete de entrega e retirada", 1, "un", 18_000),
    ]
    fatura = Fatura(
        "2026/118",
        date(2026, 12, 10),
        date(2026, 12, 30),
        LOCAFACIL,
        rental,
        "7d1f0c2e-5a4b-4c3d-9e8f-0a1b2c3d4e5f",
    )
    out.append(
        (
            "invoice/rental-with-pix",
            lambda: render_fatura(fatura),
            fatura_golden(fatura, "generic invoice paid by Pix", []),
        )
    )
    return out


def write_all(output: Path) -> list[Path]:
    written: list[Path] = []
    for name, render, golden in fixtures():
        pdf = output / f"{name}.pdf"
        pdf.parent.mkdir(parents=True, exist_ok=True)
        pdf.write_bytes(render())
        pdf.with_name(pdf.stem + ".expected.json").write_text(
            golden.to_json(), encoding="utf-8", newline="\n"
        )
        written.append(pdf)
    return written


def main() -> None:
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_OUTPUT
    for path in write_all(output):
        sys.stdout.write(f"{path.relative_to(output)}\n")


if __name__ == "__main__":
    main()
