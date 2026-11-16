# Cloud (API) vision-language models for second-hand product identification and label OCR — state as of 16 Nov 2026

Research date: 2026-11-16. All prices USD. "Official" = vendor documentation fetched on the research date. Anything marked **[OLD]** is more than ~3 months old (before mid-Aug 2026) and covers previous-generation models; treat as directional only.

Reader warning on evidence quality: no independent benchmark found tests the *current* (Sep-Nov 2026) model generation on the exact job (reading model numbers off nameplates in phone photos, recognising brand from appearance). The OCR/document leaderboards that are independent mostly still list the previous generation. Final model choice should be confirmed with a small in-house test set (see Inferences under question 2 and 3).

---

## 1. What are the current flagship and budget vision-capable models (Nov 2026)? Exact names/API IDs and release dates

### Takeaway
Every major provider shipped a new generation between September and November 2026: Anthropic (Fable 5.2 / Opus 5.5 / Sonnet 5.5 / Haiku 5.5), OpenAI (GPT-6 Astra / GPT-6.1 Sol / GPT-6.1 Terra / GPT-6 Luna), Google (Gemini 4 Argon / Gemini 3.8 Flash / 3.5 Flash-Lite), xAI (Grok 4.7), Alibaba (Qwen3.8 Max / Qwen3.7 Plus) and Mistral (Large 4, OCR 4.1). All Anthropic and OpenAI current models accept image input; exact launch dates are only partly documented on official pages.

### Cited Findings

**Anthropic (Claude)**
- Current line-up and API IDs: Claude Fable 5.2 `claude-fable-5-2`, Claude Opus 5.5 `claude-opus-5-5`, Claude Sonnet 5.5 `claude-sonnet-5-5`, Claude Haiku 5.5 `claude-haiku-5-5`. Anthropic's overview says all current models take text and image input and support vision and tool use. All four have a 1M-token context window and 128K max output. — [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview.md)
- Anthropic's own positioning: start with Opus 5.5 for most workloads; Fable 5.2 for demanding reasoning / long-horizon agentic work; Sonnet 5.5 as the speed/intelligence balance; Haiku 5.5 for high-volume, latency-sensitive classification, extraction and routing. — [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview.md)
- Launch dates are not printed on the overview. Earliest-retirement dates are: Fable 5.2 "not sooner than Nov 9, 2027", Opus 5.5 Sep 22, 2027, Sonnet 5.5 Sep 28, 2027, Haiku 5.5 Oct 7, 2027 (which suggests launches roughly one year earlier: ~Nov 9, ~Sep 22, ~Sep 28, ~Oct 7, 2026 — an inference, not a stated date). — [Anthropic model deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations)
- Older still-active models include Claude Haiku 4.5 (`claude-haiku-4-5-20251001`, $1/$5 per MTok, 200K context). Claude Sonnet 4.5 was deprecated Sep 30, 2026 and retires Nov 30, 2026. — [Anthropic model deprecations](https://platform.claude.com/docs/en/about-claude/model-deprecations); [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview.md)
- Image handling: models from Claude 4.7 onwards process images at up to 2,576 px on the long edge (max 4,784 visual tokens per image); older models cap at 1,568 px. Supported formats JPEG/PNG/GIF/WebP; 10 MB per image on the Claude API. — [Anthropic vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)

**OpenAI (GPT)**
- Flagship family and IDs on the official models page: GPT-6 Astra `gpt-6-astra` (most capable), GPT-6.1 Sol `gpt-6.1-sol` (near-Astra at lower cost), GPT-6.1 Terra `gpt-6.1-terra` (described as a fast, efficient model for visual reasoning, precise computer use and natural writing), GPT-6 Luna `gpt-6-luna` (most efficient, for focused high-volume tasks). Context 1.05M, max output 128K; the page says all latest models support image input. No release dates or dated snapshot IDs are given there. — [OpenAI models page](https://developers.openai.com/api/docs/models)
- A third-party comparison dates the GPT-6 Astra release to September 3, 2026. — [Respan comparison article, 11 Nov 2026](https://www.respan.ai/articles/gemini-4-argon-vs-gpt-6-astra-vs-claude-opus-5-5)

**Google (Gemini)**
- Official model codes: Gemini 4 Argon `gemini-4-argon` (stable, flagship reasoning model, 1M context), Gemini 3.8 Flash `gemini-3.8-flash` (stable, "most intelligent Flash"), Gemini 3.6 Flash `gemini-3.6-flash`, Gemini 3.5 Flash-Lite `gemini-3.5-flash-lite` (stable, fastest/cheapest 3.5 model), Gemini 3.1 Flash-Lite `gemini-3.1-flash-lite`; `gemini-3.1-pro-preview` is still listed. Page last updated 2026-10-28. — [Gemini models page](https://ai.google.dev/gemini-api/docs/models)
- Gemini 4 Argon was announced Sep 30, 2026 and became generally available Oct 13, 2026. — [Respan comparison article](https://www.respan.ai/articles/gemini-4-argon-vs-gpt-6-astra-vs-claude-opus-5-5); [usagepricing.com launch record](https://www.usagepricing.com/blueprint/activity/google-gemini-2026-10-15-gemini-4-argon-launch)
- A "Gemini 4 Carbon" is reported as announced Oct 28, 2026 and opened to paying developers Nov 10, 2026, and it appears on Artificial Analysis's MMMU-Pro page — but it is absent from Google's models and pricing pages as fetched. — [Respan comparison article](https://www.respan.ai/articles/gemini-4-argon-vs-gpt-6-astra-vs-claude-opus-5-5); [Artificial Analysis MMMU-Pro](https://artificialanalysis.ai/evaluations/mmmu-pro); not listed on [Gemini models page](https://ai.google.dev/gemini-api/docs/models)

**xAI (Grok)**
- Flagship: `grok-4.7` (labelled "New"; 500K context; knowledge cutoff May 2026; docs page last updated Sep 21, 2026). Older IDs still priced: `grok-4.6`, `grok-4.5`, `grok-4.3`, `grok-4.20-0309-reasoning` / `-non-reasoning`, plus `grok-build-0.1`. The docs describe image-input rules (jpg/png, 20 MiB) but do not state per model which ones accept images. "Grok 4.7 Fast" is not on the public API. — [xAI models docs](https://docs.x.ai/docs/models); [xAI pricing docs](https://docs.x.ai/docs/pricing)

**Mistral**
- Current general models: Mistral Large 4 (v26.10, open-weight multimodal), Ministral 3 14B/8B/3B (v25.12, text + vision). Dedicated OCR: OCR 4.1 (paragraph-level bounding boxes, block labels, block-level confidence scores); OCR 3 (v25.12) still available; `mistral-ocr-4-0` retired 30 Sep 2026 in favour of OCR 4.1. The overview page does not list API IDs for current models. — [Mistral models overview](https://docs.mistral.ai/getting-started/models/models_overview/)

**Alibaba (Qwen via Model Studio, international/Singapore)**
- Current IDs on the price list: `qwen3.8-max` (snapshot `qwen3.8-max-0902`), `qwen3.7-max` (= `qwen3.7-max-2026-05-20`), `qwen3.7-plus` (= `qwen3.7-plus-2026-05-26`), `qwen3.6-plus`, `qwen3.5-plus`. The visible part of the page did not confirm image-input support per model. — [Alibaba Model Studio pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing.md)
- Dedicated vision IDs from the previous generation exist with their own doc pages (`qwen3-vl-plus`, `qwen3-vl-flash`, `qwen-vl-max`). — [Alibaba qwen3-vl-plus doc (search result)](https://help.aliyun.com/en/model-studio/qwen3-vl-plus); [Alibaba qwen3-vl-flash doc (search result)](https://www.alibabacloud.com/help/en/model-studio/qwen3-vl-flash)

### Inferences
- Shortlist for the app: flagship tier = `gemini-4-argon`, `claude-opus-5-5` (or `claude-fable-5-2`), `gpt-6-astra`; mid tier = `claude-sonnet-5-5`, `gpt-6.1-sol`, `gpt-6.1-terra`; budget tier = `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `claude-haiku-5-5`, `gpt-6-luna`.
- The `-0902` suffix on `qwen3.8-max-0902` suggests a 2 Sep 2026 snapshot, and Mistral's "v26.10" suggests an October 2026 release; neither is confirmed as a launch date.

### Gaps
- Official launch dates for GPT-6.1 Sol, GPT-6.1 Terra, GPT-6 Luna, Grok 4.7, Qwen3.8 Max and Mistral Large 4 were not found on official pages.
- Whether `grok-4.7`, `qwen3.8-max` and `qwen3.7-plus` accept image input was not confirmed on the pages fetched (likely, but unverified).
- Gemini 4 Carbon: model ID, price and availability could not be verified against a Google page.
- Exact Mistral API IDs for Large 4 / OCR 4.1 not found.

---

## 2. Which rank highest on independent benchmarks relevant to this task (OCR/document, fine-grained recognition, general vision)?

### Takeaway
On the only independent evaluation found that covers the current generation (Artificial Analysis MMMU-Pro), Gemini 4 Carbon (89%), Gemini 4 Argon (88%) and Claude Opus 5.5 (88%) are effectively tied at the top; an aggregator's multimodal ranking (13 Nov 2026) puts Claude Fable 5.2 and Opus 5.5 ahead of GPT-6 Astra, but partly on "estimated" evidence. Independent OCR/document leaderboards still list last-generation models, where Google's Gemini 3 family and GPT-5.4 led the general-purpose API models and Claude trailed slightly.

### Cited Findings

**Current generation (Sep-Nov 2026)**
- MMMU-Pro as run independently by Artificial Analysis: Gemini 4 Carbon (medium) 89%, Gemini 4 Argon (medium) 88%, Claude Opus 5.5 (max) 88%. The page text exposed only these three scores; no evaluation date is shown. — [Artificial Analysis MMMU-Pro](https://artificialanalysis.ai/evaluations/mmmu-pro)
- BenchLM "Multimodal & Grounded" weighted score (updated 13 Nov 2026; weights: MMMU-Pro 28%, OfficeQA Pro 19%, CharXiv 16%, AA-MMMU-Pro 9%, ScreenSpot Pro 9%, Chartography 6%, CharXiv no-tools 6%, ParseBench-1 6%): Claude Fable 5.2 89.3 (evidence "Estimated"), Claude Opus 5.5 83.9 ("Supported"), Claude Fable 5.1 78.8 (Estimated), GPT-6 Astra 78.6 (Supported), Claude Sonnet 5.5 77.9 (Estimated), GPT-6.1 Sol 77.8 (Supported), GPT-6.1 Terra 76.3 (Supported), Gemini 3.8 Flash 68.8 (Supported), Gemini 3.6 Flash 65.2. Gemini 4 Argon, Claude Haiku 5.5 and GPT-6 Luna do not appear in the top 20 returned. OCRBench v2, olmOCR and OmniDocBench are shown there as display-only and do not feed the score. — [BenchLM multimodal & grounded leaderboard](https://benchlm.ai/multimodal-grounded)
- Chart reading (Chartography, no tools; Surge AI leaderboard as cited in Google's launch table): Gemini 4 Argon 71.6%, GPT-6 Astra 71.0%, Claude Opus 5.5 66.3%, Claude Fable 5.1 46.2%. With tools enabled, Anthropic reports Opus 5.5 at 89.0%. The blog author notes he did not test the models himself, that settings swing results a lot, and that Argon's lead over Astra is only 0.6 points. — [Szymon Paluch blog, updated 3 Nov 2026](https://szymonpaluch.com/blog/posts/gemini-4-vs-gpt-6-vs-claude)
- OCRBench v2 on BenchLM (updated 16 Nov 2026) holds only six entries, all self-reported by the labs: Qwen3.8 Max 74.2%, Qwen3.7 Plus 70.7%, Interfaze Beta 70.7%, LFM3-VL-2B 63.5%. No Claude/GPT/Gemini results are listed and none of the numbers were run independently. — [BenchLM OCRBench v2](https://benchlm.ai/benchmarks/ocrBenchV2)

**Previous generation — [OLD], directional only**
- IDP Leaderboard v1.5 (Nanonets; no date shown; overall / OlmOCR / OmniDoc / IDP columns): Nanonets OCR-3 85.9 (vendor's own model); GPT-5.4 83.5 / 81.0 / 85.3 / 84.4; Gemini-3-Pro 82.8 / 77.7 / 88.8 / 81.8; Gemini-3-Flash 82.0 / 75.3 / 90.1 / 80.5; Gemini 3.1 Pro 81.6 / 69.8 / 85.3 / 89.6; GPT-5.2 81.5; Claude Sonnet 4.6 80.7 / 73.9 / 86.9 / 81.2; Claude Opus 4.6 80.4 / 74.1 / 85.9 / 81.1; Qwen3-VL-Plus 80.1; GPT-5-Mini 75.2; Mistral Small 4 71.5; Claude Haiku 4.5 71.2 / 61.2 / 79.6 / 72.9. Grok is not included. — [IDP Leaderboard (Nanonets)](https://benchmarking.nanonets.com/)
- OmniDocBench composite as collected by CodeSOTA (page updated 2026-05-21): specialised OCR models lead (GLM-OCR 94.62, PaddleOCR-VL-1.5 94.50, Qianfan-OCR 93.12); best general models are qwen3.5-397b 90.80, Gemini 3 Pro 90.33, qwen3-vl-235b 89.15, Kimi K2.5 88.80, Gemini 2.5 Pro 88.03. — [CodeSOTA OmniDocBench](https://www.codesota.com/ocr/benchmark/omnidocbench)
- Vision Arena (LMArena, now arena.ai): the overall page as fetched showed a "Mar 13, 2026" date and no readable model names; the top four slots by organisation were Google 1288, Google 1279, OpenAI 1278, Google 1274. The "entity recognition" sub-leaderboard exists but could not be fetched. — [Vision Arena overall](https://arena.ai/leaderboard/vision); [Vision Arena entity-recognition category (fetch failed)](https://arena.ai/leaderboard/vision/entity-recognition)

### Inferences
- For the current generation the top three vendors are within noise of each other on general visual reasoning (88-89% MMMU-Pro); no source shows a decisive winner. Differences in price and tooling matter more than benchmark deltas.
- Historically (previous generation) Google's Gemini models were the strongest *general-purpose* API models on document/OCR-style benchmarks, with Flash-tier models scoring nearly as well as Pro (Gemini-3-Flash 82.0 vs Gemini-3-Pro 82.8 on IDP v1.5). That pattern makes `gemini-3.8-flash` a plausible strong budget OCR option, but this is extrapolation across generations.
- Budget models degrade noticeably on OCR in the older data (Claude Haiku 4.5 71.2, GPT-5-Mini 75.2 vs ~80-83 for flagships on IDP v1.5), so the cheapest tier is a real accuracy risk for character-exact model numbers.
- Document benchmarks (OmniDocBench, OlmOCR) measure clean page parsing, not curved/glossy/dirty nameplates in phone photos; scores transfer only loosely.
- Specialised OCR models (PaddleOCR-VL, GLM-OCR, Mistral OCR 4.1) beat general VLMs on page parsing but cannot recognise a product from appearance, so they would only serve as a second-opinion OCR pass.

### Gaps
- No independent OCR benchmark score found for Gemini 4 Argon, GPT-6 Astra/Sol/Terra/Luna, Claude Fable 5.2/Opus 5.5/Sonnet 5.5/Haiku 5.5 or Grok 4.7.
- No current, readable Vision Arena ranking (names + November 2026 date) could be retrieved; the arena pages either failed or returned stale/nameless data.
- No independent vision/OCR score at all found for `claude-haiku-5-5`, `gpt-6-luna`, `gemini-3.5-flash-lite`, `grok-4.7` or Mistral Large 4.
- No fine-grained visual recognition benchmark (brand/model from appearance, e.g. cars/tools/sneakers-style classification) with current API models was found.
- BenchLM's "Estimated" rows (including the #1 Fable 5.2 entry) are not fully backed by independent runs; the site does not label each number as vendor or independent.

---

## 3. Evidence specific to product identification / e-commerce / reading model numbers / hallucinated model numbers

### Takeaway
The closest direct evidence (IndustryBench-MIPU, June 2026, previous-generation models) shows frontier VLMs are precise but incomplete when extracting product attributes from several photos: 86-94% precision but only 42-50% recall, with Gemini 3.1 Pro best and showing the lowest rate of wrong values (1.7%). The dominant failure is leaving fields out, not inventing them — but both vendors explicitly warn that small, rotated or blurry text gets misread.

### Cited Findings
- **[OLD — June 2026, previous generation]** IndustryBench-MIPU (arXiv 2606.14383): 4,559 industrial products, 27,652 images, 103,703 annotations, 18 categories, Chinese text. Multi-image precision/recall/F1: Gemini 3.1 Pro 93.8/49.9/65.1; Qwen 3.5-397B 88.2/48.6/62.7; GPT-5.4 86.3/46.6/60.5; Qwen 3.5 Plus 88.1/45.4/59.9; Claude Opus 4.6 88.2/42.3/57.2. — [IndustryBench-MIPU paper](https://arxiv.org/pdf/2606.14383)
- Same paper, single-image wrong-value ("value mismatch") rates: Gemini 3.1 Pro 1.7%, Claude Opus 4.6 3.2%, Kimi K2.5 5.7%, GPT-5.4 6.6%, Qwen 3.5 Plus 6.8%. Predictions using property names not in the benchmark ran 4.3-15.3%. — [IndustryBench-MIPU paper](https://arxiv.org/pdf/2606.14383)
- Same paper: going from one image to many cost most models 15-34 points of recall while precision held; for Gemini 3.1 Pro recall dropped from 60.3% with 1-3 images to 38.7% with more than 15 images. In a case study the "model code" field of a microscope objective had four reference values and the best model extracted none. The authors' conclusion is that multi-image completeness, not single-image accuracy, is the bottleneck. — [IndustryBench-MIPU paper](https://arxiv.org/pdf/2606.14383)
- Same paper: during dataset construction a frontier-model audit removed 23.9% of candidate annotations as unsupported, i.e. unverified model-generated attributes are frequently not backed by the pixels. — [IndustryBench-MIPU paper](https://arxiv.org/pdf/2606.14383)
- **[OLD — arXiv 2602.11733, eBay + University of Amsterdam; only open-weight/internal models tested, no GPT/Gemini/Claude]** On eBay's item-intelligence task, fine-tuning with better labels cut unverifiable outputs for Gemma3-27B from 3.8% to 1.6% and verifiably-incorrect outputs from 15.9% to 13.1%; brand-heavy "deep fashion" sets were led by Qwen3-VL-8B at 84.3 (apparel) and 84.6 (sneakers & handbags); multiclass product classification on eComMMMU sat around 63-65% for most models. — [Adapting VLMs for E-commerce Understanding at Scale](https://arxiv.org/html/2602.11733)
- Vendor-stated limits (Anthropic): low-quality, rotated or very small (<200 px) images can cause mistakes or hallucination; small or blurry text and heavy JPEG compression hurt legibility; the docs advise against relying on the model for tasks needing perfect precision without human oversight. — [Anthropic vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- Vendor-stated limits (OpenAI): small text and rotated/upside-down text may be misread; `detail: "original"` is recommended for OCR and small-object work; non-Latin scripts may perform worse. — [OpenAI images & vision guide](https://developers.openai.com/api/docs/guides/images-vision)
- Google's media-resolution guidance: `high` (1,120 tokens per image, also the default) is recommended for most image analysis; raising resolution above `medium` rarely improves OCR on standard documents (PDF guidance). — [Gemini media resolution docs](https://aistudio.google.com/docs/media-resolution)

### Inferences
- Design implication: send the nameplate/label photo at full useful resolution (do not downscale label close-ups to 1024 px if text is small; Claude 4.7+ accepts up to 2,576 px, OpenAI `detail: original`), and keep the number of photos per request small (1-3), since recall fell as image count rose.
- Because errors are mostly omissions and a minority are wrong values, the app should (1) ask the model for a per-field confidence and the literal transcription of the label separately from the interpreted model number, (2) let the model return `null` rather than guess, and (3) show the user the read model number for confirmation before pricing. A web-search verification step ("does model number X exist for brand Y?") is a cheap hallucination check.
- Gemini's lowest wrong-value rate in the one directly relevant benchmark is the strongest single data point favouring the Gemini family for character-exact extraction — but it is one benchmark, Chinese-language, previous generation.

### Gaps
- No study found that measures character-exact model-number / serial-number reading from consumer phone photos of nameplates with any current-generation API model.
- No evidence found on brand/product recognition from appearance alone (no label) for second-hand consumer goods (tools, furniture, toys, clothing) with API models.
- No published hallucination rate for "invented model numbers" specifically.

---

## 4. Price per image and per 1M tokens; approximate cost of one request (2 photos ~1024 px + ~800 output tokens)

### Takeaway
A two-photo request costs roughly 1.3-2.8 US cents on most flagships (Gemini 4 Argon, Opus 5.5), about 6-7 cents on GPT-6 Astra and Fable 5.2, around half a cent on Gemini 3.8 Flash, and under a tenth of a cent on Claude Haiku 5.5 or GPT-6 Luna. Google has announced price doublings (Argon on 1 Dec 2026; Flash on 1 Jan 2027).

### Cited Findings

**Token prices (per 1M tokens, standard tier)**
- Anthropic: Fable 5.2 $8 in / $40 out; Opus 5.5 $4 / $20; Sonnet 5.5 $2 / $10; Haiku 5.5 $0.10 / $0.50 for prompts up to 100K tokens ($0.50 / $2.50 above 100K); Haiku 4.5 $1 / $5. Batch API is 50% off. — [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview.md); [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- OpenAI: `gpt-6-astra` $10 in / $1 cached / $50 out; `gpt-6.1-sol` $2 / $0.10 / $10; `gpt-6.1-terra` $1 / $0.05 / $5; `gpt-6-luna` $0.10 / $0.01 / $0.50. — [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- Google: `gemini-4-argon` $2 in / $10 out through 30 Nov 2026, then $4 / $20 from 1 Dec 2026, no free tier; `gemini-3.8-flash` and `gemini-3.6-flash` $0.75 / $3.75, rising to $1.50 / $7.50 on 1 Jan 2027, free tier available; `gemini-3.5-flash-lite` $0.30 / $2.50; `gemini-3.1-flash-lite` $0.25 / $1.50; `gemini-3.1-pro-preview` $2 / $12 (≤200K). — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- xAI: `grok-4.7` $2 in / $6 out; `grok-4.3` and `grok-4.20-*` $1.25 / $2.50; `grok-build-0.1` $1 / $2. — [xAI pricing docs](https://docs.x.ai/docs/pricing)
- Alibaba (Singapore, 0-256K tier): `qwen3.8-max` $2 / $6; `qwen3.7-max` $2.5 / $7.5; `qwen3.7-plus` $0.4 / $1.6; `qwen3.6-plus` $0.5 / $3. — [Alibaba Model Studio pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing.md)
- Mistral: the public pricing page gave only "Mistral Large" at $0.5 in / $1.5 out per 1M tokens (version not specified) and says OCR is billed per 1,000 pages without showing the amount. — [Mistral pricing](https://mistral.ai/pricing)

**Image token rules**
- Claude: tokens per image = ceil(width/28) x ceil(height/28); a 1000x1000 image is 1,296 tokens; Anthropic's example puts that at about $5.18 per 1,000 images on Opus 5.5. — [Anthropic vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- OpenAI: 32x32-pixel patches times a model multiplier (1.2 for `gpt-6-astra`); the official worked example gives 1,229 tokens for a 1024x1024 image at `detail: high`. — [OpenAI images & vision guide](https://developers.openai.com/api/docs/guides/images-vision)
- Gemini 3 / 4: fixed per-image budgets — low 280, medium 560, high 1,120, ultra-high 2,240 tokens; the default equals high (1,120). — [Gemini media resolution docs](https://aistudio.google.com/docs/media-resolution)

### Inferences
Calculated request cost (own arithmetic from the official figures above). Assumptions: 2 images of 1024x1024, ~300 text prompt tokens, 800 billed output tokens, no caching, no web search. Per image: Claude 37x37 = 1,369 tokens; OpenAI 1,229; Gemini 1,120.

| Model | Input tokens | Input $ | Output $ (800 tok) | Total per request | Per image only |
|---|---|---|---|---|---|
| `claude-fable-5-2` | 3,038 | 0.0243 | 0.0320 | ~$0.056 | ~$0.0110 |
| `claude-opus-5-5` | 3,038 | 0.0122 | 0.0160 | ~$0.028 | ~$0.0055 |
| `claude-sonnet-5-5` | 3,038 | 0.0061 | 0.0080 | ~$0.014 | ~$0.0027 |
| `claude-haiku-5-5` | 3,038 | 0.0003 | 0.0004 | ~$0.0007 | ~$0.00014 |
| `gpt-6-astra` | 2,758 | 0.0276 | 0.0400 | ~$0.068 | ~$0.0123 |
| `gpt-6.1-sol` | 2,758 | 0.0055 | 0.0080 | ~$0.0135 | ~$0.0025 |
| `gpt-6.1-terra` | 2,758 | 0.0028 | 0.0040 | ~$0.0068 | ~$0.0012 |
| `gpt-6-luna` | 2,758 | 0.0003 | 0.0004 | ~$0.0007 | ~$0.00012 |
| `gemini-4-argon` (to 30 Nov 2026) | 2,540 | 0.0051 | 0.0080 | ~$0.013 | ~$0.0022 |
| `gemini-4-argon` (from 1 Dec 2026) | 2,540 | 0.0102 | 0.0160 | ~$0.026 | ~$0.0045 |
| `gemini-3.8-flash` (to 31 Dec 2026) | 2,540 | 0.0019 | 0.0030 | ~$0.0049 | ~$0.0008 |
| `gemini-3.8-flash` (from 1 Jan 2027) | 2,540 | 0.0038 | 0.0060 | ~$0.0098 | ~$0.0017 |
| `gemini-3.5-flash-lite` | 2,540 | 0.0008 | 0.0020 | ~$0.0028 | ~$0.0003 |
| `gemini-3.1-flash-lite` | 2,540 | 0.0006 | 0.0012 | ~$0.0018 | ~$0.0003 |

- Caveat 1: thinking/reasoning tokens are billed as output. Opus 5.5 and Fable 5.2 have adaptive thinking always on, and Gemini's output price explicitly includes thinking, so real output can be well above 800 tokens; budget 1.5-3x the output column for reasoning models unless effort is set low.
- Caveat 2: the OpenAI multiplier table lists `gpt-6-astra` and the older `gpt-5.6-sol/terra/luna` but not `gpt-6.1-sol`, `gpt-6.1-terra` or `gpt-6-luna`; 1.2 is assumed for them.
- Caveat 3: sending a label close-up at higher resolution raises image tokens (Claude up to 4,784 per image; Gemini ultra-high 2,240), roughly doubling to tripling the input column.
- Adding one server-side web search adds about $0.005-$0.014 per request plus the tokens of the returned search content (see question 5) — on budget models the search fee, not the model, dominates the cost.
- At 1,000 listings/month the model bill is between about $0.70 (Haiku 5.5 / Luna) and about $68 (Astra) before search; cost is not a strong reason to avoid a flagship for this use case.

### Gaps
- Image token accounting for `grok-4.7` and Qwen models was not found, so no per-request figure is given for them.
- Mistral per-token prices for Large 4 / Small 4 / Ministral and the OCR 4.1 per-page price were not shown on the pages fetched.
- OpenAI's pricing page had additional unlabeled price tables (probably batch/flex/priority tiers) that could not be attributed.

---

## 5. Which providers offer built-in web search as a server-side API tool, what is it called, what does it cost?

### Takeaway
Anthropic, OpenAI, Google and xAI all offer server-side web search that the model can call itself within a single API request. List prices: xAI $5 per 1,000 calls, Anthropic and OpenAI $10 per 1,000, Google $14 per 1,000 after 5,000 free requests per month.

### Cited Findings
- Anthropic: tool name `web_search`, type strings `web_search_20250305` (basic), `web_search_20260209` (adds dynamic filtering via code execution), `web_search_20260318` (adds `response_inclusion`). $10 per 1,000 searches plus normal token cost for the search content; failed searches are free. Parameters include `max_uses`, `allowed_domains` / `blocked_domains` (not both), and `user_location` (approximate city/region/country/timezone). Citations are always on. A separate web fetch tool carries no extra fee beyond tokens. — [Anthropic web search tool docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool); [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- OpenAI: built-in "Web search" tool at $10.00 per 1,000 calls with search content tokens billed at the model's rate; "web search preview" is $10 per 1,000 calls for reasoning models and $25 per 1,000 calls for other models (search content tokens free in that case). — [OpenAI pricing](https://developers.openai.com/api/docs/pricing)
- Google: "Grounding with Google Search" — for Gemini 3 and newer, 5,000 free search requests per month shared across those models, then $14 per 1,000 requests. Legacy Gemini 2.5 models: 1,500 requests/day free then $35 per 1,000 grounded prompts. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- xAI: server-side `web_search` at $5 per 1,000 calls; `x_search` $5 per 1,000 posts / $10 per 1,000 profiles; `code_execution` $5 per 1,000 calls; image understanding inside tools is token-billed. — [xAI pricing docs](https://docs.x.ai/docs/pricing)
- Mistral: the public pricing page mentions web searches only as chat-plan allowances; no API tool price is shown. — [Mistral pricing](https://mistral.ai/pricing)

### Inferences
- For a Danish second-hand price lookup, Anthropic's `allowed_domains` plus `user_location` (country `DK`) lets the search be steered toward Danish marketplaces within the same request; Google's free 5,000 searches/month would cover a small app's volume entirely.
- A single identification request that performs 2-3 searches adds roughly $0.01-$0.04 on Anthropic/OpenAI/Google paid rates — more than the vision call itself on mid-tier and budget models.
- Search results are returned as extra input tokens, so the real cost per search is fee + several thousand tokens at the model's input rate (cheap on budget models, noticeable on Astra/Fable).

### Gaps
- Whether web search can be combined with strict structured-output (JSON schema) mode in the same request was not confirmed for any provider; Anthropic's web-search page does not say.
- Alibaba's `enable_search` option and its price were not visible in the fetched part of the price list.
- How well each provider's search covers Danish marketplaces (DBA, Facebook Marketplace, Pricerunner) is untested; many marketplace pages are login-walled or block crawlers.

---

## 6. Which APIs can be called directly from a browser/WebView (CORS) vs. need a native HTTP client?

### Takeaway
Anthropic's API officially accepts cross-origin browser calls when the header `anthropic-dangerous-direct-browser-access: true` is sent; OpenAI's SDK has a `dangerouslyAllowBrowser` opt-in. For Gemini, developers have reported CORS failures on the OpenAI-compatibility endpoint. In every case vendors advise against shipping a secret key in client code.

### Cited Findings
- Anthropic enabled CORS on its JSON APIs in August 2024; the request must carry `anthropic-dangerous-direct-browser-access: true` together with `x-api-key`, `anthropic-version` and `content-type`. Simon Willison judges this acceptable for internal tools or bring-your-own-key designs because any embedded key can be extracted. **[OLD source, but mechanism confirmed again in a Nov 2026 article]** — [Simon Willison, 23 Aug 2024](https://simonwillison.net/2024/Aug/23/anthropic-dangerous-direct-browser-access); [dev.to article, Nov 2026](https://dev.to/hassann/api-key-exposed-in-browser-check-your-openai-claude-or-gemini-key-in-2-minutes-34nf)
- OpenAI: browser use of the official JS SDK is disabled by default and needs `dangerouslyAllowBrowser: true`; Anthropic's TypeScript SDK uses the same option name. — [dev.to article, Nov 2026](https://dev.to/hassann/api-key-exposed-in-browser-check-your-openai-claude-or-gemini-key-in-2-minutes-34nf)
- Google: guidance cited in the same article says API keys should not be hardcoded in web or mobile apps, and that referrer/IP restrictions are only a second layer. — [dev.to article, Nov 2026](https://dev.to/hassann/api-key-exposed-in-browser-check-your-openai-claude-or-gemini-key-in-2-minutes-34nf)
- Gemini OpenAI-compatibility endpoint (`generativelanguage.googleapis.com/v1beta/openai/chat/completions`): users reported preflight failures (missing `Access-Control-Allow-Origin`) from January 2025; a community workaround was to strip the OpenAI client's `x-stainless-*` default headers (confirmed working by a user in Sep 2025). No official fix is recorded in the thread, and one reply claimed the native endpoint had the same problem. **[OLD]** — [Google AI developer forum thread](https://discuss.ai.google.dev/t/gemini-api-cors-error-with-openai-compatability/58619)
- Recommended architecture from the same Nov 2026 article: route calls through a backend/edge proxy that holds the key and applies per-user auth and rate limits; the one exception is a bring-your-own-key tool. — [dev.to article, Nov 2026](https://dev.to/hassann/api-key-exposed-in-browser-check-your-openai-claude-or-gemini-key-in-2-minutes-34nf)

### Inferences
- CORS is only enforced by browsers/WebViews. If the app is a native Android app (or a WebView wrapper with a native bridge), making the HTTPS call from native code (e.g. OkHttp/Ktor, or a Capacitor/Cordova native-HTTP plugin) avoids CORS entirely for every provider, including xAI, Mistral and Alibaba.
- If calls must come from WebView JavaScript, Anthropic is the provider with a documented, explicit CORS switch; OpenAI is workable via its SDK flag; Gemini's native REST endpoint is likely fine but its OpenAI-compatible endpoint has a history of preflight problems.
- For anything distributed beyond the developer's own phone, a small proxy (Cloudflare Worker, Supabase/Firebase function) is the safer design: key stays server-side, CORS becomes a non-issue, and the provider can be swapped without an app update.

### Gaps
- No official statement found on CORS behaviour for the native Gemini `generateContent` endpoint, xAI, Mistral or Alibaba Model Studio.
- Not verified by actual test requests; CORS behaviour should be confirmed with a one-line `fetch()` from the target WebView before committing.
- Whether any provider offers short-lived/ephemeral client tokens for vision requests (to avoid a proxy) was not researched.
