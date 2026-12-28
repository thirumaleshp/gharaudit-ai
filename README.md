# GharAudit AI

**Inspect. Verify. Protect.**

> **Core Invariant:** *Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.*

GharAudit AI is a mobile-first Progressive Web App (PWA) for remote residential property inspection, visual damage assessment, and repair quotation auditing — built initially for Hyderabad, Telangana (GHMC).

---

## 3-Model Gemini 4 + Google ADK Architecture

| Layer | Model / Engine | Role |
| :--- | :--- | :--- |
| **Live Guided Inspector (`/live`)** | **`gemini-4-live`** (`LIVE_MODEL`, overridable to `gemini-live-1`) | Real-time 1 FPS rear camera + 16kHz/24kHz PCM voice walkthrough via Google ADK `Runner.run_live()` + `LiveRequestQueue` (`StreamingMode.BIDI`, barge-in, 4 live ADK tools). |
| **Audit Orchestrator** | **`gemini-4-neon`** (`ThinkingConfig: MEDIUM`) | Google ADK `LlmAgent` coordinating the 5 core audit tools (`compare_inspections`, `extract_quotation`, `lookup_telangana_sor`, `audit_quotation`, `generate_repair_request`). |
| **Multimodal & Drafting Subagents** | **`gemini-4-hydrogen`** (`ThinkingConfig: HIGH`) | Baseline vs. current photo comparison, verbatim PDF/image quotation extraction, and polite WhatsApp/Email clarification drafting. |
| **Deterministic Pricing Engine** | **Pure Python `decimal.Decimal`** (`ROUND_HALF_UP`, zero float math) | Telangana Common Schedule of Rates (SoR) 2026–27 (15 Hyderabad Part III & IV records), 4dp unit conversions (`sqft → sqm`, `rft → rm`, `cft → cum`), GHMC `+40%` labour-only allowance, `+13.615%` OH&P with composite anti-double-counting, `-15%` to `+25%` residential band, and full quotation arithmetic verification. |

### Trust & Safety Guardrails
- **Never invents prices:** Unmatched items are marked `Unverified`; bundled `L.S.` items are marked `Needs clarification`.
- **Honest evidence quality:** Blurry or ambiguous photos trigger Case 4 `unable_to_assess` with a recommended next inspection instead of guessing concealed structural damage or assigning blame.
- **Explicit provenance:** Every response labels `execution_mode` (`live_gemini` vs. `synthetic_fallback`) and `record_status: "synthetic_mvp_benchmark"`.
- **Owner-controlled action:** Drafts are editable and copied manually to WhatsApp or email; GharAudit AI never contacts contractors or approves work automatically.

---

## Local Development

### 1. Backend (FastAPI + Google ADK)
```powershell
cd backend
uv venv .venv
uv pip install --python .venv\Scripts\python.exe -r requirements.txt
$env:PYTHONPATH = "."
.\.venv\Scripts\python.exe scripts\generate_demo_assets.py
.\.venv\Scripts\python.exe -m pytest -v
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend (Next.js 15 Mobile-First PWA)
```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Open **`http://localhost:3000`** (or **`http://localhost:3000/live`** for the Gemini Live Guided Inspection Studio, including the **Stream HYD-001 demo feed** mode for desktops without a webcam).

### 3. Live Gemini 4 Smoke Test (Optional, requires `GEMINI_API_KEY`)
```powershell
cd backend
$env:PYTHONPATH = "."
.\.venv\Scripts\python.exe scripts\test_live_gemini.py
```

---

## Cloud Run Deployment (`asia-south1`)

Single-container deployment (`Dockerfile` + `nginx.conf` + `start.sh`) serving Next.js standalone (`:3000`), FastAPI (`:8000`), and WebSockets (`wss://<host>/api/v1/live/inspect/{property_id}`) behind Nginx on port `8080`.

```bash
gcloud run deploy gharaudit-ai \
  --source . \
  --region asia-south1 \
  --port 8080 \
  --memory 1Gi \
  --cpu 1 \
  --max-instances 1 \
  --session-affinity \
  --timeout 3600 \
  --allow-unauthenticated \
  --set-env-vars "APP_ENV=production,LIVE_MODEL=gemini-4-live,ORCHESTRATOR_MODEL=gemini-4-neon,ORCHESTRATOR_THINKING_LEVEL=MEDIUM,SUBAGENT_MODEL=gemini-4-hydrogen,SUBAGENT_THINKING_LEVEL=HIGH" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

> **Note:** `--max-instances 1`, `--session-affinity`, and `--timeout 3600` keep MVP in-memory audits and captured live frames on one container and prevent WebSocket timeouts during live walkthroughs until Phase 2 Firestore + Cloud Storage persistence.
