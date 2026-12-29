# GharAudit AI — Engineering Progress Tracker

**Tagline:** Inspect. Verify. Protect.  
**Core Principle:** *Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.*

## Active Configuration
- **Repository:** `gharaudit-ai` (monorepo: Next.js 15 Mobile-First PWA + FastAPI + Google ADK)
- **Live Inspector Model:** `gemini-4-live` (ADK 2.17.1 `Runner.run_live()` + `LiveRequestQueue`, `StreamingMode.BIDI`, `AUDIO` + input/output transcriptions + session resumption + sliding-window compression)
- **Orchestrator Agent:** `gemini-4-neon` (`thinking_level=MEDIUM` via `ThinkingConfig`)
- **Subagents:** `gemini-4-hydrogen` (`thinking_level=HIGH` via `ThinkingConfig`) — `inspection_analyst`, `quotation_extractor`, `clarification_drafter`
- **SDK Pins:** `google-genai>=2.34.0` (installed `3.12.0`), `google-adk>=1.0.0` (installed `2.17.1`)
- **Pricing Engine:** Pure Python `decimal.Decimal` (`ROUND_HALF_UP`, 2dp INR, 4dp unit conversion — zero float math)
- **Rate Card:** `backend/app/data/telangana_sor_2026_27.json` (15 Hyderabad Part III & IV items, `record_status: "synthetic_mvp_benchmark"`)
- **Design & Copy Polish:** Applied `Leonxlnx/taste-skill` (`design-taste-frontend` + `taste-copywriting`)

## Sprint Roadmap & Status
| Sprint | Goal | Status |
| :--- | :--- | :--- |
| **Sprint 0** | Architecture plan, model routing, skill alignment | **DONE** |
| **Sprint 1** | Deterministic engine, SoR JSON, HYD-001 assets, FastAPI API, Next.js shell, Cloud Run container | **DONE (Verified)** |
| **Sprint 2** | Gemini 4 Hydrogen multimodal inspection & quotation extraction + owner edit checkpoint + Case 4 blurry/mismatched test | **DONE (Verified)** |
| **Sprint 3** | Google ADK `gemini-4-neon` orchestrator + 5 core tools + property/audit store + full 5-case reliability matrix | **DONE (Verified)** |
| **Sprint 4** | Mobile-first PWA (`manifest.json`, `sw.js`, bottom nav, stacked cards) + all 7 screens + `/rates` + `taste-skill` UI/copy polish | **DONE (Verified)** |
| **Hardening Gate** | SW network-only `/api/*`, explicit `execution_mode`, 25 MB upload guard (`413`), live Gemini 4 smoke test, Cloud Run readiness | **PASSED** |
| **Flagship Live** | **Gemini Live Guided Property Inspection (`/live`)** — `gemini-4-live` ADK Bidi-streaming, 4 Live ADK tools, `AudioWorklet` 16kHz/24kHz PCM barge-in, 1 FPS rear camera & HYD-001 demo feed, Nginx WS config | **DONE (Live Verified)** |

## Mandatory Reliability Test Matrix (All Passing)
- [x] **Case 1:** Valid comparable quotation (`within_reference_range`) — passing
- [x] **Case 2:** Inflated illustrative line item (`above_reference_range`) — passing
- [x] **Case 3:** Unmatchable bundled / lump-sum (`needs_clarification`) & unmatched SoR (`unverified`) — passing
- [x] **Case 4:** Blurry / low-quality evidence (`hyd001_blurry_fixture.png` -> `evidence_quality: "low"`, `defect_type: "unable_to_assess"`, sharpness `246.7`) — passing
- [x] **Case 5:** Quotation arithmetic mismatch (`verify_quotation_arithmetic`) — passing
- [x] **Composite No-Double-Counting:** `TS-BLDG-MSN-01` (`ghmc_labour_allowance == 0.00`, `overheads_profit_allowance == 0.00`) — passing
- [x] **Hardening Guards:** `execution_mode: "live_gemini" | "synthetic_fallback"` + 25 MB upload limit (`HTTP 413`) + SW v3 network-only `/api/*`, `/api/v1/live/*`, `/worklets/*` — passing
- [x] **Gemini Live Bidi-Streaming:** `WS /api/v1/live/inspect/{property_id}` + 4 Live ADK tools (`capture_evidence_frame`, `get_baseline_context`, `lookup_live_sor_benchmark`, `finalize_live_inspection`) — passing

## Verification Proof (2026-12-28)
- **Pytest:** `.\.venv\Scripts\python.exe -m pytest -v` -> **47 passed in 9.49s**
- **Live Gemini 4 + Gemini Live Smoke Test (`backend/scripts/test_live_gemini.py`):** **PASSED LIVE**
  - `gemini-4-hydrogen` (`HIGH`) photo comparison & ₹30,000 PDF extraction: `execution_mode=live_gemini`, `4/4` Telangana SoR codes resolved, `verified_reference_total=10301.88`, `flagged_amount=23200.00`
  - `gemini-4-live` ADK `Runner.run_live()` Bidi-streaming: **48 live 24kHz PCM audio chunks**, autonomous live tool calls `['get_baseline_context', 'lookup_live_sor_benchmark']` (`sor_benchmarks_logged: 1`), live voice transcript returned
- **Frontend Build:** `npm.cmd run build` -> **Compiled successfully, 8/8 static pages (`/live` 10.9 kB), 0 errors**
- **GitHub & Cloud Run Readiness:** Added `README.md`, verified same-origin `wss://` + `NEXT_PUBLIC_WS_BASE_URL` support in `LiveInspectorStudio.tsx`, neutralized user-facing variance copy, confirmed `git ls-files .env` is empty, and pushed to `https://github.com/thirumaleshp/gharaudit-ai`.
- **Cloud Run Production Deploy (`asia-south1`):** Deployed revision `gharaudit-ai-00002-5dh` to `https://gharaudit-ai-924559218781.asia-south1.run.app` (`2Gi` RAM, `2 vCPU`, `--cpu-boost`, `--no-cpu-throttling`, `--max-instances 1`, `--session-affinity`, `--timeout 3600`). Verified `200 OK` on `/api/health` (`gemini_configured: true`, `live.model: "gemini-4-live"`), `/`, `/live`, `/audits/hyd-001`, `/api/v1/audits/hyd-001`, `/manifest.json`, `/sw.js`, and `/worklets/*`.
- **v2 Hackathon & Pitch Upgrade (2026-12-29):** Built and verified all 5 pillars (`52/52` pytest passing, Next.js build `3.1s` with `/walkthrough/[token]`):
  1. Direct Test Login (`POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `X-Owner-Id` workspace isolation + 1-click Demo Owner).
  2. Tokenized Remote Caretaker Link (`/walkthrough/[token]`) with login-free caretaker sandbox & **Invite Caretaker** WhatsApp share.
  3. Multilingual Live Inspector (`English` / `తెలుగు` / `हिन्दी` / `Hinglish`) saving structured findings in clean English.
  4. Server-generated ReportLab PDF Audit Report (`GET /api/v1/audits/{id}/report.pdf`) + 1-tap `wa.me` WhatsApp & `mailto:` share.
  5. Interactive Before/After split slider & clickable numbered defect pins on Visual Comparison.
