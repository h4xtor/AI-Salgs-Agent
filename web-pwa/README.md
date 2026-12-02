# AI Salgsagent – browserudgave (privat test)

Separate static web target. Android and its signing setup are unchanged. Serve dist/ via HTTPS.
First run downloads pinned SmolVLM2-500M Q4 and a small CLIP classifier. Product photos are processed
in the browser, not sent to either model host. Local OCR uses PP-OCRv6 small; difficult size tables
use an independently checked, straightened crop and Tesseract Best. No size is inferred from country
ratios or an unrelated label. Brand evidence is not an authenticity claim. A model code requires
explicit label evidence. No automatic pricing, automatic publication, or physical-Safari claims.

Browser OCR assets are pinned by SHA-256. From the repository root run
`bash web-pwa/fetch-models.sh` before serving or bundling dist/. The fetched assets are not Git source.
Respect upstream redistribution license/notices before compiling a public package.

`node --test web-pwa/tests/check-evidence.mjs` runs deterministic evidence tests.
Serve dist/ locally and run the existing `web-pwa/tests/smoke.cjs` for the draft, DBA link and app shell.
Private acceptance material is intentionally out of Git. The tests must pass with real images and
target physical devices before release. Expected behavior: recognize garments and chair without
invented model codes, detect a genuine clothes-size token, and abstain on a conflicting table.
