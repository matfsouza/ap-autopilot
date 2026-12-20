# @ap/domain

Business rules for AP Autopilot as plain functions. Nothing in here touches the network, the
file system or the clock: callers pass `now`, and the audit chain gets its hash function
injected. That keeps the rules fast to test and the same in the API, the workflows and the
tests.

Money is always `Centavos`, an integer (ADR 0004). Dates without a time are `LocalDate`
(`YYYY-MM-DD`), and "today" is computed in Brasília time.

## Modules

| Module                   | What it does                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `money`, `decimal`       | `Centavos`, BRL parsing and formatting, dot-decimal amounts and four-decimal quantities |
| `cnpj`, `cpf`            | Check digits (including the alphanumeric CNPJ), `maskCpf` for logs                      |
| `calendar`               | `LocalDate`, day arithmetic, `toLocalDate(now)`                                         |
| `invoice`                | Status state machine: `canTransition`, `assertTransition`                               |
| `chave-acesso`, `dedupe` | NF-e access key (mod 11) and the dedupe key used as workflow id                         |
| `safe-xml`, `nfe`        | XML reader that refuses DOCTYPE/entities, `parseNfeXml`                                 |
| `nfe-signature`          | `verifyNfeSignature`: XMLDSig digest and signature, pinned to the SEFAZ layout          |
| `boleto`                 | `parseLinhaDigitavel` for bank boletos (47 digits) and utility slips (48 digits)        |
| `pix`                    | `classifyPixKey`, `pixKeyBelongsTo`                                                     |
| `matching`               | `threeWayMatch` between invoice, purchase order and goods receipt                       |
| `approval`               | Alçadas per role, dual approval, segregation of duties                                  |
| `checks`, `decision`     | `runInvoiceChecks` and `decide`                                                         |
| `audit`                  | Hash-chained audit events and `verifyAuditChain`                                        |
| `ofx`, `reconcile`       | OFX 1.x/2.x statements and payment reconciliation                                       |

## Rules worth knowing

- **Boleto due dates.** The due-date factor counts days from 1997-10-07. It hit 9999 on
  2025-02-21 and restarted at 1000 on 2025-02-22, so a factor maps to two dates. Pass
  `referenceDate` (the day the boleto arrived) and the closer one is used.
- **NF-e signature.** One `Signature` next to `infNFe`, one `Reference` to its `Id`, C14N,
  enveloped transform, RSA-SHA1 or RSA-SHA256. Anything else is refused before xml-crypto
  sees it. The result proves the document was not changed; checking that the certificate is
  ICP-Brasil and belongs to the issuer is up to the caller (ADR 0006).
- **Chave de acesso.** Must agree with the issuer CNPJ, series, number, UF and protocol in
  the same file.
- **Segregation of duties.** Whoever registered an invoice, or changed the supplier bank
  account, cannot approve it.
- **Decision.** Any `block` check blocks. Extraction problems (`low_confidence_field`,
  `cnpj_invalid`) go back to review. Other review findings go to approval. A clean invoice
  is auto-approved up to the policy limit.
- **Audit chain.** `hash = sha256(prevHash + canonicalJson(event))`, with `seq` and
  `prevHash` inside the event. Keep the latest head outside the database and pass it as
  `expectedHead`, otherwise deleting the newest events goes unnoticed.
- **Reconciliation.** Exact amount within a date window. CNPJ or payee name in the memo
  breaks ties; anything still unclear comes back as ambiguous.

## Tests

```bash
npx vitest run packages/domain --coverage
```

Coverage below 95% fails the run. Fixtures are synthetic: NF-e XMLs are built and signed
during the tests with the throwaway keys in `test/fixtures/certs`, boletos come from
`test/support/boleto-builder.ts`, and the OFX samples use made-up companies.
