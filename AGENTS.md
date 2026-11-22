# AGENTS.md — AI Salgs Agent / Salgsassistent

## Mission
Ship a reliable premium photo-to-listing resale app with a secure owner-only admin portal. Follow the authoritative current P0 handoff at `docs/CODEX-CLAUDE-P0-HANDOFF-2026-11-17.md` and GitHub issue #1.

## Core rules for Codex, Claude, and other agents
1. READ repository architecture and tests before proposing architecture changes. Current app is Capacitor Android + JavaScript + native Kotlin LiteRT-LM, not React Native.
2. Preserve ALL existing behavior, structure, UI, and functions unless the specific PR explicitly scopes a change. No destructive rewrites. Use worktrees/feature branches. Split into small, reviewable PRs.
3. Never claim a model, price source, platform integration, APK, backend, or test has passed without runnable recorded evidence.
4. No fabricated product identifiers, model numbers, prices, shipping amounts, sold statuses, publishing IDs, or performance benchmarks. Unknown => explicit unknown and request a clarifying product photo if needed.
5. Do not scrape in violation of platform terms; never bypass logins, CAPTCHAs, paywalls, anti-bot protections, or session restrictions. Prioritize official APIs and approved partnerships; otherwise provide compliant user-guided export/handoff.
6. No secrets in client code, Git, prompts, admin URLs or logs. Auth by Google/Apple/Microsoft should use OAuth/OIDC and secure server-side identity. Admin must have server-side owner allowlist + MFA. Email-only blocking is not anti-bot identity verification.
7. Privacy-by-design: minimal behavioral telemetry, no routine access to user photos, explicit moderation access, retention/deletion and GDPR-safe handling.
8. For every change: specify user-visible impact, changed files, tests run (actual commands and results), risks, rollback, and limitations. Build physically on Android before calling release ready.
9. The source of truth is measured performance on our own blind used-goods dataset. Benchmarks from external providers are directional only; run provider-agnostic evaluation.
10. Coordinate AI developer decisions via PR review/issue comments. Existing GitHub bridge may pass **text discussion** with Claude, but it is not a trusted command channel for executing code and no working X280 service may be assumed.

## Immediate work order
PR0 audit and reproducible builds/tests -> PR1 visual/OCR evaluation harness -> PR2 secure backend/jobs/storage -> PR3 OAuth and owner admin -> PR4 metrics/errors/users -> PR5 pricing APIs -> PR6 publishing adapter -> PR7 security/field validation.
Do not use domain name or finalized branding. Keep working title Salgsassistent.

## Android Prod/Test release contract
- **One source, two installable apps.** `www/` and `android/` are the shared source. `AI-Salgs-Agent Prod/` and `AI-Salgs-Agent Test/` contain documentation/configuration metadata, not independent source forks.
- `prod` flavor: `dk.lense.salgsrobot`; `test` flavor: `dk.lense.salgsrobot.preview`, visible label `aisalg test`. Do not change either application ID casually.
- Local Gradle: `:app:assembleProdDebug`, `:app:assemblePreviewDebug`. Release CI: separate unsigned builds and signed APKs; never give release signing secrets to pull-request jobs.
- Permanent signing key is owner-managed outside Git; four `AISALG_*` secrets are managed with `tools/setup-android-signing.ps1` on a trusted Windows PC. No agent should generate, replace, reveal or commit it.
- Production never inherits the test API backend or Firebase tester distribution. Read `docs/ANDROID-RELEASE-OPERATIONS.md` before changing Android/CI/signing paths.
- CI success is necessary but **not** evidence of working installations/updates on physical hardware. Record installed package IDs, certificate SHA-256 and test results.
