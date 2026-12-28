# GharAudit AI — Engineering Progress Tracker

**Tagline:** Inspect. Verify. Protect.  
**Core Principle:** *Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.*

## Active Configuration
- **Repository:** `gharaudit-ai` (monorepo: Next.js 15 Mobile-First PWA + FastAPI + Google ADK)
- **Orchestrator Agent:** `gemini-4-neon` (`thinking_level=MEDIUM`)
- **Subagents:** `gemini-4-hydrogen` (`thinking_level=HIGH`) — `inspection_analyst`, `quotation_extractor`, `clarification_drafter`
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

## Mandatory Reliability Test Matrix (5 / 5 Passing)
- [x] **Case 1:** Valid comparable quotation (`within_reference_range`) — passing
- [x] **Case 2:** Inflated illustrative line item (`above_reference_range`) — passing
- [x] **Case 3:** Unmatchable bundled / lump-sum (`needs_clarification`) & unmatched SoR (`unverified`) — passing
- [x] **Case 4:** Blurry / low-quality evidence (`hyd001_blurry_fixture.png` -> `evidence_quality: "low"`, `defect_type: "unable_to_assess"`, recommended next inspection, no hallucinated damage or blame) — passing
- [x] **Case 5:** Quotation arithmetic mismatch (`verify_quotation_arithmetic`) — passing
- [x] **Composite No-Double-Counting:** `TS-BLDG-MSN-01` (`ghmc_labour_allowance == 0.00`, `overheads_profit_allowance == 0.00`) — passing

## Local Verification Proof (2026-12-28)
- `.\.venv\Scripts\python.exe -m pytest -v` -> **38 passed in 5.47s** (Cases 1–5 + ADK 5-tool orchestrator + owner-edited quotation recalculation + E2E property/audit flow)
- `npm.cmd run build` (Next.js 15 standalone PWA) -> **Compiled successfully in 5.0s, 0 errors** (`/`, `/properties`, `/properties/[id]`, `/audits/new`, `/audits/[id]`, `/rates`)
- Live E2E probe -> **15 / 15 HTTP 200 OK**:
  - Backend `:8000`: `/api/health`, `/api/v1/properties`, `/api/v1/properties/HYD-001`, `/api/v1/audits/hyd-001`, `/api/v1/sor`
  - Frontend PWA `:3000`: `/manifest.json`, `/sw.js`, `/icons/icon-192.svg`, `/`, `/properties`, `/properties/HYD-001`, `/audits/new`, `/audits/hyd-001`, `/rates`, `/api/v1/audits/hyd-001`
