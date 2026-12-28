# GharAudit AI — Engineering Progress Tracker

**Tagline:** Inspect. Verify. Protect.  
**Core Principle:** *Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.*

## Active Configuration
- **Repository:** `gharaudit-ai` (monorepo: Next.js 15 Mobile-First PWA + FastAPI + Google ADK)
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
| **Hardening Gate** | SW network-only `/api/*`, explicit `execution_mode`, 25 MB upload guard (`413`), live Gemini 4 smoke test, Cloud Run readiness | **PASSED (Local Docker/gcloud pending)** |

## Mandatory Reliability Test Matrix (5 / 5 Passing)
- [x] **Case 1:** Valid comparable quotation (`within_reference_range`) — passing
- [x] **Case 2:** Inflated illustrative line item (`above_reference_range`) — passing
- [x] **Case 3:** Unmatchable bundled / lump-sum (`needs_clarification`) & unmatched SoR (`unverified`) — passing
- [x] **Case 4:** Blurry / low-quality evidence (`hyd001_blurry_fixture.png` -> `evidence_quality: "low"`, `defect_type: "unable_to_assess"`, sharpness `246.7`, no hallucinated damage or blame) — passing
- [x] **Case 5:** Quotation arithmetic mismatch (`verify_quotation_arithmetic`) — passing
- [x] **Composite No-Double-Counting:** `TS-BLDG-MSN-01` (`ghmc_labour_allowance == 0.00`, `overheads_profit_allowance == 0.00`) — passing
- [x] **Hardening Guards:** `execution_mode: "live_gemini" | "synthetic_fallback"` labeling + 25 MB upload limit (`HTTP 413`) — passing

## Hardening Gate & Verification Proof (2026-12-28)
- **Pytest:** `.\.venv\Scripts\python.exe -m pytest -v` -> **40 passed in 10.91s**
- **Live Gemini 4 Smoke Test (`backend/scripts/test_live_gemini.py`):** **PASSED LIVE** (`execution_mode=live_gemini`)
  - `gemini-4-hydrogen` (`HIGH`) photo comparison: `evidence_quality=high`, `2` findings
  - Case 4 blurry fixture gate: `sharpness=246.7`, `defects=['unable_to_assess']`
  - `gemini-4-hydrogen` (`HIGH`) PDF extraction: 5 lines exact (`INR 30,000.00`), resolved `4/4` Telangana SoR codes (`TS-BLDG-PNT-01`, `TS-BLDG-PUT-01`, `TS-BLDG-WTP-01`, `TS-BLDG-GRT-01`), left L4 `1 L.S.` null -> `needs_clarification`
  - Python Decimal verification: `verified_reference_total=10301.88`, `flagged_amount=23200.00`, `potential_overcharge=5619.62..6495.70`, `arithmetic_check.is_valid=true`
- **Frontend Build:** `npm.cmd run build` -> **Compiled successfully, 7/7 static pages, 0 errors**
- **PWA Service Worker (`frontend/public/sw.js`):** v2 shell cache; all `/api`, `/api/*`, and non-GET (`POST`/`PUT`/`PATCH`/`DELETE`) requests strictly bypass cache (`network-only`)
- **Cloud Run / Deploy CLI Status:**
  - `gh` CLI (`2.105.0`): **Authenticated** (`thirumaleshp`, scopes: `gist, read:org, repo, workflow`) — ready to push to GitHub
  - Docker Desktop daemon: **Stopped** locally (skipped `docker build` until daemon is started)
  - `gcloud` CLI: **Not installed** locally (install Google Cloud SDK + `gcloud auth login` to deploy to `asia-south1`)
