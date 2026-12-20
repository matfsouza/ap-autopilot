# Security policy

AP Autopilot moves money on the strength of documents sent by outsiders, so security reports are welcome and taken seriously, even though this is a portfolio project with no production deployment holding real customer data.

## Reporting a vulnerability

Please **do not open a public issue** for a vulnerability.

Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository. It opens a private advisory visible only to you and the maintainer.

Include what you can of:

- the affected component (`apps/web`, `services/api`, `services/workflows`, `services/extractor`, `packages/*`, CI)
- steps or a minimal payload to reproduce (a crafted XML, PDF or OFX file is ideal)
- what an attacker gains: pays the wrong account, bypasses an approval, reads another tenant's data, edits the audit log, leaks a secret
- the commit you tested against

## What to expect

- Acknowledgement within 5 business days.
- An assessment and a fix plan within 15 business days for confirmed issues.
- Credit in the advisory and the fix commit, unless you prefer to stay anonymous.

Only the latest commit on `main` is supported. There are no released versions to backport to.

## Scope

In scope: anything that breaks the invariants in [`docs/architecture.md`](docs/architecture.md#5-core-invariants) or the controls in [`docs/threat-model.md`](docs/threat-model.md). Examples: paying an invoice twice, approving above a limit or your own invoice, crossing tenants, getting an untrusted document to change a decision, forging a Slack approval, tampering with the audit chain undetected, XXE or other parser abuse.

Out of scope:

- The public demo on GitHub Pages. It runs entirely in the browser on synthetic data.
- Findings that need an already compromised maintainer machine or GitHub account.
- Missing hardening headers on endpoints that serve no user content, volumetric DoS, and reports from automated scanners without a working proof.
- Residual risks already listed in the threat model (for example ICP-Brasil chain validation), unless you show a concrete exploit beyond what is documented.

## Handling data in reports

Never send real invoices, CPFs, bank details or credentials. The repository's fixtures are synthetic; build your proof on them. See [`docs/lgpd.md`](docs/lgpd.md).

## Automated checks

Every pull request runs CodeQL, gitleaks, `npm audit`, `pip-audit` and Trivy (`.github/workflows/security.yml`). Dependabot keeps npm, uv, Docker and Actions dependencies current, and secret scanning with push protection is on for the repository.
