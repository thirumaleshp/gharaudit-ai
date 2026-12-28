# GharAudit AI — Engineering Progress Tracker

**Tagline:** Inspect. Verify. Protect.  
**Core Principle:** *Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.*

## Active Configuration
- **Repository:** `gharaudit-ai` (monorepo: Next.js 15 + FastAPI + Google ADK)
- **Orchestrator Agent:** `gemini-4-neon` (`thinking_level=MEDIUM`)
- **Subagents:** `gemini-4-hydrogen` (`thinking_level=HIGH`) — `inspection_analyst`, `quotation_extractor`, `clarification_drafter`
- **SDK Pins:** `google-genai>=2.34.0` (installed `3.12.0`), `google-adk>=1.0.0` (installed `2.17.1`)
- **Pricing Engine:** Pure Python `decimal.Decimal` (`ROUND_HALF_UP`, 2dp INR, 4dp unit conversion — zero float math)
- **Rate Card:** `backend/app/data/telangana_sor_2026_27.json` (15 Hyderabad Part III & IV items, `record_status: "synthetic_mvp_benchmark"`)

## Sprint Roadmap & Status
| Sprint | Goal | Status |
| :--- | :--- | :--- |
| **Sprint 0** | Architecture plan, model routing, skill alignment | **DONE** |
| **Sprint 1** | Deterministic engine, SoR JSON, HYD-001 assets, FastAPI API, Next.js shell, Cloud Run container | **DONE (Verified)** |
| **Sprint 2** | Gemini 4 Hydrogen multimodal inspection comparison + PDF quotation extraction + owner edit checkpoint + Case 4 test | **NEXT** |
| **Sprint 3** | Google ADK `gemini-4-neon` orchestrator + 5 core tools + full 5-case reliability matrix | **NOT STARTED** |
| **Sprint 4** | All 7 forest-green UI screens, `aura-check`, `narrate-it`, Cloud Run E2E | **NOT STARTED** |

## Sprint 1 Tracks (Completed)
- [x] **Track A — Backend Core, Schemas, SoR Rate Card & Deterministic Pricing Engine**
  - `.gitignore`, `.env.example`, `backend/requirements.txt`, `progress.md`
  - `backend/app/config.py` (server-side `GEMINI_API_KEY`, per-role `ThinkingConfig`)
  - `backend/app/schemas/` (`common.py`, `sor.py`, `inspection.py`, `quotation.py`, `audit.py`)
  - `backend/app/data/telangana_sor_2026_27.json` (15 records including composite `TS-BLDG-MSN-01`)
  - `backend/app/pricing/` (`units.py`, `rate_card.py`, `engine.py`)
- [x] **Track B — Demo Assets, FastAPI & Tests**
  - `backend/scripts/generate_demo_assets.py` -> 5 synthetic `HYD-001` assets in `backend/app/data/demo/`
  - `backend/app/main.py` (`GET /api/health`, `GET /api/v1/sor`, `GET /api/v1/demo/hyd-001`, `/api/media/demo`)
  - `backend/tests/` (`test_units.py`, `test_pricing_engine.py`, `test_quotation_math.py`, `test_api.py`) — **33 passed in 2.23s**
- [x] **Track C — Frontend Shell & Cloud Run Container**
  - `frontend/` Next.js 15 + React 19 + TypeScript + Tailwind (`output: "standalone"`, dev `/api/*` rewrite, `#143A2E` + `#F7F7F4` dashboard shell) — **`npm.cmd run build` exit 0**
  - `Dockerfile`, `nginx.conf` (port `8080` / `$PORT`, `client_max_body_size 50M`), `start.sh`, `docker-compose.yml`

## Mandatory Reliability Test Matrix
- [x] **Case 1:** Valid comparable quotation (`within_reference_range`) — passing
- [x] **Case 2:** Inflated illustrative line item (`above_reference_range`) — passing
- [x] **Case 3:** Unmatchable bundled / lump-sum (`needs_clarification`) & unmatched SoR (`unverified`) — passing
- [ ] **Case 4:** Blurry / mismatched room evidence (Sprint 2 — fixture `hyd001_blurry_fixture.png` generated)
- [x] **Case 5:** Quotation arithmetic mismatch (`verify_quotation_arithmetic`) — passing
- [x] **Composite No-Double-Counting:** `TS-BLDG-MSN-01` (`ghmc_labour_allowance == 0.00`, `overheads_profit_allowance == 0.00`) — passing

## Local Verification Proof (2026-12-28)
- `.\.venv\Scripts\python.exe -m pytest -v` -> **33 passed in 2.23s**
- `npm.cmd run build` (Next.js 15 standalone) -> **Compiled successfully, 0 errors**
- Live `GET http://127.0.0.1:8000/api/health` -> `200 OK` (`gemini-4-neon` MEDIUM / `gemini-4-hydrogen` HIGH, 15 SoR records)
- Live `GET http://127.0.0.1:8000/api/v1/demo/hyd-001` -> `200 OK` (`quoted_total=30000.00`, `verified_reference_total=10301.88`, `flagged_amount=23200.00`, 5 lines, arithmetic valid)
- Live `GET http://127.0.0.1:3000/` & `http://127.0.0.1:3000/api/health` -> `200 OK`
