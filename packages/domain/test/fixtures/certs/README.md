# Test-only certificates

Self-signed keys generated with `openssl req -x509 -newkey rsa:2048 -nodes` for the NF-e
signature tests. They sign synthetic invoices for fictitious companies and are not trusted
by anything. Never use them outside the test suite.

- `test-only-signer.*` signs the valid fixtures.
- `test-only-attacker.*` re-signs tampered invoices to prove the verifier only trusts the
  certificates it is told to trust.
