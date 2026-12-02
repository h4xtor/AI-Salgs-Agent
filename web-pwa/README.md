# AI Salgsagent – browserudgave (privat test)

Separate static web target. Android and its signing setup are unchanged. Serve dist/ via HTTPS.
The app reads a local image only after the user starts analysis. The browser downloads pinned
Tesseract (Danish + English) and SmolVLM-256M Q4 weights/runtimes; it does not transmit the photos.
On a cold start, allow a network connection and enough storage for the model. The app shell has
offline caching; Safari or browser memory/storage limits can still prevent or evict AI resources.
Photos and drafts are kept only in the open page. Model/brand are editable. A model code is
suggested from explicit OCR label evidence only and not from visual inference. A local Danish draft
can be copied; DBA sees only search terms if the user chooses the external search link.
Automatic price estimation, moderation guarantees and automatic publishing are not implemented.

Tests: from repo root run npm ci and install Playwright Chromium, serve web-pwa/dist 
(e.g. python -m http.server 8760 --bind 127.0.0.1 --directory web-pwa/dist), then
node web-pwa/tests/smoke.cjs. With REAL=1 additionally runs actual model assets; 
TEST_ITEM may specify a local toilet photograph for the category assertion.
Test-only reference photo: https://commons.wikimedia.org/wiki/File:Toilet.jpg (public domain).
Chromium with an iPhone viewport is not physical iPhone Safari verification.
