# What the browser demo reads for real

The demo on GitHub Pages runs with no backend: a mock service worker answers the API inside
the tab. Most of its data is seeded, but a file a visitor uploads goes through the real rules.

## NF-e XML

An uploaded `.xml` is parsed in the browser by the same `parseNfeXml` the API uses
(`packages/domain/src/nfe.ts`), loaded on the first upload only. It accepts an `nfeProc`
wrapper or a bare `NFe`, NF-e (model 55) and NFC-e (model 65), with or without namespace
prefixes. The demo reads issuer, recipient, number, series, issue date, items, total
(`ICMSTot/vNF`), duplicatas (`cobr/dup`) and payment method (`pag/detPag/tPag`).

The parser runs with `verifyIdentifiers: false` in the demo, so a wrong CNPJ or chave check
digit becomes a failed check instead of a rejected file. Then:

| Check                | In the demo                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Chave de acesso      | Real: mod 11 check digit, and the chave must match issuer CNPJ, model, series and number.                               |
| CNPJ do emitente     | Real (`runInvoiceChecks`).                                                                                              |
| Duplicidade          | Real: same chave, or same issuer, number and series, against everything in the tab.                                     |
| Fornecedor conhecido | Real: fails when no invoice from that CNPJ was ever paid or scheduled, including CNPJs outside the registry.            |
| Pedido de compra     | Suppliers in categories that buy through orders have none open for an upload, so it fails for review, as the rule says. |
| Vencimento           | Real, from the earliest `dup/dVenc`.                                                                                    |
| Assinatura da NF-e   | Neutral. The server checks it against the issuer certificate; the browser does not.                                     |
| Boleto, Pix, conta   | Not shown: an NF-e XML carries none of them.                                                                            |

The decision comes from the domain `decide` with the demo limit of R$ 5.000,00, and the
approval limits of the demo users (manager R$ 50.000,00, director above) apply as usual.
Payment is scheduled on the due date and sent by the method the XML asks for (Pix, or TED for
deposits and transfers). Time runs fast in the demo, so it is paid without waiting.

Errors explain themselves: malformed XML (with the line), a document that is not an NF-e,
another model, a missing field, a DOCTYPE, a file over 2 MB.

The upload area offers two synthetic samples: one from a registry supplier that goes straight
through, one from an unknown supplier above the manager's limit. Both use fictional companies,
valid CNPJs and a valid chave, `tpAmb` 2 (homologação) and a note that they have no fiscal
value. The number comes from the date, so the same download sent twice is a duplicate.

## DANFE PDF

A PDF is opened with pdf.js, loaded only on a PDF upload. If its text layer has a 44-digit
chave de acesso with a good check digit, the chave gives the issuer CNPJ, model, series and
number; the total, issue date and due date come from their labels, and a boleto linha digitável,
if present, is parsed and checked. With no valid chave, or no total, the demo falls back to a
simulated reading and says so in the timeline.

## What stays simulated

Photos and scanned PDFs need the AI model, a paid service that runs apart in the full system.
The demo does not call it: those uploads get made-up fields, and the invoice page says so.
