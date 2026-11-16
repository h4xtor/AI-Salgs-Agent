# Local/offline vision-language models for product identification and label OCR (Android phone + Windows PC), state as of 16 Nov 2026

Reader notes
- All facts below were checked against live pages on 16 Nov 2026 unless marked otherwise. Vendor-reported benchmark numbers are labelled "self-reported".
- Hugging Face file listings show only relative dates ("9 months ago"); absolute dates are given only where a page stated them.
- Several things could NOT be verified and are listed under Gaps instead of being guessed (notably: any measured speed on Snapdragon 8 Gen 3 / Galaxy S24 Ultra with an image, and any quantitative Danish/Swedish score for the small models).

## 1. Candidate models and sizes: what is newest in Nov 2026, exact names, parameter counts, file sizes, RAM/VRAM

### Takeaway
The two current small-VLM families that matter are Google Gemma 4 (E2B, E4B, 12B; now Apache-2.0, image+audio input) and Alibaba Qwen3.5 small (0.8B/2B/4B/9B; Apache-2.0, vision built in). Qwen3.5 is far smaller on disk in GGUF form (2B = 1.28 GB + 0.67 GB projector at Q4_K_M) than Gemma 4 E2B/E4B in GGUF (3.11 / 4.98 GB + ~0.99 GB projector), while Gemma 4 has the only official, compact phone format (.litertlm: 2.58 GB / 3.65 GB).

### Cited Findings

Gemma 4 (Google)
- The official model card lists five sizes: E2B, E4B, 12B Unified, 26B A4B (MoE) and 31B Dense. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Parameter counts on the card: E2B = 2.3B effective (5.1B incl. embeddings); E4B = 4.5B effective (8B incl. embeddings); 12B Unified = 11.95B; 26B A4B = 25.2B total with 3.8B active; 31B = 30.7B. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Context window is 128K for E2B/E4B and 256K for the 12B/26B/31B models. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- E2B, E4B and 12B take text + image + audio; the 26B and 31B take text + image only. Audio clips are capped at 30 s. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- E2B/E4B carry a ~150M-parameter vision encoder and a ~300M audio encoder; the card describes the 12B Unified as encoder-free. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Images can be encoded at five visual-token budgets (70, 140, 280, 560, 1120); Google's guidance is to pick the higher budgets (280–1120) for OCR/document parsing and low ones for classification/captioning. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Licence stated on the card: Apache 2.0. Card page last updated 30 Jul 2026. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Android's developer blog announced Gemma 4 (E2B/E4B) for the AICore Developer Preview on 2 Apr 2026, which dates the family's launch to early April 2026. — [Android Developers Blog](https://developer.android.com/blog/posts/announcing-gemma-4-in-the-ai-core-developer-preview)
- Official phone-format (.litertlm) file sizes: Gemma-4-E2B = 2.58 GB, Gemma-4-E4B = 3.65 GB. — [LiteRT-LM Gemma 4 page](https://developers.google.com/edge/litert-lm/models/gemma-4)
- The E4B .litertlm breaks down into a 2.24 GB text decoder plus 0.67 GB of embedding parameters, with vision and audio sub-models loaded on demand. A separate web-optimised file is 3311 MB. — [litert-community/gemma-4-E4B-it-litert-lm](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)
- A Gemma 4 12B .litertlm repo also exists in litert-community (listed in the Gemma family / Web LLM collections, updated 4 Sep). — [litert-community collections](https://huggingface.co/litert-community/collections)
- GGUF sizes, Gemma 4 E2B (unsloth): Q4_0 3.04 GB, Q4_K_M 3.11 GB, Q5_K_M 3.36 GB, Q6_K 4.5 GB, Q8_0 5.05 GB; projector mmproj-F16 986 MB (F32 1.9 GB). — [unsloth/gemma-4-E2B-it-GGUF](https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/tree/main)
- GGUF sizes, Gemma 4 E4B (unsloth): Q3_K_M 4.06 GB, Q4_0 4.84 GB, Q4_K_M 4.98 GB, Q5_K_M 5.48 GB, Q6_K 7.07 GB, Q8_0 8.19 GB; mmproj-F16 990 MB; plus a 98.7 MB MTP drafter file for speculative decoding. — [unsloth/gemma-4-E4B-it-GGUF](https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/tree/main)
- GGUF sizes, Gemma 4 12B (unsloth): Q4_0 6.74 GB, Q4_K_M 7.12 GB, Q5_K_M 8.41 GB, Q6_K 9.79 GB, Q8_0 12.7 GB; mmproj only 175 MB (F16). — [unsloth/gemma-4-12B-it-GGUF](https://huggingface.co/unsloth/gemma-4-12B-it-GGUF/tree/main)
- Measured peak CPU memory in LiteRT-LM (text benchmark, 2048 context): E2B on Galaxy S26 Ultra 1733 MB (CPU backend) / 676 MB (GPU backend); E4B 3283 MB (CPU) / 710 MB (GPU). On a Windows Intel Lunar Lake laptop: E2B 3505 MB (CPU) / 3540 MB (GPU); E4B 9372 MB (CPU) / 7147 MB (GPU). — [LiteRT-LM Gemma 4 page](https://developers.google.com/edge/litert-lm/models/gemma-4)
- A secondary guide (numbers quoted, not measured by its author) puts the minimum free RAM at about 3.2 GB for E2B and 5.0 GB for E4B, with downloads of ~2.54 GB and ~3.61 GB. — [Codersera AI Edge Gallery guide](https://codersera.com/blog/install-google-ai-edge-gallery-to-run-ai-models-on-your-phone/amp/)

Gemma 3n (older, superseded)
- Gemma 3n E2B/E4B .litertlm files are still published (under the google org, last updated Nov–Dec 2025). — [litert-community collections](https://huggingface.co/litert-community/collections)

Qwen3.5 small series (Alibaba)
- Qwen3.5-2B and Qwen3.5-4B are Apache-2.0 image-text-to-text models with the vision encoder built into the base model (no separate "-VL" variant); image and video input are documented. The citation on the cards is dated February 2026 and the collection was updated 9 Mar. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B); [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)
- The small series spans 0.8B, 2B, 4B and 9B (benchmark tables on the cards cover exactly these sizes). — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B); [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)
- Hub metadata counts the "4B" model as 5B parameters (the page does not explain the difference; the vision encoder is the likely reason). — [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)
- Qwen3.5-2B runs in non-thinking mode by default; Alibaba warns the 2B is more prone than its siblings to endless "thinking loops" when thinking is enabled, and positions the 2B for prototyping, fine-tuning and R&D. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)
- GGUF sizes, Qwen3.5-2B (unsloth): Q4_0 1.21 GB, Q4_K_M 1.28 GB, Q5_K_M 1.44 GB, Q6_K 1.57 GB, Q8_0 2.01 GB; mmproj-F16 668 MB (F32 1.33 GB). — [unsloth/Qwen3.5-2B-GGUF](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/main)
- GGUF sizes, Qwen3.5-4B (unsloth): Q4_0 2.58 GB, Q4_K_M 2.74 GB, Q5_K_M 3.14 GB, Q6_K 3.53 GB, Q8_0 4.48 GB; mmproj-F16 672 MB. — [unsloth/Qwen3.5-4B-GGUF](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/main)
- GGUF sizes, Qwen3.5-9B (unsloth): Q4_0 5.38 GB, Q4_K_M 5.68 GB, Q5_K_M 6.58 GB, Q6_K 7.46 GB, Q8_0 9.53 GB; mmproj-F16 918 MB. — [unsloth/Qwen3.5-9B-GGUF](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/tree/main)

Qwen3-VL (previous generation, late 2025)
- Qwen3-VL-4B-Instruct is Apache-2.0, 4B parameters; its card advertises OCR in 32 languages and robustness to low light, blur and tilt. Its collection was last updated 31 Dec 2025. — [Qwen/Qwen3-VL-4B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct)
- MNN's changelog dates Qwen3-VL support to 16 Oct 2025 and Qwen3.5 support to 5 Mar 2026, confirming Qwen3.5 as the newer generation. — [alibaba/MNN README](https://github.com/alibaba/MNN)

MiniCPM-V (OpenBMB)
- MiniCPM-V 4.6 was open-sourced on 11 May 2026 (Ollama listing 25 Jun 2026): 1.3B parameters total, built from SigLIP2-400M plus the Qwen3.5-0.8B language model. Supported via llama.cpp, Ollama, vLLM, SGLang; iOS/Android/HarmonyOS deployment code lives in a separate MiniCPM-V-Apps repo. The GitHub repo is marked Apache-2.0. — [OpenBMB/MiniCPM-V GitHub](https://github.com/openbmb/MiniCPM-V)
- MiniCPM-o 4.5 (9B, speech+vision, Feb 2026) scores 876 on OCRBench (self-reported) but needs ~11 GB GPU memory even at int4, so it is not a phone model. — [OpenBMB/MiniCPM-V GitHub](https://github.com/openbmb/MiniCPM-V)

Liquid AI LFM2-VL / LFM2.5-VL
- Liquid's model licence (page updated 15 Oct 2026) allows free commercial use only for legal entities under USD 10 million annual revenue; above that a paid licence is required, and each downstream company is assessed separately. — [Liquid AI model licence](https://docs.liquid.ai/lfm/help/model-license)

OCR specialists
- GLM-OCR (Z.ai): ~0.9B parameters, MIT licence (bundled PP-DocLayoutV3 layout model is Apache-2.0), tech report dated 11 Mar 2026, self-reported 94.62 on OmniDocBench v1.5. Runs through Ollama, vLLM, SGLang, Transformers. It works with fixed task prompts ("Text Recognition:", "Table Recognition:", "Formula Recognition:") or a strict JSON-schema extraction prompt, and is positioned for documents. — [zai-org/GLM-OCR](https://huggingface.co/zai-org/GLM-OCR)
- PP-OCRv6 (PaddlePaddle, published 29 Jun 2026) is a classic detection+recognition pipeline in three sizes: tiny 1.5M, small 7.7M and medium 34.5M parameters, covering about 50 languages. — [AI Weekly on PP-OCRv6](https://aiweekly.co/alerts/paddlepaddles-pp-ocrv6-beats-billion-scale-vlms-at-ocr)

Others (older; no 2026 update found)
- llama.cpp's multimodal docs still list SmolVLM (256M/500M), SmolVLM2 (256M/500M/2.2B), InternVL3 (1B/2B/8B/14B) and Moondream2 (2025-04-14 build) as supported pre-quantised vision models. — [llama.cpp multimodal docs](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md)

### Inferences
- GGUF builds of Gemma 4 E2B/E4B are much larger than their "effective" size suggests (E4B Q4_K_M = 4.98 GB + 0.99 GB projector ≈ 6 GB) because the large embedding tables are stored in the file; the .litertlm format (3.65 GB all-in) is the efficient way to ship Gemma 4 on a phone. For llama.cpp-based deployment, Qwen3.5 gives far smaller packages: 2B ≈ 1.95 GB, 4B ≈ 3.4 GB, 9B ≈ 6.6 GB (Q4_K_M + F16 projector, sums of the file sizes cited above).
- VRAM fit for an RTX 3060 12 GB (file size + projector, before context/KV cache): Qwen3.5-9B Q6_K ≈ 8.4 GB or Q8_0 ≈ 10.4 GB (tight); Gemma 4 12B Q4_K_M ≈ 7.3 GB, Q5_K_M ≈ 8.6 GB, Q6_K ≈ 10.0 GB (tight). For 8 GB cards: Qwen3.5-9B Q4_K_M ≈ 6.6 GB or Gemma 4 12B Q4_0 ≈ 6.9 GB are the upper limit.
- For CPU-only 8 GB laptops, Qwen3.5-4B Q4_K_M (≈3.4 GB with projector) or Qwen3.5-2B (≈1.95 GB) fit comfortably; Gemma 4 E4B via LiteRT-LM peaked at 9.4 GB CPU memory on Windows in Google's own table, which rules it out on 8 GB machines, whereas E2B (≈3.5 GB peak) fits.
- The 175 MB projector in the Gemma 4 12B GGUF repo is consistent with the card's "encoder-free" description (a light patch-embedding/projection rather than a full vision tower), even though a projector file still has to be shipped.
- SmolVLM, Moondream2, InternVL3 and Gemma 3n are previous-generation for this task; nothing found indicates they beat Gemma 4 / Qwen3.5 small on OCR.

### Gaps
- MiniCPM-V 4.7: search-result headlines describe it as OpenBMB's first MoE multimodal model for phones/tablets using "about 3 GB of memory", but the article could not be fetched (robots-blocked) and the GitHub README portion read did not mention it. Parameters, date and licence unverified.
- Qwen3.6: search-result titles show Qwen3.6-35B-A3B and Qwen3.6-27B exist; no Qwen3.6 model at or below 9B was found, but this was not confirmed on the official Qwen Hugging Face org.
- LFM2.5-VL-3B: existence seen only in search-result headlines; size, benchmarks and whether the licence page above covers it were not verified.
- Phi vision (Phi-4-multimodal or newer): no 2026 release information retrieved.
- TeleOCR (1.2B) and LightOnOCR-2 appeared in search headlines as new OCR specialists; not verified.
- MiniCPM-V 4.6 OCRBench/OmniDocBench scores, GGUF file sizes and the licence of the weights themselves (vs. the GitHub repo) were not retrieved.
- Qwen3-VL 2B/8B exact sizes and release date not confirmed on official cards (only the 4B card was read).
- Exact RAM use during image inference (as opposed to text benchmarks) is not published for any of these models.

## 2. Independent accuracy evidence and known failure modes (OCR, visual recognition)

### Takeaway
Hard independent numbers for the small local models are thin: vendor cards are the main source, and they use incompatible metrics. The one solid independent finding is structural: general-purpose VLMs "repair" text they read into something more plausible, classic OCR engines almost never do — which is exactly the risk for model numbers on nameplates.

### Cited Findings

Vendor-reported (self-reported, not independent)
- Gemma 4 on OmniDocBench 1.5, average edit distance (lower is better): 31B 0.131, 26B A4B 0.149, 12B 0.164, E4B 0.181, E2B 0.290; Gemma 3 27B was 0.365. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Gemma 4 general vision reasoning (MMMU Pro): 12B 69.1%, E4B 52.6%, E2B 44.2%. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Qwen3.5 small, self-reported: OCRBench 2B 85.4 (non-thinking; 84.5 thinking), 4B 85.0, 9B 89.2; OmniDocBench1.5 score (higher is better) 2B 80.9, 4B 86.2, 9B 87.7; CC-OCR 2B 75.8, 4B 76.7, 9B 79.3. The 0.8B drops to OCRBench 79.1 and OmniDocBench 70.6. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B); [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)
- Qwen3.5 general vision: MMMU 64.2 and RealWorldQA 71.2–74.5 for the 2B. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)
- GLM-OCR self-reports 94.62 on OmniDocBench v1.5 and 75.2 on olmOCR-bench. — [zai-org/GLM-OCR](https://huggingface.co/zai-org/GLM-OCR)
- PP-OCRv6 medium is claimed by its authors to beat Qwen3-VL-235B by 8.3 points on text recognition with ~6,800x fewer parameters — on PaddleOCR's in-house benchmark; the article itself flags the lack of independent verification. — [AI Weekly on PP-OCRv6](https://aiweekly.co/alerts/paddlepaddles-pp-ocrv6-beats-billion-scale-vlms-at-ocr)

Independent
- "Do VLMs Read or Rewrite?" (Lee et al., arXiv 2607.21617, v2 dated 2 Sep 2026) built FaithC4, 1,455 single-page documents in English/Chinese/Korean with deliberately scrambled or substituted characters, and tested 15 systems. Under perturbation, English word-error rate worsened by up to 6.9 points for general-purpose VLMs, 0.1–3.4 points for OCR-specialised VLMs and under 0.8 points for traditional OCR pipelines. — [arXiv 2607.21617](https://arxiv.org/abs/2607.21617)
- The same study found short strings are the danger zone: words of 4–6 characters were rewritten up to 10% of the time, while words longer than 8 characters were not rewritten. Its mechanistic probing used Qwen3-VL-4B. — [arXiv 2607.21617](https://arxiv.org/abs/2607.21617)
- The paper's central observation is that clean-text OCR benchmarks cannot detect this behaviour, because the models silently normalise imperfect text into a more plausible form. — [arXiv 2607.21617](https://arxiv.org/abs/2607.21617)
- Roboflow's Vision Playground OCR ranking (evals updated 12 Nov 2026; deterministic scoring on single-value, transcription, structured-JSON and text-localisation questions) is led by cloud models (top score 89.7%); the best-placed open Qwen entry visible on the page, Qwen3-VL 235B, scored 56.4%. None of the small local candidates appeared in the ranking table as fetched. — [Roboflow Playground OCR ranking](https://playground.roboflow.com/ranking/ocr)

Stability / practical failure modes
- Reported issues with Gemma 4 in Google's AI Edge Gallery app: out-of-memory kills on first generation (mitigation: close apps or drop to E2B), crashes on Pixel 6a/7/7a after Android 17 beta, and an app freeze on an image followed by a follow-up prompt (attributed to Simon Willison, Apr 2026). These are quoted by a secondary guide, not measured by it. — [Codersera AI Edge Gallery guide](https://codersera.com/blog/install-google-ai-edge-gallery-to-run-ai-models-on-your-phone/amp/)
- Qwen3.5-2B: thinking-mode loops that never terminate; raising presence_penalty to stop repetition can cause language mixing. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)

### Inferences
- The Gemma and Qwen OmniDocBench figures are NOT comparable: Google reports edit distance (0.181 for E4B, lower is better), Alibaba reports a composite score (86.2 for 4B, higher is better). Neither card proves one family reads labels better than the other.
- Within each family the size effect is large and consistent: Gemma E2B (0.290) is markedly worse than E4B (0.181); Qwen 0.8B (70.6) is markedly worse than 2B (80.9) and 4B (86.2). For character-exact model numbers, the 4B class is the realistic minimum if the VLM alone does the reading.
- Model numbers such as "AT-FS750/48" are short, code-like tokens — precisely the category FaithC4 shows VLMs tend to "correct". A VLM-only pipeline should be expected to occasionally output a plausible but wrong model number; this is a property of the model class, not of one vendor.
- OmniDocBench/OCRBench measure clean documents and mixed scene text, not angled photos of worn nameplates; real-world label accuracy will be lower than the headline numbers and must be tested on the app's own photos.

### Gaps
- No results were retrieved from the IDP leaderboard (Nanonets), independent OlmOCR-bench runs, OCRBench v2 or OpenCompass for Gemma 4 E2B/E4B/12B or Qwen3.5 2B/4B/9B.
- No specific, reproducible community test (r/LocalLLaMA or similar) of Gemma 4 vs Qwen3.5 on label/nameplate photos was found. One candidate blog test (qwen2.5vl vs gemma4:26b) returned unreadable content.
- The claim "Gemma paraphrases instead of transcribing" could not be tied to a named, Gemma-specific source; the FaithC4 abstract does not name the 15 systems tested.
- The arXiv ID prefix (2607) and the submission date reported on the page (29 May 2026) do not obviously agree; treat the exact date as uncertain.
- No independent benchmark of brand/product-type recognition (fine-grained object recognition) for these small models was found.

## 3. Multilingual quality (Danish, Swedish) in the small models

### Takeaway
Both families claim broad language coverage, but no quantitative Danish or Swedish score for Gemma 4 E2B/E4B or Qwen3.5 2B/4B/9B was found; the only evidence for Gemma 4's Danish is anecdotal. Danish/Swedish listing quality must be tested directly before choosing.

### Cited Findings
- Gemma 4 was pre-trained on more than 140 languages, with out-of-the-box support stated for 35+. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- Qwen3.5 advertises coverage of 201 languages and dialects. — [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)
- Qwen3-VL's OCR is stated to cover 32 languages. — [Qwen/Qwen3-VL-4B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct)
- An article summarising practitioner feedback says Gemma 4 is noticeably better than Gemma 3 at Danish (also Dutch, French, Italian) grammar, vocabulary and fluency — but it gives no scores, does not mention Swedish, and notes that Google has published no multilingual Gemma 3 vs 4 benchmark. — [aiproductivity.ai](https://aiproductivity.ai/news/gemma-4-european-language-improvements-2026/)
- Language mixing is a documented side effect on Qwen3.5-2B when presence_penalty is raised. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B)
- Google ML Kit text recognition v2 ships per-script recognisers (Latin, Chinese, Devanagari, Japanese, Korean); Danish and Swedish fall under the Latin-script recogniser, though the page read does not list individual languages. — [ML Kit text recognition v2 (Android)](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)

### Inferences
- Community Danish fine-tunes of exactly these small models appeared in search results (repo names "gemma-4-E2B-it-danish" and "Qwen3.5-2B-da-sft"), which suggests the 2B-class base models are seen as needing help for Danish. This is inferred from repo titles only.
- Since listing text is the least OCR-critical step, a practical design is to keep the on-device model's Danish/Swedish output short and templated (JSON fields), and to prefer the larger tier (E4B / Qwen3.5-4B or above) when Nordic-language fluency matters.
- The model must also not "translate" the model number or brand; keeping OCR text as verbatim input fields in the prompt reduces that risk.

### Gaps
- No EuroEval (formerly ScandEval) Danish/Swedish scores for Gemma 4 E2B/E4B/12B or Qwen3.5 2B/4B/9B were retrieved (the leaderboard exists but was not read).
- No evidence on å/æ/ø/ä/ö OCR accuracy of the VLMs specifically.
- Swedish quality: no source at all, anecdotal or otherwise.

## 4. Android runtimes with image input in Nov 2026 (formats, model availability, GPU, speed on Snapdragon 8 Gen 3, maturity)

### Takeaway
Google's LiteRT-LM is the most complete official Android path (stable Kotlin API, GPU/NPU, vision+audio), but in its official model hub only Gemma has vision — there is no Qwen3.5 or Qwen3-VL vision model in .litertlm format. Qwen3.5 vision on Android means llama.cpp (GGUF + mmproj, OpenCL on Adreno) or Alibaba's MNN. No measured image-input speed for Snapdragon 8 Gen 3 / S24 Ultra was found for any runtime.

### Cited Findings

LiteRT-LM (Google)
- Latest release seen: v0.16.0. Apache-2.0. Kotlin, C++ and Python APIs are labelled stable; Swift and JavaScript are early preview; the project calls itself production-ready and lists vision and audio input plus GPU and NPU acceleration. — [google-ai-edge/LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM)
- Vision-capable .litertlm models published officially: Gemma 4 E2B, E4B (multi-modality collection) and 12B; Gemma 3n E2B/E4B; plus FastVLM-0.5B in the Qualcomm collection. — [litert-community collections](https://huggingface.co/litert-community/collections)
- Qwen models in litert-community are text or speech only (Qwen2.5-0.5B/1.5B-Instruct, Qwen3-0.6B, Qwen3-4B, Qwen3-ASR-0.6B, Qwen3-TTS); no Qwen3.5 and no Qwen3-VL vision model is listed, and SmolVLM is absent. — [litert-community collections](https://huggingface.co/litert-community/collections)
- Google's published speeds on a Galaxy S26 Ultra (text benchmark: 1024 prefill tokens, 256 decode tokens, 2048 context; load time excluded): E2B GPU 3808 tok/s prefill, 52 tok/s decode, 0.3 s to first token; E2B CPU 557 / 47 / 1.8 s. E4B GPU 1293 / 22 / 0.8 s; E4B CPU 195 / 18 / 5.3 s. — [LiteRT-LM Gemma 4 page](https://developers.google.com/edge/litert-lm/models/gemma-4); [litert-community/gemma-4-E4B-it-litert-lm](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)
- With speculative decoding (MTP drafter) the E4B reaches roughly 46–49 tok/s decode on the S26 Ultra GPU for some task types, versus ~22 baseline; files downloaded before 5 May 2026 must be re-downloaded to get this. — [litert-community/gemma-4-E4B-it-litert-lm](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)
- Third-party-quoted E2B figures (Beebom, Apr 2026, via a secondary guide): S26 Ultra GPU 48.55 tok/s and 0.13 s TTFT; Pixel 10 Pro Fold (Tensor G5, CPU only) 10.42 tok/s and 1.65 s; Vivo X300 Pro (Dimensity 9500 GPU) 16.45 tok/s. The same guide lists the S24 Ultra only as a supported device, without numbers, and cites unsourced estimates of a 30–50% decode slowdown under sustained thermal load. — [Codersera AI Edge Gallery guide](https://codersera.com/blog/install-google-ai-edge-gallery-to-run-ai-models-on-your-phone/amp/)
- Google's model card for the .litertlm notes that on supported phones Gemma 4 is also reachable through Android AICore as Gemini Nano and recommends that route for production. — [litert-community/gemma-4-E4B-it-litert-lm](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)

Android AICore / ML Kit GenAI (system-provided Gemma 4 / Gemini Nano 4)
- Announced 2 Apr 2026 as a Developer Preview: E2B ("fast", described as 3x faster than E4B) and E4B ("full"), opt-in, on AICore-enabled devices; other AICore devices initially fall back to a CPU path Google calls unrepresentative. Gemini Nano 4 devices were expected "later this year". The post's only Prompt API sample is text-only. — [Android Developers Blog](https://developer.android.com/blog/posts/announcing-gemma-4-in-the-ai-core-developer-preview)

llama.cpp (GGUF + mmproj via libmtmd)
- The releases page shows v1.0.0 as the latest stable release (13 Nov) with prebuilt Android arm64 tarballs: one CPU-only and one "Snapdragon" build covering CPU, Adreno GPU and Hexagon NPU. — [llama.cpp releases](https://github.com/ggml-org/llama.cpp/releases)
- The OpenCL backend is verified on Adreno 750 (Snapdragon 8 Gen 3), Adreno 830 (8 Elite), Adreno 840 (8 Elite Gen 5) and others; older Adreno 6xx phone GPUs are likely unsupported. Supported quantisations include Q4_0, Q4_1, Q4_K, Q5_K, Q6_K, Q8_0 and IQ4_NL. The document gives no performance numbers and does not mention vision/mmproj. — [llama.cpp OPENCL.md](https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/OPENCL.md)
- Image, audio and video input go through libmtmd; Gemma 4 E2B/E4B/26B/31B are in the official pre-quantised vision list (E2B/E4B also for mixed audio+vision); the projector is offloaded to GPU by default (--no-mmproj-offload to disable). Qwen3.5, Qwen3-VL, MiniCPM-V and LFM2-VL are not in the docs' list. — [llama.cpp multimodal docs](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md)
- Qwen's own card states quantised versions can be used in llama.cpp, Ollama and LM Studio, and community GGUF repos ship matching mmproj files. — [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B); [unsloth/Qwen3.5-4B-GGUF](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/main)
- OCR-specialist GGUFs (GLM-OCR, PaddleOCR-VL) need their own prompt/input structure per the llama.cpp docs. — [llama.cpp multimodal docs](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md)

llama.rn (React Native binding to llama.cpp)
- MIT-licensed; vision/audio through `initMultimodal({ path, use_gpu })` with an mmproj file; OpenCL GPU acceleration tested on Adreno 700+ but limited to Q4_0 and Q6_K weights; Hexagon NPU support is experimental (Snapdragon 8 Gen 1+); Android ABIs arm64-v8a and x86_64; v0.10+ requires React Native's New Architecture; multimodal contexts need `ctx_shift: false` and extra memory; session save/restore is limited with OpenCL. — [mybigday/llama.rn](https://github.com/mybigday/llama.rn)

Rough llama.cpp phone speeds (text only, low reliability)
- A vendor blog (Apr 2026, updated 13 Aug 2026) gives ranges for Snapdragon 8 Gen 3 with Q4_K_M GGUF at 2048 context: ~3B models 15–22 tok/s on CPU and 20–28 tok/s with GPU; ~1B models 30–40 / 40–50 tok/s. No test devices, run counts, time-to-first-token or image numbers are given. — [Ertas AI blog](https://www.ertas.ai/blog/llm-android-benchmarks-snapdragon-tensor)

MNN (Alibaba)
- MNN 3.6.1 (22 Jul 2026), Apache-2.0. Changelog: Qwen3.5 series supported since 5 Mar 2026, Qwen3-VL since 16 Oct 2025; its Android app does image-to-text and audio-to-text; mobile GPU via OpenCL/Vulkan; 3.6.1 adds a Qualcomm Hexagon backend. The README gives no tokens/s figures. — [alibaba/MNN](https://github.com/alibaba/MNN)

Qualcomm AI Hub (GenieX / QAIRT NPU path)
- Gemma 4 E4B is offered with image input for Snapdragon 8 Gen 1/2/3, 8 Elite for Galaxy and X Elite via GenieX on QAIRT (min. QNN SDK 2.45.0), Apache-2.0 model plus Qualcomm's generative-AI terms; no speed or memory values are shown, and the page also carries a contradictory "not supported on any chipset" line. — [Qualcomm AI Hub: Gemma 4 E4B](https://aihub.qualcomm.com/models/gemma_4_e4b_it)
- Qwen3.5-2B is listed (tagged "vlm") for 8 Elite-class Galaxy chipsets and Snapdragon X Elite — Snapdragon 8 Gen 3 is not in its list — again without performance figures. — [Qualcomm AI Hub: Qwen3.5-2B](https://aihub.qualcomm.com/models/qwen3_5_2b)

### Inferences
- No S24 Ultra / Snapdragon 8 Gen 3 measurement exists in the sources read. The S26 Ultra (8 Elite Gen 5) figures are two SoC generations newer; expect the S24 Ultra to be clearly slower, plausibly around half for E4B on GPU. This is an estimate, not a measurement, and must be benchmarked on the actual phone.
- Image latency is not covered by Google's text benchmark. As a rough guide only: an OCR-grade image at Gemma's 560–1120 visual-token budget adds that many prefill tokens plus vision-encoder time; on the S26 Ultra GPU that is under a second of prefill for E4B at 1293 tok/s, but several seconds on CPU at 195 tok/s. A 150-token JSON listing at 18–22 tok/s takes ~7–8 s on E4B, ~3 s on E2B at ~50 tok/s.
- Maturity ranking for shipping an Android APK with vision today: (1) LiteRT-LM + Gemma 4 .litertlm (official files, stable Kotlin API, GPU numbers published); (2) llama.cpp/llama.rn + GGUF (widest model choice incl. Qwen3.5, but Adreno OpenCL has quantisation limits and multimodal caveats); (3) MNN (official Qwen3.5 support, but no numbers found and docs mainly Chinese-ecosystem); (4) AICore/Gemini Nano 4 (zero download, but preview status and device-dependent, so unsuitable as the only path); (5) Qualcomm GenieX (fast NPU path but per-chipset builds and extra Qualcomm terms).
- A 6 GB-RAM phone realistically takes only the E2B-class (≈2.6 GB file, ~3.2 GB free RAM needed) or Qwen3.5-2B; E4B / Qwen3.5-4B is for 8–12 GB phones such as the S24 Ultra.

### Gaps
- No measured tokens/s, time-to-first-token or image-encode time on Snapdragon 8 Gen 3 / Galaxy S24 Ultra for Gemma 4 or Qwen3.5 in any runtime.
- No published image-input latency (time-to-first-token with an image) for LiteRT-LM, llama.cpp or MNN on any phone.
- Whether llama.cpp's OpenCL backend accelerates the vision projector (mmproj/CLIP) on Adreno is not documented in the pages read.
- ExecuTorch and MLC LLM were not researched (no data collected) — status of their vision support in Nov 2026 is unknown here.
- Whether the ML Kit GenAI Prompt API accepts image input with Gemma 4 / Gemini Nano 4, and which phones (incl. S24 Ultra) are AICore-enabled for it, was not confirmed.
- Where Alibaba hosts pre-converted Qwen3.5 MNN vision models and their sizes was not verified.
- Release date of LiteRT-LM v0.16.0 not shown.

## 5. Windows runtimes that can be bundled in an installer/EXE (no separate install by the user)

### Takeaway
llama.cpp's `llama-server` is the most practical thing to ship: official prebuilt Windows zips for CPU, Vulkan and CUDA, an OpenAI-compatible local API and built-in image input via mmproj. Ollama may legally be embedded too (MIT, and its docs offer a standalone zip for that purpose) but is heavier; LM Studio's terms forbid redistribution.

### Cited Findings

llama.cpp
- Prebuilt Windows binaries in the current builds: x64 CPU, x64 Vulkan, x64 CUDA 12.4 and CUDA 13.5 (CUDA DLLs as separate downloads), x64 OpenVINO, SYCL and ROCm, plus arm64 CPU/Vulkan/OpenCL-Adreno. v1.0.0 is marked latest (13 Nov). — [llama.cpp releases](https://github.com/ggml-org/llama.cpp/releases)
- `llama-server -m model.gguf --mmproj mmproj.gguf` serves an OpenAI-compatible `/chat/completions` endpoint with image input; the projector goes to the GPU by default; some vision models need a larger context (e.g. `-c 8192`). — [llama.cpp multimodal docs](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md)

Ollama
- MIT-licensed. — [ollama/ollama](https://github.com/ollama/ollama)
- The Windows docs describe a standalone `ollama-windows-amd64.zip` (CLI plus Nvidia GPU libraries) explicitly intended for embedding Ollama in existing applications or running `ollama serve` as a service; AMD needs an extra ROCm zip. Requirements: Windows 10 22H2+, Nvidia driver 551.61+; no admin rights; the binary install needs at least 4 GB; models default to `%HOMEPATH%\.ollama` (relocatable via `OLLAMA_MODELS`). — [Ollama Windows docs](https://docs.ollama.com/windows)
- MiniCPM-V 4.6 and GLM-OCR both list Ollama as a supported runtime. — [OpenBMB/MiniCPM-V GitHub](https://github.com/openbmb/MiniCPM-V); [zai-org/GLM-OCR](https://huggingface.co/zai-org/GLM-OCR)

LM Studio
- The app terms (dated 23 Aug 2026) grant a non-transferable licence for personal/internal business use and prohibit distributing, sublicensing or transferring the software to third parties, or integrating it other than via published interfaces. — [LM Studio app terms](https://lmstudio.ai/app-terms)

LiteRT-LM on desktop
- Native Windows CPU and GPU backends arrived in v0.11, with "full" CPU/GPU support on Windows, Linux and macOS from v0.12. — [google-ai-edge/LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM)
- Google's Windows numbers (Intel Lunar Lake laptop, text benchmark): E2B 48 tok/s decode on GPU (0.3 s TTFT) and 30 tok/s on CPU (2.4 s TTFT); E4B 25 tok/s on GPU (0.9 s) and 17 tok/s on CPU (6.0 s). Peak CPU memory: E2B ≈3.5 GB, E4B 9.4 GB (CPU) / 7.1 GB (GPU). — [LiteRT-LM Gemma 4 page](https://developers.google.com/edge/litert-lm/models/gemma-4)
- For reference, on an RTX 4090 under Linux LiteRT-LM reports E4B at 91 tok/s decode and 7260 tok/s prefill. — [litert-community/gemma-4-E4B-it-litert-lm](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)

ONNX Runtime GenAI
- MIT-licensed; supports Windows and Android with CPU, DirectML, CUDA, TensorRT-RTX, OpenVINO, QNN and WebGPU providers; model families with vision include Phi and Qwen, while "multi-modal models" in general still appear on the roadmap; the stable version referenced is v0.11.5 and the Python sample still installs with `--pre`. It underlies Foundry Local and Windows ML. — [microsoft/onnxruntime-genai](https://github.com/microsoft/onnxruntime-genai)

### Inferences
- Recommended to ship: `llama-server.exe` as a hidden child process on localhost. Bundle the Vulkan x64 build as the universal default (covers Nvidia, AMD and Intel GPUs and falls back to CPU), optionally the CUDA build for Nvidia cards. The same GGUF + mmproj files serve both PC tiers, and the same family (Qwen3.5) can run on the phone via llama.cpp, so prompts and behaviour stay consistent.
- Ollama is the fallback choice: legally fine and designed for embedding, but adds ≥4 GB of runtime, its own model store/format and a background service to manage — more moving parts inside an installer than a single llama-server binary.
- LM Studio cannot be bundled; it can only be something the user installs separately.
- LiteRT-LM on Windows is viable for Gemma 4 E2B on low-end laptops (≈3.5 GB peak) but its E4B memory peak (9.4 GB CPU) exceeds an 8 GB machine; Google's published Windows GPU numbers are for Intel integrated graphics only, with no Nvidia-on-Windows data.
- ONNX Runtime GenAI is the most Windows-native (DirectML) but its vision-model support is narrower and less settled than llama.cpp's; it is not the lowest-risk option for this task.
- Tier mapping (from the file sizes in section 1): CPU-only / 8 GB RAM → Qwen3.5-4B Q4_K_M (≈3.4 GB with projector), stepping down to Qwen3.5-2B (≈1.95 GB) on weak machines; 8–12 GB VRAM → Qwen3.5-9B at Q5_K_M/Q6_K (≈7.5–8.4 GB) or Gemma 4 12B at Q4_K_M/Q5_K_M (≈7.3–8.6 GB).

### Gaps
- llama.cpp's own licence (MIT) was not confirmed on a page read in this session — check the repo's LICENSE file before shipping. The year of the v1.0.0 release entry was not displayed (shown as "13 Nov").
- Zip sizes of the llama.cpp Windows builds and CUDA runtime DLLs were not shown.
- No measured tokens/s for Qwen3.5-4B on a CPU-only 8 GB laptop or for Qwen3.5-9B / Gemma 4 12B on an RTX 3060 was found.
- Ollama's current release number and whether its vision pipeline supports Qwen3.5/Gemma 4 images identically to llama.cpp were not verified.
- Whether LiteRT-LM's Windows GPU backend works on Nvidia/AMD discrete cards (and through which API) is not stated in the pages read.

## 6. Licences: can a commercial paid app redistribute or download each model and runtime?

### Takeaway
The main candidates are now all permissive: Gemma 4 and Qwen3.5 are Apache-2.0, and llama.cpp-family, LiteRT-LM, MNN, Ollama and ONNX Runtime GenAI are MIT/Apache. The exceptions to watch are LM Studio (no redistribution), Liquid's LFM models (revenue cap), Qualcomm AI Hub builds (extra terms) and older Gemma generations.

### Cited Findings
- Gemma 4: Apache 2.0 per the model card; the Hugging Face .litertlm repo confirms Apache 2.0 and is not gated. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4); [litert-community/gemma-4-E4B-it-litert-lm](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)
- Qwen3.5-2B / 4B: Apache-2.0. — [Qwen/Qwen3.5-2B](https://huggingface.co/Qwen/Qwen3.5-2B); [Qwen/Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B)
- Qwen3-VL-4B: Apache-2.0. — [Qwen/Qwen3-VL-4B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct)
- MiniCPM-V: the GitHub repository is Apache-2.0. — [OpenBMB/MiniCPM-V GitHub](https://github.com/openbmb/MiniCPM-V)
- GLM-OCR: MIT, with the bundled PP-DocLayoutV3 under Apache-2.0 (both must be complied with). — [zai-org/GLM-OCR](https://huggingface.co/zai-org/GLM-OCR)
- Liquid AI models: commercial use free only below USD 10M annual revenue; redistribution allowed with licence copy and notices; licence terminates on breach. — [Liquid AI model licence](https://docs.liquid.ai/lfm/help/model-license)
- LiteRT-LM: Apache-2.0. — [google-ai-edge/LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM)
- MNN: Apache 2.0. — [alibaba/MNN](https://github.com/alibaba/MNN)
- llama.rn: MIT. — [mybigday/llama.rn](https://github.com/mybigday/llama.rn)
- Ollama: MIT, with an officially documented standalone zip for embedding in applications. — [ollama/ollama](https://github.com/ollama/ollama); [Ollama Windows docs](https://docs.ollama.com/windows)
- ONNX Runtime GenAI: MIT. — [microsoft/onnxruntime-genai](https://github.com/microsoft/onnxruntime-genai)
- LM Studio: redistribution/transfer to third parties prohibited. — [LM Studio app terms](https://lmstudio.ai/app-terms)
- Qualcomm AI Hub model builds (Gemma 4 E4B, Qwen3.5-2B) keep the Apache-2.0 model licence but add Qualcomm's "Generative AI usage and limitations" terms. — [Qualcomm AI Hub: Gemma 4 E4B](https://aihub.qualcomm.com/models/gemma_4_e4b_it); [Qualcomm AI Hub: Qwen3.5-2B](https://aihub.qualcomm.com/models/qwen3_5_2b)

### Inferences
- Under Apache-2.0, a paid app may bundle the weights or download them on first run, including from its own server; the obligations are to include the licence text and notices (and state changes if files are modified). Downloading on first launch from Hugging Face is the usual pattern and keeps the APK/installer small, but then the "fully offline" promise only holds after that first download.
- Gemma 4 moving to Apache 2.0 removes the earlier Gemma Terms of Use / prohibited-use-policy pass-through that applied to Gemma 3 and 3n — one more reason to prefer Gemma 4 over Gemma 3n in a commercial product.
- Community GGUF conversions (e.g. unsloth) inherit the base model's licence, but each repo's licence tag should be checked; converting from the official weights yourself removes that dependency.
- Selling the app for ~50 DKK does not trigger any restriction for the Apache/MIT components. LFM models would be allowed for a small company under the USD 10M cap but add a compliance condition the others do not have.

### Gaps
- Gemma 3n's licence (Gemma Terms of Use) was not re-verified on an official page in this session.
- The licence of the MiniCPM-V 4.6 weights on Hugging Face (as opposed to the GitHub repo) was not checked; earlier MiniCPM generations had separate model-licence terms, so verify before shipping.
- llama.cpp LICENSE (MIT) not confirmed on a page read here.
- Google ML Kit Terms of Service and PaddleOCR / PP-OCRv6 licence text were not read (the PP-OCRv6 article only says "open-weight").
- Whether Liquid's licence page covers LFM2-VL / LFM2.5-VL specifically is not stated on the page.
- This is not legal advice; licence texts themselves were not reviewed line by line.

## 7. Is a hybrid worth it — dedicated OCR engine for the label text, VLM for recognition and the listing?

### Takeaway
Yes. The independent evidence says classic OCR engines transcribe most faithfully and general VLMs are the most likely to "fix" short code-like strings, so the model number should come from an OCR engine (ML Kit on Android is ~4 MB and real-time) and be handed to the VLM as text, with the VLM doing brand/product recognition and the Danish/English/Swedish JSON listing.

### Cited Findings
- Under text perturbation, traditional OCR pipelines degraded by under 0.8 WER points versus up to 6.9 for general-purpose VLMs and 0.1–3.4 for OCR-specialised VLMs; short 4–6 character words were rewritten up to 10% of the time by VLMs. — [arXiv 2607.21617](https://arxiv.org/abs/2607.21617)
- Google ML Kit text recognition v2 on Android: bundled model adds about 4 MB per script per architecture (available immediately, statically linked) or ~260 KB when using the Google Play services-delivered model; Latin recognition is described as real-time on most devices; output is a block → line → element → symbol hierarchy with bounding boxes and corner points (confidence and rotation attributes are mentioned); each character should be at least 16x16 px, with no accuracy gain beyond 24x24 px. Artifacts: `com.google.mlkit:text-recognition:16.0.1` (bundled) and `play-services-mlkit-text-recognition:19.0.2` (unbundled). — [ML Kit text recognition v2 (Android)](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)
- PP-OCRv6 offers 1.5M / 7.7M / 34.5M-parameter pipelines for ~50 languages; the tiny model is reported as 6.1x faster than PP-OCRv5 mobile on an Apple M4, and the medium model is claimed to out-read Qwen3-VL-235B by 8.3 points on the vendor's own benchmark. — [AI Weekly on PP-OCRv6](https://aiweekly.co/alerts/paddlepaddles-pp-ocrv6-beats-billion-scale-vlms-at-ocr)
- GLM-OCR (0.9B) is document-oriented, requires fixed prompts, and reports 0.67 images/s (hardware unstated). — [zai-org/GLM-OCR](https://huggingface.co/zai-org/GLM-OCR)
- Even within the VLM, Google recommends raising the visual-token budget (280–1120) when the task is OCR. — [Gemma 4 model card](https://ai.google.dev/gemma/docs/core/model_card_4)
- llama.cpp notes that OCR-specialist models need their own prompt and input structure, i.e. they are not drop-in replacements for a general VLM. — [llama.cpp multimodal docs](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md)

### Inferences
- Suggested pipeline: (1) OCR engine reads all text with boxes; (2) regex/heuristics pick model-number candidates; (3) VLM receives the photo plus the OCR text as trusted fields and is told to copy the model number verbatim, then returns brand, product type and the listing as JSON; (4) the app checks that the model number in the JSON is character-identical to an OCR token, otherwise flags it for the user. This turns the VLM's known weakness into a verifiable step.
- With OCR text supplied, the VLM no longer needs a high visual-token budget or a 4B+ model just to read small print, so a smaller/faster model (Gemma 4 E2B or Qwen3.5-2B) becomes more acceptable on 6–8 GB phones.
- On Android, ML Kit (bundled variant) is the obvious engine: tiny, offline once bundled, Latin script covers Danish/Swedish characters. On Windows there is no ML Kit; PP-OCRv6 (small/medium) is the candidate, pending verification of its licence and Windows/ONNX packaging.
- A second small VLM such as GLM-OCR is a poor fit as the OCR stage here: it is ~0.9B parameters, document-focused and needs fixed prompts — more weight and risk than a 4 MB classic engine for reading a nameplate.
- Default picks implied by the evidence: Android → Gemma 4 E2B (.litertlm, 2.58 GB) for 6–8 GB phones and Gemma 4 E4B (3.65 GB) for 12 GB phones such as the S24 Ultra, in LiteRT-LM with ML Kit OCR in front; alternative if Qwen is preferred for cross-platform consistency → Qwen3.5-2B/4B GGUF via llama.cpp. Windows → bundled llama-server with Qwen3.5-4B (CPU tier) and Qwen3.5-9B or Gemma 4 12B (8–12 GB VRAM tier), with PP-OCRv6 in front. These are recommendations derived from the findings, not benchmark-proven rankings; a test on 30–50 real nameplate photos should confirm the choice.

### Gaps
- No head-to-head test of "ML Kit + small VLM" vs "VLM alone" on product labels was found.
- ML Kit accuracy on curved, embossed, low-contrast or dot-matrix nameplates is not documented; ML Kit is strongest on printed, reasonably flat text.
- PP-OCRv6 deployment formats for Windows/Android (ONNX, Paddle Lite), file sizes in MB, Danish/Swedish character support and licence were not confirmed.
- Windows' built-in OCR API as an alternative engine was not researched.
- Whether ML Kit's bundled recogniser works on devices without Google Play services was not confirmed on the page read.
