# Bring-your-own-AI for a third-party consumer app (Android APK + Windows desktop): providers, authentication, and what is allowed — state as of 16 November 2026

Notes on method, so the writer can weigh each line:
- "Live test 2026-11-16" means I ran the request myself on that date (CORS preflight with `Origin: https://example.com`, or an unauthenticated GET). The test went through an outbound proxy, and a 200 on OPTIONS only proves that the host and path answer; it does not prove the path is a working chat endpoint.
- OpenAI's own help article "Using your ChatGPT plan in other apps and sites" (help.openai.com article 20001542) exists but could not be fetched (client error). Statements about it come from secondary coverage and are marked as such.
- Model names such as "GPT 6 Luna", "Claude Sonnet 5.5", "Gemini 4 Argon" are reproduced as they appeared on the fetched pages.

## 1. Which providers do popular bring-your-own-key apps list (the "standard set")?

### Takeaway
The lists I could verify (Cline, OpenCode, LibreChat) overlap on a clear core: OpenAI, Anthropic, Google Gemini, OpenRouter, AWS Bedrock, DeepSeek, plus a generic "OpenAI Compatible / custom base URL" entry and local servers (Ollama, LM Studio). Provider lists for Roo Code, Kilo Code, Open WebUI, Cherry Studio, Jan, Msty and Chatbox were not fetched and are a gap.

### Cited Findings
- Cline's documentation index has dedicated provider pages for: Alibaba Qwen, Anthropic / Claude Code, AWS Bedrock (three auth variants: "API Key (Simple Setup)", IAM credentials, CLI profile/SSO), DeepSeek, Google Gemini, MiniMax, OpenAI (Codex), OpenAI Compatible, OpenRouter, Poolside, Z AI (Zhipu), and a catch-all page "Other 30+ Providers". — [Cline docs index](https://docs.cline.bot/llms.txt)
- Cline describes its OpenAI page as covering setup "with API key or OpenAI Codex OAuth", and its Anthropic page as covering "API keys or Claude Code subscription". — [Cline docs index](https://docs.cline.bot/llms.txt)
- OpenCode's provider directory names 51 providers: 302.AI, Amazon Bedrock, Anthropic, Atomic Chat, Azure OpenAI, Azure Cognitive Services, Baseten, Cerebras, Cloudflare AI Gateway, Cloudflare Workers AI, Cortecs, DeepSeek, Deep Infra, DigitalOcean, Eden AI, FrogBot, Fireworks AI, GitLab Duo, GitHub Copilot, GMI Cloud, Google Vertex AI, Groq, Hugging Face, Helicone, llama.cpp, IO.NET, LM Studio, Moonshot AI, MiniMax, Modal, NVIDIA, Nebius Token Factory, Ollama, Ollama Cloud, OpenAI, OpenCode Models, OpenRouter, LLM Gateway, Poolside, SAP AI Core, STACKIT, OVHcloud AI Endpoints, Scaleway, SCX.ai, Snowflake Cortex, Together AI, Venice AI, Vercel AI Gateway, xAI, Z.AI, ZenMux. — [OpenCode providers docs](https://opencode.ai/v1/docs/providers)
- For anything not in its directory, OpenCode offers an "Other" entry: the user supplies a provider ID and key, and the config sets `options.baseURL` with the `@ai-sdk/openai-compatible` package for `/v1/chat/completions` (or `@ai-sdk/openai` for `/v1/responses`). — [OpenCode providers docs](https://opencode.ai/v1/docs/providers)
- LibreChat ships five pre-configured endpoints (AWS Bedrock, Anthropic, OpenAI, Google, OpenAI Assistants) and documents Ollama, Mistral AI and OpenRouter as examples of "custom endpoints" defined in `librechat.yaml`, saying the file supports many other third-party services. — [LibreChat pre-configured AI docs](https://www.librechat.ai/docs/configuration/pre_configured_ai)
- Kilo Code appears in OpenAI's directory of apps approved to spend a user's ChatGPT plan allowance (see section 3). — [mixed-news, 2-3 Oct 2026](https://mixed-news.com/en/?p=34959)

### Inferences
- A sensible provider picker for a consumer app, derived from the overlap above: (a) first-class entries for OpenAI, Anthropic, Google Gemini, OpenRouter; (b) a second tier of OpenAI-compatible hosts that differ only by base URL (xAI, Mistral, Groq, DeepSeek, Together, Fireworks, Cerebras, Perplexity, Hugging Face router, NVIDIA, OpenCode); (c) a "Custom OpenAI-compatible" entry with free-text base URL + key + model ID; (d) local servers (Ollama, LM Studio, llama.cpp) which are the same custom entry with a localhost URL preset. Azure OpenAI and AWS Bedrock are enterprise-oriented and need extra fields (resource/deployment, region/IAM), so they are optional for a consumer sales app.
- Because nearly every second-tier provider speaks the same `/chat/completions` dialect, one HTTP client plus a table of presets covers most of the picker; only Anthropic-native and Gemini-native need their own adapters, and both also offer an OpenAI-compatible route (section 2).

### Gaps
- Not verified in this session: the current provider lists of Roo Code, Kilo Code, Open WebUI, LibreChat's full custom-endpoint list, Cherry Studio, Jan, Msty, Chatbox. The "standard set" above therefore rests on three apps plus general knowledge.
- Cline's "Other 30+ Providers" page content was not opened, so the individual names behind it are unconfirmed.

## 2. Per provider: base URL, auth header, OpenAI-compatible chat/completions with image input, model-list endpoint, browser CORS

### Takeaway
Almost every provider in the set answers on an OpenAI-style `/chat/completions` path with `Authorization: Bearer <key>`; Anthropic and Gemini each publish an official OpenAI-compatible base URL that accepts `image_url` parts. Browser CORS is open on most hosts (Anthropic only with an explicit opt-in header, NVIDIA not at all in my test), but CORS only matters if requests are made from a WebView/Electron renderer/Tauri webview rather than native code.

### Cited Findings

Verified table (documentation or live test 2026-11-16):

| Provider | Base URL (chat path tested) | Auth | OpenAI-compatible + image input | List models | CORS preflight result (live test 2026-11-16) |
|---|---|---|---|---|---|
| OpenAI | `https://api.openai.com/v1` (`/chat/completions`) | not re-verified this session | native format | not re-verified | 200, `access-control-allow-origin` echoes the caller's origin |
| Anthropic (native) | `https://api.anthropic.com/v1/messages` | `x-api-key` + `anthropic-version` (a bad key returns 401 "invalid x-api-key") | native Messages format, not OpenAI format | not verified | Fails (HTTP 400, no allow-origin) unless the preflight asks for `anthropic-dangerous-direct-browser-access`; with it: 200 and `allow-origin: *` |
| Anthropic (OpenAI-compat layer) | `https://api.anthropic.com/v1/` | Claude API key passed as the OpenAI key | `image_url` content parts supported, `detail` ignored; docs do not say whether base64 data URIs are accepted | not documented on that page | same host behaviour as above |
| Google Gemini (OpenAI-compat) | `https://generativelanguage.googleapis.com/v1beta/openai/` | `Authorization: Bearer <GEMINI_API_KEY>` | yes; images as `image_url` with `data:image/jpeg;base64,...` | `GET .../v1beta/openai/models` | 200 with origin echoed when requesting `authorization, content-type, x-goog-api-key` |
| OpenRouter | `https://openrouter.ai/api/v1` | Bearer | yes; per-model `input_modalities` lists `image` | `GET /api/v1/models`, public, no key needed (468 models returned) | 204, `allow-origin: *` |
| xAI | `https://api.x.ai/v1` | not re-verified | not re-verified | not re-verified | 200, `allow-origin: *`, `allow-headers: *` |
| Mistral | `https://api.mistral.ai/v1` | not re-verified | not re-verified | not re-verified | 200, `allow-origin: *` (headers: Authorization, Content-Type, ...) |
| Groq | `https://api.groq.com/openai/v1` | not re-verified | not re-verified | not re-verified | 204, `allow-origin: *` |
| DeepSeek | `https://api.deepseek.com` | not re-verified | not re-verified | not re-verified | 200, origin echoed |
| Together | `https://api.together.xyz/v1` | not re-verified | not re-verified | not re-verified | 200, `allow-origin: *` |
| Fireworks | `https://api.fireworks.ai/inference/v1` | not re-verified | not re-verified | not re-verified | 200, `allow-origin: *` when only `Authorization, Content-Type` are requested (no CORS headers when extra headers were requested) |
| Cerebras | `https://api.cerebras.ai/v1` | not re-verified | not re-verified | not re-verified | 200, `allow-origin: *` |
| Perplexity | `https://api.perplexity.ai` | not re-verified | not re-verified | not re-verified | 204, `allow-origin: *` |
| Hugging Face router | `https://router.huggingface.co/v1` | not re-verified | not re-verified | not re-verified | 200, `allow-origin: *` |
| NVIDIA NIM | `https://integrate.api.nvidia.com/v1` | not re-verified | not re-verified | not re-verified | 200 but no CORS headers at all (browser calls would be blocked) |
| OpenCode (Console) | `https://opencode.ai/inference/openai/v1` | `Authorization: Bearer` | chat-completions dialect; images as `image_url` parts | `GET https://opencode.ai/inference/v1/models`, public, `allow-origin: *` | OPTIONS on the chat path returned 404 (unclear) |

Sources for the table rows:
- Anthropic OpenAI-SDK compatibility: base URL `https://api.anthropic.com/v1/`, `image_url` support, ignored fields, `n` must be 1, no prompt caching, and Anthropic's own statement that the layer is "primarily intended to test and compare model capabilities" rather than a production path. — [Claude API docs: OpenAI SDK compatibility](https://platform.claude.com/docs/en/api/openai-sdk)
- Gemini OpenAI compatibility: base URL, Bearer auth, base64 `image_url` example, models endpoint; Google labels the feature as still in beta (page last updated 2026-10-28 UTC). — [Gemini API docs: OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai)
- OpenRouter model list (count, modalities) — live GET, 2026-11-16. — [OpenRouter models API](https://openrouter.ai/api/v1/models)
- OpenCode base URLs, Bearer auth, `image_url` parts, models endpoint. — [OpenCode docs (served at /docs/zen)](https://opencode.ai/docs/zen); model list live GET — [OpenCode models endpoint](https://opencode.ai/inference/v1/models)
- Anthropic CORS behaviour: live preflight and POST tests against [api.anthropic.com/v1/messages](https://api.anthropic.com/v1/messages) on 2026-11-16 (400 without the opt-in header; 200 + `access-control-allow-origin: *` with `anthropic-dangerous-direct-browser-access` in the requested headers; POST with a fake key returned 401 with `allow-origin: *`).
- All other CORS cells: live OPTIONS preflights on 2026-11-16 against each host's chat path listed in the table (e.g. [api.x.ai](https://api.x.ai/v1/chat/completions), [api.mistral.ai](https://api.mistral.ai/v1/chat/completions), [api.groq.com](https://api.groq.com/openai/v1/chat/completions), [api.deepseek.com](https://api.deepseek.com/chat/completions), [api.together.xyz](https://api.together.xyz/v1/chat/completions), [api.fireworks.ai](https://api.fireworks.ai/inference/v1/chat/completions), [api.cerebras.ai](https://api.cerebras.ai/v1/chat/completions), [api.perplexity.ai](https://api.perplexity.ai/chat/completions), [router.huggingface.co](https://router.huggingface.co/v1/chat/completions), [integrate.api.nvidia.com](https://integrate.api.nvidia.com/v1/chat/completions), [api.openai.com](https://api.openai.com/v1/chat/completions)).
- AWS Bedrock can be configured in Cline with a plain API key ("API Key (Simple Setup)") as well as IAM credentials or an SSO CLI profile. — [Cline docs index](https://docs.cline.bot/llms.txt)

### Inferences
- A native Android app (OkHttp/Ktor) and a native Windows process (or Electron main process / Tauri Rust side) are not subject to CORS at all. CORS only bites if the HTTP call is made from web content (Android WebView, Electron renderer, Tauri webview). Routing calls through the native layer removes the problem for every provider, including NVIDIA and Anthropic.
- For Anthropic, a production app is better served by the native Messages API (`x-api-key`, `anthropic-version`) than by the compatibility layer, since Anthropic itself says the layer is not meant for long-term production use and drops features such as prompt caching.
- Gemini can be treated as "just another OpenAI-compatible base URL" for a vision + text use case, including base64 image data URIs.
- From general knowledge, NOT re-verified in this session (treat as defaults to confirm during implementation): Bearer auth and `GET /models` on OpenAI, xAI, Mistral, Groq, DeepSeek, Together, Fireworks, Cerebras; Azure OpenAI uses a per-resource URL (`https://<resource>.openai.azure.com/...`) with an `api-key` header and deployment names; Ollama serves an OpenAI-compatible API at `http://localhost:11434/v1` and LM Studio at `http://localhost:1234/v1` with no real key; on Android, "localhost" means the phone itself, so a local server on the PC must be reached via its LAN IP, and cleartext HTTP must be allowed in the network security config.

### Gaps
- Auth header, vision support and model-list endpoints for OpenAI, xAI, Mistral, Groq, DeepSeek, Together, Fireworks, Cerebras, Perplexity, NVIDIA, Hugging Face were not checked against their official docs in this session (only reachability and CORS were tested).
- Azure OpenAI, AWS Bedrock (beyond Cline's auth options), Ollama and LM Studio: no source fetched; details above are from memory.
- Whether Anthropic's compatibility layer accepts base64 data URIs in `image_url.url` is not stated on its page.
- OpenCode's chat-completions path answered 404 to an OPTIONS preflight; whether browser calls to it work is unclear.

## 3. "Codex" / ChatGPT subscription and Claude subscription in third-party apps

### Takeaway
Claude: not allowed — Anthropic's current legal page explicitly forbids third-party developers from offering Claude.ai login or routing requests through Free/Pro/Max credentials, and this has been technically enforced since January 2026; the only sanctioned route is the user's own Anthropic API key (or Bedrock/Vertex/Foundry). ChatGPT: since 29 September 2026 there is an official "Sign in with ChatGPT" programme that lets approved apps spend a Plus/Pro user's plan allowance, but commercial apps are in a limited partner trial and plan usage is open only to open-source integrations and selected clients; reusing the Codex client ID against ChatGPT's private backend is reported as prohibited.

### Cited Findings

Anthropic / Claude subscriptions
- Current wording on Anthropic's Claude Code legal page (fetched 2026-11-16): OAuth authentication "is intended exclusively for purchasers of Claude Free, Pro, Max, Team, and Enterprise subscription plans and is designed to support ordinary use of Claude Code and other native Anthropic applications." — [Claude Code docs: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- Same page, on developers: they "should use API key authentication through Claude Console or a supported cloud provider. Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, or Max plan credentials on behalf of their users." It adds that developers "may not collect, store, or intermediate Claude.ai credentials or session tokens". — [Claude Code docs: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- Same page: "Anthropic reserves the right to take measures to enforce these restrictions and may do so without prior notice." Customers managing their own API keys are explicitly not restricted, provided usage is billed to the key owner and not resold. — [Claude Code docs: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)
- February 2026 wording, as reported by The Register (20 Feb 2026): using OAuth tokens obtained through Claude Free, Pro or Max accounts "in any other product, tool, or service" is "not permitted and constitutes a violation of the Consumer Terms of Service"; The Register reported the Agent SDK was named as covered, and that automated access is allowed via an Anthropic API key (Consumer Terms section 3.7). — [The Register, 20 Feb 2026](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access)
- Enforcement, per The Register: accounts were banned for exploiting subscription pricing; an Anthropic engineer (Thariq Shihipar) said in January 2026 that steps had been taken against tools spoofing the Claude Code harness; OpenCode removed Claude Pro/Max support citing "anthropic legal requests". — [The Register, 20 Feb 2026](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access)
- Timeline from a secondary write-up dated 24 May 2026: 9 Jan 2026 server-side block of subscription OAuth tokens outside Claude Code/Claude.ai (error text: "This credential is only authorized for use with Claude Code and cannot be used for other API requests."), hitting OpenCode, Cline, Roo Code and OpenClaw; 17-20 Feb terms update; 19 Mar legal demands to OpenCode; 4 Apr formal statement that Pro/Max no longer cover third-party tools, with one-time transition credits ($100 Pro / $200 Max); 13 May announcement of monthly "Agent SDK credits" for programmatic use outside Claude Code ($20 Pro, $100 Max 5x, $200 Max 20x, metered at API list prices, effective 15 June 2026). — [falcao.org, 24 May 2026](https://falcao.org/posts/anthropic-claude-access-crackdown-ecosystem-fallout/)
- OpenCode's current docs confirm the outcome: Claude Pro/Max login is not offered, plugins for it exist but "Anthropic explicitly prohibits this", and bundled plugins were removed as of version 1.3.0; Anthropic is set up with a Console API key. — [OpenCode providers docs](https://opencode.ai/v1/docs/providers)
- Anthropic's legal page also notes that "Advertised usage limits for Pro and Max plans assume ordinary, individual usage of Claude Code and the Agent SDK." — [Claude Code docs: Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)

OpenAI / ChatGPT subscriptions ("Codex", "Sign in with ChatGPT")
- OpenAI's developer quickstart (fetched 2026-11-16) states that Sign in with ChatGPT is "currently available to selected commercial partners through a limited trial", that ChatGPT plan usage is open to all open-source partners and selected private clients, and that an app must be approved for plan usage before eligible requests can draw on a user's plan or credits. The open-source sign-in flow registers the client without a client secret or partner API key. — [OpenAI developers: Sign in with ChatGPT quickstart](https://developers.openai.com/siwc/quickstart.md)
- Same page: identity scopes (`openid profile email`) return an ID token and do not expose conversations or API resources; plan usage needs separate Responses API scopes that the user authorises; plan usage is for eligible ChatGPT Plus and Pro users. — [OpenAI developers: Sign in with ChatGPT quickstart](https://developers.openai.com/siwc/quickstart.md)
- Launch date and partners (secondary): plan-usage sharing started 29 Sept 2026 (DevDay). Plan-usage partners in OpenAI's directory: Amp Code, Conductor, Dactyl, Devin, Hermes Agent, Hyperagent, Kilo Code, Lovable (coming soon), Notion, Vercel, Vorflux, Warp; open-source integrations: OpenClaw, OpenCode, Pi, T3; sign-in only: Airtable, Canva, GitLab, HubSpot, Supabase. OpenAI is quoted calling it "a limited preview with participating integrations." — [mixed-news, 2-3 Oct 2026](https://mixed-news.com/en/?p=34959)
- User-side rules (secondary, quoting OpenAI): "Usage counts toward your existing plan allowance; connecting an app does not add more usage."; each app gets a user-set weekly cap that is "a cap, not a separate pool of usage"; purchased credits are off by default. — [mixed-news, 2-3 Oct 2026](https://mixed-news.com/en/?p=34959)
- Technical contract (secondary analysis dated 13 Oct 2026): quota scopes `offline_access resource.invoke chatgpt.tokens.use.direct` with resource `https://api.openai.com/v1`; requests go to `api.openai.com/v1/responses` with `store:false` and `stream:true`; access tokens last 1 hour, refresh tokens 30 days sliding; no `temperature`/`max_output_tokens`, no image generation, file uploads, audio/video input or hosted tools. The same analysis quotes OpenAI as saying that "directing requests to ChatGPT's private `backend-api` endpoints is strictly prohibited". — [yage.ai, 13 Oct 2026](https://yage.ai/share/chatgpt-subscription-oauth-en-20261013.html)
- Pre-launch grey zone (same secondary source): Roo Code reused the public Codex `client_id` and called the private `chatgpt.com/backend-api/codex/responses` endpoint; on 9 Feb 2026 an OpenAI maintainer commented on GitHub "speaking as an engineer rather than a lawyer", which the community read as tacit tolerance; the path was never formally supported. — [yage.ai, 13 Oct 2026](https://yage.ai/share/chatgpt-subscription-oauth-en-20261013.html)
- Cline offers an "OpenAI Codex" provider with a "Sign in with OpenAI" browser OAuth flow and no API key; the page says available models depend on the user's OpenAI plan and makes no claim of OpenAI approval. — [Cline docs: OpenAI Codex](https://docs.cline.bot/provider-config/openai-codex.md)
- OpenCode's docs tell users to pick "ChatGPT Plus/Pro" under OpenAI in `/connect`, which opens a browser login; GitHub Copilot login via device code is also offered. — [OpenCode providers docs](https://opencode.ai/v1/docs/providers)

### Inferences
- For a closed-source consumer app, "Sign in with Claude" is ruled out in plain words by Anthropic, and "Sign in with ChatGPT" with plan usage is only available after OpenAI approves the app (commercial trial) — it cannot simply be switched on by a developer today. The safe, universally permitted design is: user pastes their own API key (OpenAI, Anthropic, etc.) or connects through OpenRouter OAuth.
- If the app were published as open source, OpenAI's open-source sign-in route might apply; the quickstart says plan usage is open to "open-source partners", but the exact admission criteria were not visible, so this should be treated as "possible, needs checking against OpenAI's open-source sign-in guide".
- Copying what coding tools did before September 2026 (Codex client ID + private backend endpoint) carries account-ban and breakage risk for end users and, per the secondary quote, is against OpenAI's stated rules.
- Even with approval, the reported request contract (Responses API only, no file uploads) raises a practical question for a photo-based sales agent: whether inline image input is accepted on the plan-usage path was not confirmed.

### Gaps
- OpenAI's help article 20001542 ("Using your ChatGPT plan in other apps and sites") could not be fetched; eligibility by plan is inconsistent across sources (yage.ai says Go, Plus or Pro; mixed-news and OpenAI's quickstart say Plus and Pro).
- No source found on EU/EEA/Denmark availability of ChatGPT plan usage in third-party apps; mixed-news says OpenAI has not specified participating countries.
- OpenAI's open-source sign-in guide (redirect URI rules for mobile/desktop, image input support, exact terms text) was not fetched; the "strictly prohibited" backend-api quote is second-hand.
- Anthropic's Agent SDK credit scheme (May/June 2026) comes from one secondary source and was not confirmed on an Anthropic page; whatever its status, the current legal page still bars third-party apps from routing through subscription credentials.
- No Anthropic enforcement news later than May 2026 was reviewed.

## 4. "OpenCode": Zen and Go

### Takeaway
OpenCode's hosted gateway is a real API with keys that work outside OpenCode: a pay-as-you-go service (the page at /docs/zen now calls it OpenCode "Console"/"OpenCode Models") and a subscription called OpenCode Go ($10/month; Go Plus $40). Both expose OpenAI-compatible chat-completions, Anthropic-style and Google-style endpoints, but Go is explicitly meant for coding-agent traffic and the free models work only inside OpenCode, so it fits poorly as a default for a consumer sales app.

### Cited Findings
- The pay-as-you-go service is described as an optional, curated gateway of models the team has tested; users sign in, add billing/credits and copy an API key; requests use `Authorization: Bearer`. — [OpenCode docs (/docs/zen)](https://opencode.ai/docs/zen)
- Endpoints: `https://opencode.ai/inference/openai/v1/chat/completions` (OpenAI-compatible; Qwen, DeepSeek, MiniMax, GLM, Kimi, Mistral and free models), `https://opencode.ai/inference/openai/v1/responses` (GPT, Grok, Muse), `https://opencode.ai/inference/anthropic/v1/messages` (Claude), `https://opencode.ai/inference/google/v1beta/models/<id>` (Gemini). The gateway translates between API styles, so each text model is reachable through the others as well. — [OpenCode docs (/docs/zen)](https://opencode.ai/docs/zen)
- Use outside OpenCode: the key can be used "with OpenCode or another coding agent", but "Free-tier chat models require OpenCode". — [OpenCode docs (/docs/zen)](https://opencode.ai/docs/zen)
- Pricing is per token at listed rates, e.g. GPT 5.4 Nano $0.20 in / $1.25 out per 1M tokens, Gemini 3 Flash $0.50 / $3.00, Claude Sonnet 5.5 $2.00 / $10.00, GLM 5.3 Flash $0.15 / $0.50; each credit purchase carries a 4.6% + $0.31 processing fee; auto-recharge and monthly budgets exist. — [OpenCode docs (/docs/zen)](https://opencode.ai/docs/zen)
- Vision: images are passed as `image_url` chat parts; the page has no per-model vision flag. — [OpenCode docs (/docs/zen)](https://opencode.ai/docs/zen)
- Privacy: hosting in US and EU, providers generally zero-retention, with exceptions (OpenAI and Anthropic APIs retain 30 days; several free models may use data for training). — [OpenCode docs (/docs/zen)](https://opencode.ai/docs/zen)
- Model catalogue is public without a key at `https://opencode.ai/inference/v1/models` (live GET 2026-11-16 returned a ~106 KB JSON list with `access-control-allow-origin: *`). — [OpenCode models endpoint](https://opencode.ai/inference/v1/models)
- OpenCode Go exists: Go $10/month, Go Plus $40/month, Go Teams $20/member/month; per-model monthly dollar limits with 5-hour/weekly/monthly allowances; overflow can draw on the pay-as-you-go balance. Included models are mostly open/Chinese coding models plus a few others (e.g. GLM-5.3, Kimi K3, Qwen4 Max, DeepSeek V4, MiniMax M3, Grok 4.7, GPT 6 Luna, Claude Haiku 5.5, Gemini 4 Argon). — [OpenCode Go docs](https://opencode.ai/docs/go)
- Go endpoints sit under `https://opencode.ai/inference/go/` (`openai/v1/chat/completions`, `openai/v1/responses`, `anthropic/v1/messages`, Google style) with a model list at `https://opencode.ai/inference/go/v1/models`. — [OpenCode Go docs](https://opencode.ai/docs/go)
- Go restrictions: intended for OpenCode and coding agents with similar traffic, abuse monitoring, a descriptive user agent and a stable `x-opencode-session` header are expected; other clients are listed as working "although we do not guarantee that they will continue to work"; the Go page says nothing about image input. — [OpenCode Go docs](https://opencode.ai/docs/go)
- OpenCode's provider docs refer to "OpenCode Models" and "OpenCode Go" and the fetched page did not use the word "Zen". — [OpenCode providers docs](https://opencode.ai/v1/docs/providers)

### Inferences
- The service known as "OpenCode Zen" appears to have been renamed or folded into "OpenCode Console / OpenCode Models": the URL `/docs/zen` now serves a page that does not use the name, while third-party docs found in search (Docker, Bifrost, OpenClaw) still say "OpenCode Zen". Present it in the picker as "OpenCode (Zen/Console)".
- Technically an app can add OpenCode as one more OpenAI-compatible preset (paid models only). OpenCode Go should not be offered as a general backend for a sales-listing app: its terms target coding-agent traffic, and non-coding use risks being flagged.

### Gaps
- No explicit announcement of the Zen-to-Console rename was found; the rename is inferred from the page content.
- Whether the older `https://opencode.ai/zen/v1` base URL still works was not tested.
- Per-model vision capability on OpenCode was not extracted (the public models JSON could be parsed for this).
- OpenCode's terms of service were not read; "usable by other apps" rests on the docs wording about "another coding agent", which does not clearly cover non-coding consumer apps — unclear.

## 5. OpenRouter specifics

### Takeaway
OpenRouter is the strongest single integration for this use case: one OpenAI-compatible endpoint, a public model catalogue with modality flags, open CORS, built-in web search (`:online` or the `web` plugin, from $0.005-$0.007 per search request with non-native engines), and an OAuth PKCE flow that hands the app a user-owned key without any copy-paste. On 16 Nov 2026 the catalogue held nine free chat models with image input plus the `openrouter/free` router.

### Cited Findings
- Web search activation: appending `:online` to a model slug equals enabling the `web` plugin; results come back as `url_citation` annotations. — [OpenRouter web search docs](https://openrouter.ai/docs/guides/features/plugins/web-search.md)
- Engines: `native` (provider's own search), `exa`, `firecrawl`, `parallel`, `perplexity`; with no engine specified, native search is used where the provider has it (OpenAI, Anthropic, Google, Perplexity, and the provider the page calls SpaceXAI) and Exa otherwise. — [OpenRouter web search docs](https://openrouter.ai/docs/guides/features/plugins/web-search.md)
- Pricing on that page: Exa $0.007 per request for instant/fast/auto (deep modes $0.012-$0.015), Parallel $0.001 (turbo/fast) or $0.005 (basic/advanced), each including up to 10 results with $0.001 per extra result; Perplexity $0.005 per request; Firecrawl $0.005 per search plus $0.0125 per returned result; native search is passed through at provider price. Default `max_results` is 5. — [OpenRouter web search docs](https://openrouter.ai/docs/guides/features/plugins/web-search.md)
- The page also points to an `openrouter:web_search` server tool as the route to better-quality results, since the model then decides when to search; the plugin is not marked deprecated. — [OpenRouter web search docs](https://openrouter.ai/docs/guides/features/plugins/web-search.md)
- OAuth PKCE: send the user to `https://openrouter.ai/auth` with `code_challenge` and `code_challenge_method=S256` (required) and optionally `callback_url`, `state`, `key_label`, `workspace_id`; exchange the returned code at `POST https://openrouter.ai/api/v1/auth/keys` with `code`, `code_verifier`, `code_challenge_method`; the response contains `key`, a user-controlled API key billed to the user's credits. Codes are single-use and expire after 10 minutes. — [OpenRouter OAuth PKCE docs](https://openrouter.ai/docs/guides/overview/auth/oauth)
- Callback options: `https://` for hosted apps; `http://localhost:<any port>/...` is supported; headless apps may omit `callback_url`, in which case the user copies the code from the page into the app. The page advises keeping the key encrypted server-side or in the OS keychain, never in browser storage or URLs. — [OpenRouter OAuth PKCE docs](https://openrouter.ai/docs/guides/overview/auth/oauth)
- Free models with image input on 2026-11-16 (price 0 for prompt and completion, `image` in `input_modalities`, all advertising tool support): `inclusionai/ling-3.2-flash:free`, `thinkingmachines/inkling-2-small:free`, `particle-ai/particle-1:free`, `nvidia/nemotron-3.5-super-vl:free`, `dots-studio/dots-3-note-preview:free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, `google/gemma-4-26b-a4b-it:free`, `google/gemma-4-31b-it:free`, and the meta-router `openrouter/free`. Catalogue total: 468 models, 17 with zero token price. — [OpenRouter models API, live GET 2026-11-16](https://openrouter.ai/api/v1/models)
- CORS is open (`access-control-allow-origin: *`) and the allowed headers include attribution headers such as `HTTP-Referer` and `X-Title`. — [OpenRouter chat endpoint, live preflight 2026-11-16](https://openrouter.ai/api/v1/chat/completions)

### Inferences
- "Sign in with OpenRouter" maps well onto both targets: on Windows, open the system browser and listen on a localhost port for the callback; on Android, either use an `https://` callback handled through an App Link, or the headless copy-the-code variant as a fallback.
- A sales agent that needs market prices can get web grounding without a separate search API by adding `:online` to the chosen model; at default settings one grounded call costs roughly $0.005-$0.007 on top of tokens with Exa/Perplexity/Parallel-basic, and provider-native search may cost more or less depending on the model.
- The free vision list changes often (several entries are previews or promotional); the app should read `/api/v1/models` at runtime and filter on `pricing` and `input_modalities` instead of hard-coding names.

### Gaps
- Custom URI schemes (e.g. `myapp://callback`) for the PKCE callback are not mentioned in the docs; whether they are accepted is unknown.
- No spending-limit parameter for OAuth-issued keys was documented on the page.
- Current rate limits for `:free` models (daily request caps with/without purchased credits) and their data-use/training policies were not fetched.
- Whether web search is billed when combined with `:free` models was not checked.

## 6. Google Gemini API free tier (Nov 2026), vision, EU/Denmark

### Takeaway
A free tier still exists for most Flash-class models (and, per the pricing page, Gemini 2.5 Pro and Gemma 4), with image input available through the OpenAI-compatible endpoint; exact RPM/RPD numbers are no longer published in the docs and must be read per project in AI Studio. For Europe there is a legal catch: Google's terms say only Paid Services may be used when making API clients available to users in the EEA, Switzerland or the UK.

### Cited Findings
- Models with free-of-charge input and output on the pricing page: Gemini 3.5 Flash, Gemini 3.1 Flash-Lite, Gemini 3 Flash Preview, Gemini 2.5 Pro, Gemini 2.5 Flash, Gemini 2.5 Flash-Lite, Gemma 4, plus Live/TTS/embedding variants; no free tier for Gemini 3.1 Pro Preview or the image/video generation models; Gemini 2.0 Flash and Flash-Lite were shut down on 1 June 2026. — [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)
- Free-tier content is marked as used to improve Google's products; paid-tier content is not. — [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)
- Grounding with Google Search on the free tier: up to 500 requests/day shared across Gemini 2.5 Flash and Flash-Lite; not available on the free tier for Gemini 3 models or 2.5 Pro. — [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)
- The rate-limits page (last updated 2026-10-28 UTC) gives no per-model free-tier numbers; it directs developers to view limits in Google AI Studio, states that limits apply per project rather than per key, that daily quotas reset at midnight Pacific time, and that preview/experimental models are more restricted. — [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- Terms (effective 23 March 2026, last updated 2026-04-28): "You may use only Paid Services when making API Clients available to users in the European Economic Area", Switzerland or the UK. — [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms)
- Same terms: for users in those regions, the Paid Services data-use terms "apply to all Services, including Google AI Studio and unpaid quota in the Gemini API". Elsewhere, unpaid usage may be read by human reviewers and Google warns against submitting sensitive, confidential or personal information. Minimum age for the APIs is 18. — [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms)
- Vision works through the OpenAI-compatible endpoint with base64 `image_url` data URIs. — [Gemini API docs: OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai)

### Inferences
- How the "Paid Services only" clause applies to a bring-your-own-key app is unclear: the end user in Denmark holds their own key and their own agreement with Google, while the app developer is arguably the party "making API Clients available". I found no Google statement resolving this, so the report should say "unclear" rather than promise a zero-cost Gemini option for Danish users. A cautious product text would describe Gemini as "bring your own Gemini key; free quota may apply to your Google project" without advertising it as the free default.
- The two EEA clauses pull in different directions (free quota exists and gets paid-tier data protection in the EEA, yet clients offered to EEA users should use paid services); this suggests individuals may experiment on free quota, while distributed apps are expected to be on billing-enabled projects.

### Gaps
- Exact free-tier RPM/TPM/RPD per model in November 2026: not published on the docs page; third-party blog numbers were not used because they could not be verified.
- The "available regions" page was not fetched, so Denmark's inclusion is not confirmed from a primary source in this session (general knowledge says EU countries are supported).
- Whether Gemini 2.5 Pro's free listing reflects real, usable quota in November 2026 was not confirmed beyond the pricing table.

## 7. Storing user API keys on Android and Windows

### Takeaway
Android: EncryptedSharedPreferences (androidx.security:security-crypto) is deprecated; the current pattern is ciphertext in DataStore, encrypted with Tink AEAD (AES-256-GCM) under a master key held in Android Keystore, with backups excluded. Windows: use DPAPI-backed storage — Electron `safeStorage` (async API from Electron 45 onward) or the OS Credential Manager via a keyring library/plugin for Tauri — and keep the key out of the web layer.

### Cited Findings
- A security firm's August 2026 write-up states that EncryptedSharedPreferences and Jetpack Security Crypto are deprecated and no longer maintained for new development; citing Google's Android cryptography docs, it says all Security Crypto APIs were deprecated in version 1.1.0 with no further releases planned. — [Include Security blog, Aug 2026](https://blog.includesecurity.com/2026/08/encryptedsharedpreferences-is-dead-heres-what-you-should-use-instead/)
- Recommended replacement there: Jetpack DataStore for storage plus Google Tink for encryption — an `AndroidKeysetManager` with the AES256_GCM template whose master key lives under `android-keystore://`, or the `androidx.datastore:datastore-tink` artifact with its `AeadSerializer`. The author notes Google has no single official guide that combines the two. — [Include Security blog, Aug 2026](https://blog.includesecurity.com/2026/08/encryptedsharedpreferences-is-dead-heres-what-you-should-use-instead/)
- Further advice from the same source: disable backups for sensitive data (`android:allowBackup="false"`, `android:fullBackupContent="false"`), never log secrets, store as little as possible, and do not write custom crypto. — [Include Security blog, Aug 2026](https://blog.includesecurity.com/2026/08/encryptedsharedpreferences-is-dead-heres-what-you-should-use-instead/)
- Electron `safeStorage` on Windows derives its keys from DPAPI; per the docs, typically only a user with the same logon credential can decrypt, so data is shielded from other users on the machine but not from other apps running as the same user. On macOS it uses Keychain; on Linux a desktop secret store, with an effectively unprotected fallback when none exists. — [Electron safeStorage docs](https://electronjs.org/docs/latest/api/safe-storage)
- The synchronous `encryptString`/`decryptString`/`isEncryptionAvailable` calls are deprecated as of Electron 45.0.0 and slated for removal in Electron 46; replacements are `encryptStringAsync`, `decryptStringAsync` and `isAsyncEncryptionAvailable`, which also support key rotation. — [Electron safeStorage docs](https://electronjs.org/docs/latest/api/safe-storage)
- For Tauri 2, a crate named `tauri-plugin-keyring-store` stores secrets as OS keyring entries — Windows Credential Manager, macOS Keychain, Linux Secret Service, Android Keystore, iOS Data Protection — with an API modelled on `tauri-plugin-stronghold` and no snapshot file. — [tauri-plugin-keyring-store README on docs.rs](https://docs.rs/crate/tauri-plugin-keyring-store/latest/source/README.md)
- OpenRouter's own guidance for OAuth-issued keys: keep them encrypted server-side or in the OS keychain, not in browser storage or URLs. — [OpenRouter OAuth PKCE docs](https://openrouter.ai/docs/guides/overview/auth/oauth)

### Inferences
- In a bring-your-own-key app the key should stay on the device and go straight from the app to the provider; sending it through the developer's own server would create custody and liability that the BYOK model otherwise avoids (and, for Anthropic, would edge toward the "intermediate" language in its terms if subscription credentials were involved).
- On Windows, DPAPI/Credential Manager protects against other user accounts and offline disk reads, not against malware running as the same user; that limitation is inherent and worth stating plainly in the app's privacy text.
- In Electron, encryption and provider calls belong in the main process, with the renderer only receiving results; in Tauri, the same applies to the Rust side. This also sidesteps CORS (section 2).
- Offering a "test connection" button that calls the provider's model-list endpoint is a cheap way to validate a pasted key before storing it.

### Gaps
- Google's primary Android documentation on the security-crypto deprecation was not fetched; the status is reported via a secondary (security-vendor) source.
- Official status of Tauri's Stronghold plugin (deprecated or not) and whether `tauri-plugin-keyring-store` is an official or community plugin were not established.
- StrongBox / hardware-backed key options and Keystore key-invalidation pitfalls were not covered by the sources read.
- No source was reviewed for native Windows frameworks other than Electron/Tauri (.NET `ProtectedData`, WinUI `PasswordVault`, Flutter secure storage); the choice depends on which desktop framework the app uses.
