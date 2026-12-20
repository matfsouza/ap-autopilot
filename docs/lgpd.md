# Personal data and LGPD

What personal data AP Autopilot touches, why, for how long, and how it is kept out of places it does not belong. This is an engineering document, not legal advice; a real deployment needs the customer's DPO to confirm the legal bases and retention periods.

## Roles

The customer company (the tenant) is the **controller**. AP Autopilot, as a hosted service, would be an **operator** (processor) acting on the tenant's instructions. LLM providers and Slack are sub-processors and must be listed in the customer contract.

## What is processed

Most data in accounts payable belongs to companies (CNPJ, corporate name), which LGPD does not cover. Personal data shows up in these places:

| Data                                     | Where it lives                                       | Whose                                                 | Purpose and legal basis (Art. 7)                                                           |
| ---------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Name, e-mail, role, approval limit       | `users`                                              | Tenant employees                                      | Run the product and enforce approvals; contract (V)                                        |
| Password hash, refresh token hash        | `users`, `refresh_tokens`                            | Tenant employees                                      | Authentication; contract (V)                                                               |
| Actor id and action                      | `audit_events`, `approvals`, `field_corrections`     | Tenant employees                                      | Accountability and fraud investigation; legal obligation (II) and legitimate interest (IX) |
| Supplier contact name and e-mail         | `suppliers`                                          | People at supplier companies                          | Pay the supplier; contract (V)                                                             |
| CPF, name, bank details, Pix key         | `suppliers`, `invoices`, original documents          | Sole traders (MEI) and individuals who issue invoices | Pay them and meet tax rules; contract (V) and legal obligation (II)                        |
| Names and CPFs printed on documents      | Original PDF/XML in object storage, extracted fields | Anyone the document mentions                          | Bookkeeping; legal obligation (II)                                                         |
| Payer and payee names in bank statements | `bank_transactions`                                  | Counterparties of the tenant                          | Reconciliation; legal obligation (II)                                                      |
| Slack user id                            | Mapped to an AP user                                 | Tenant employees                                      | Approvals from Slack; contract (V)                                                         |

No sensitive data (Art. 11) is expected. If a document carries any, it is stored as part of the document and never extracted into fields.

## Minimization

- The extractor asks the model only for the fields in the schema; anything else the model returns is dropped.
- Extracted evidence is truncated to a short text span, not whole pages.
- Bank statement descriptions are stored as delivered; nothing is enriched from outside sources.
- The only outbound lookup is CNPJ status at BrasilAPI/Receita, which carries a company identifier, not a person's.

## Masking

- API and worker logs go through pino redaction for `email`, `name`, `cpf`, passwords, tokens, cookies and the `Authorization` header (`services/api/src/logger.ts`, `services/workflows/src/worker.ts`).
- Request logs keep the path without the query string, so nothing passed as a query parameter is logged.
- The extractor logs sizes, hashes, provider and timings, never field values (`test_extraction_log_has_no_document_values`).
- `maskCpf` in `@ap/domain` masks a CPF as `***.456.789-**`. Any new screen or Slack message that shows a CPF must go through it; today none does.
- Traces carry ids and timings; span attributes must not include document fields.

## LLM providers

- **Free tiers may train on what you send. They are used with synthetic fixtures only, never with real invoices.** The fixtures in `services/extractor/fixtures` and the seed data are generated; the CPFs and CNPJs in them are valid by check digit and belong to no one.
- Real documents go only to a provider under a paid plan whose terms exclude training and limit retention (for example Claude via the API, or a Gemini paid tier), or to a local model through Ollama.
- The default provider is `fake`, so a fresh checkout sends nothing anywhere.
- The provider is chosen per deployment by config (ADR 0005); a tenant that does not accept any external provider can run Ollama.

## Retention

Proposed defaults, to be confirmed per tenant:

| Data                                   | Kept for                                                                        | Reason                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Invoices, original documents, payments | 5 years after the fiscal year                                                   | Tax rules (CTN Art. 173/174) for fiscal documents                |
| Audit events                           | Same as the invoice they describe                                               | The chain must stay verifiable for as long as the invoice exists |
| Bank statements and reconciliations    | 5 years                                                                         | Bookkeeping                                                      |
| Refresh tokens                         | Until expiry or revocation, then deleted                                        | No reason to keep them                                           |
| Users                                  | While active; then anonymized, not deleted, so audit entries keep their meaning | Accountability                                                   |
| Application logs                       | 30 days                                                                         | Debugging only; they hold no personal data by design             |
| Eval cases exported from corrections   | Until the case is removed from the suite                                        | See below                                                        |

Automatic deletion jobs are **not implemented yet**. Until they are, retention is a manual operation and the defaults above are a policy, not a guarantee.

## Data subject requests

- **Access and correction:** answered by the tenant from its own data; there is no self-service export yet. Field corrections go through the normal correction flow and are audited.
- **Deletion:** fiscal documents fall under a legal retention obligation (Art. 16, I), so they are kept. Personal data that is not needed for that obligation (contact e-mail, Slack id) can be removed.
- **Audit log and deletion:** audit events reference actors by id. Removing a user's name and e-mail from `users` keeps the chain intact while the events stop pointing to an identifiable person.

## Eval exports

`npm run export:evals` turns human corrections into eval cases, **including a copy of the original document**. In a real deployment that is personal data leaving the system. Rules:

- Export only from tenants made of synthetic data (the seed, the demo) unless the customer explicitly agrees.
- Never commit exported cases with real documents to `evals/` or to the public agent-eval-ci repository.

## Security of processing (Art. 46)

Covered in [`threat-model.md`](threat-model.md): tenant isolation with row-level security, least-privilege database roles, secret scanning and an append-only, hash-chained audit log. TLS and private object storage with signed URLs are deploy requirements listed there as residual risks until the deployment enforces them.

## Incidents

A security incident involving personal data is reported to the controller without delay so it can notify the ANPD and the people affected within the deadline of ANPD Resolution 15/2024 (three business days). Reporting a vulnerability: see [`SECURITY.md`](../SECURITY.md).
