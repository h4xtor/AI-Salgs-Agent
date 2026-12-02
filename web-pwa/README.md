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

### Closed clothing pilot

Search links send only the previewed query when opened; they do not collect listings or ask for seller login. No automatic posting. The three DKK tiers use five or more distinct comparable sold amounts supplied by the tester, not asking prices or estimates without evidence.

The Tradera adapter is server-side only and is **not wired to the hosted page**. Its mocked tests do not establish live API access. Before enabling it, register the application, keep credentials only server-side, verify Tradera leaf categories, require authentication plus per-user and application rate limits, and ask before sending reviewed search terms. Quotes are attributed in SEK, not pooled across marketplaces or retained as a database.

Run the additional unit tests under `web-pwa/tests`; run the two new smoke scripts with `APP_URL=http://127.0.0.1:8760/` while serving dist/. Browser smoke does not verify physical devices or live third-party search responses.
