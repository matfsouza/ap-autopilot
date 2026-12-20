# ADR 0006 — XML libraries in the domain package, certificate trust outside it

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The domain package is meant to be pure (no I/O, no clock, no `node:crypto`). NF-e
verification needs XML canonicalization and RSA verification, which nobody should write by
hand. ICP-Brasil chain validation also needs the root certificates and revocation lists,
which change over time and come from the network.

## Decision

1. `packages/domain` depends on `fast-xml-parser` (parsing, entities off) and `xml-crypto`
   with `@xmldom/xmldom` (XMLDSig). xml-crypto uses `node:crypto` internally; our own code
   still does not import it, and the audit chain keeps its injected hash function.
2. Before handing anything to xml-crypto, the verifier checks the shape SEFAZ produces and
   an allow list of algorithms. Unexpected structures are reported as wrapping attempts.
3. `verifyNfeSignature` proves integrity and returns the signer certificate. Deciding whether
   that certificate is trusted (ICP-Brasil chain, validity, CNPJ in the certificate) belongs
   to the service that runs the check, which can pass a trust list back in.

## Consequences

- ✅ Tampered NF-e files are caught by deterministic code that runs in unit tests.
- ✅ Trust stores and revocation stay out of a package that must not do I/O.
- ⚠️ Three runtime dependencies in the domain package. They are widely used and pinned
  through the lockfile, and `npm audit` should run on them in CI.
- ⚠️ A valid result alone does not mean the issuer signed it. The workflow must not skip the
  certificate check in the service.
