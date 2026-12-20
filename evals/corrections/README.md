# Correction evals

When someone fixes a field the extractor got wrong, the correction is kept with the value it replaced. `npm run export:evals` turns those corrections into [agent-eval-ci](https://github.com/matfsouza/agent-eval-ci) suites, one folder per tenant:

```
evals/corrections/
  extractor-target.mjs        sends a document to the extractor
  <tenant>/evals.yaml         one scenario per corrected invoice
  <tenant>/documents/         the original files
```

Each scenario expects the extractor to now return what the person typed. Run them against a local extractor before changing a prompt or switching models:

```bash
npm run export:evals
EXTRACTOR_URL=http://localhost:8001 npx agent-eval-ci run evals/corrections/<tenant>/evals.yaml
```

Only documents the LLM read are exported; NF-e XML fields come straight from the file. The documents are real supplier files, so the tenant folders are git-ignored by default. Commit one on purpose once you have checked what is in it.
