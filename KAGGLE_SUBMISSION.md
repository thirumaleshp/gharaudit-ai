# GharAudit AI — Kaggle Hackathon Submission Kit

> **Copy-paste ready** for Kaggle Competition Writeup, Track Description, Project Links, and 2-Minute Demo Video Script.

---

## 1. Quick Submission Fields

- **Project Title:** `GharAudit AI — Remote Property Inspection & Quotation Audit Copilot`
- **Subtitle / Tagline:** `Inspect. Verify. Protect. — Gemini 4 Live multilingual remote walkthroughs + deterministic Python Telangana SoR 2026–27 pricing verification for NRI & remote homeowners.`
- **Live App URL (Cloud Run — `asia-south1`, Mumbai):**  
  `https://gharaudit-ai-924559218781.asia-south1.run.app`
- **Live Camera Inspector Direct Link:**  
  `https://gharaudit-ai-924559218781.asia-south1.run.app/live`
- **Pre-Seeded HYD-001 Audit Workspace:**  
  `https://gharaudit-ai-924559218781.asia-south1.run.app/audits/hyd-001`
- **Direct Branded PDF Audit Report:**  
  `https://gharaudit-ai-924559218781.asia-south1.run.app/api/v1/audits/hyd-001/report.pdf`
- **GitHub Repository:**  
  `https://github.com/thirumaleshp/gharaudit-ai` *(remember to set visibility to **Public** before judges review!)*

---

## 2. Kaggle Writeup (Copy-Paste Ready Markdown)

### The Problem
Millions of NRI and remote Indian homeowners manage rental properties in cities like Hyderabad from thousands of miles away. When a tenant vacates or a maintenance issue arises, owners face a broken, opaque loop:
1. Caretakers send blurry, poorly framed photos over WhatsApp that cannot reliably prove surface defects vs. concealed structural issues.
2. Local contractors submit handwritten or lump-sum PDF quotations (e.g., *"₹30,000 for bedroom dampness & concealed plumbing"*) with inflated unit rates, hidden arithmetic errors, or bundled line items that cannot be verified.
3. Homeowners lack an objective, local pricing benchmark and either overpay or enter adversarial arguments without evidence.

### Our Solution — GharAudit AI (*Inspect. Verify. Protect.*)
**GharAudit AI** is a mobile-first Progressive Web App (PWA) built on **Google Gemini 4**, **Google ADK (Agent Development Kit)**, and **Google Cloud Run** that turns any smartphone into a guided remote property inspector and deterministic quotation auditor.

Our core engineering invariant:
> **Gemini understands the evidence. Python verifies the numbers. The owner makes the decision.**

### Key Capabilities
1. **Multilingual Gemini 4 Live Remote Walkthrough (`/live` & `/walkthrough/[token]`):**
   - An NRI owner taps **Invite Caretaker** on any property and shares a tokenized, login-free link via WhatsApp.
   - The Hyderabad caretaker opens the link on their phone, selects **English, తెలుగు (Telugu), हिन्दी (Hindi), or Hinglish**, and walks the room using their rear camera + mic.
   - **`gemini-4-live`** streams 1 FPS video + 16kHz/24kHz PCM `AudioWorklet` voice with real-time barge-in, coaches the caretaker on distance and lighting, runs Laplacian sharpness checks before saving evidence frames, and looks up deterministic Telangana SoR 2026–27 ranges aloud via ADK tools.
   - When finished, frames and structured English findings land directly in the owner's private workspace while keeping all INR quotes and other properties strictly private.
2. **Evidence-Grounded Visual Comparison & Multi-Issue Inspection:**
   - **`gemini-4-hydrogen` (`ThinkingLevel.HIGH`)** compares baseline move-in photos against current condition across multiple rooms/issues.
   - **Blurry / Low-Quality Guard:** Rejects blurry frames (`evidence_quality: "low"`, `unable_to_assess`) rather than hallucinating defects. Never blames tenants or diagnoses concealed pipe leaks from surface photos alone.
   - **Interactive Before/After Split Slider & Clickable Defect Pins** synced to structured findings cards.
3. **Deterministic Python `Decimal` Telangana SoR 2026–27 Pricing Engine:**
   - **`gemini-4-hydrogen` (`HIGH`)** extracts contractor PDF/image quotations verbatim into an **Owner Edit Checkpoint** (owners can fix OCR/quantity typos before auditing).
   - Pure Python `decimal.Decimal` (`ROUND_HALF_UP`, zero float math) verifies quotation arithmetic, converts Indian construction units (`sqft ↔ sqm`, `rft ↔ rm`, rejecting unmeasurable `lump_sum`), applies GHMC `+40%` labour-only and `+13.615%` OH&P allowances (with anti-double-counting on composite items like `TS-BLDG-MSN-01`), and classifies every line against `-15%` to `+25%` Telangana SoR bands.
4. **Actionable Owner Outputs:**
   - **Branded ReportLab PDF Audit Report** (`GET /api/v1/audits/{id}/report.pdf`) with embedded baseline/current photos, Telangana SoR table, arithmetic audit, and provenance disclaimer.
   - **1-Tap WhatsApp (`wa.me`) & Email Clarification Drafts** grounded in neutral, non-accusatory language (*Comparable Pricing Variance*, never *Fraud*).

### System Architecture (3-Model Gemini 4 + Google ADK Stack)

```mermaid
flowchart LR
    subgraph Mobile["Mobile-First PWA (Next.js 15 + Tailwind + AudioWorklet)"]
        Owner["NRI Owner Workspace<br/>(Dashboard, Slider, PDF, WhatsApp)"]
        Caretaker["Caretaker Sandbox<br/>(/walkthrough/[token] · TE/HI/EN)"]
    end

    subgraph CloudRun["Google Cloud Run (asia-south1 · Single Container)"]
        Nginx["Nginx :8080<br/>(HTTPS + WSS Proxy)"]
        FastAPI["FastAPI + Google ADK 2.17.1"]
        Live["gemini-4-live<br/>(Runner.run_live BIDI + 4 Live Tools)"]
        Orch["gemini-4-neon (MEDIUM)<br/>(ADK LlmAgent Orchestrator + 5 Tools)"]
        Sub["gemini-4-hydrogen (HIGH)<br/>(Vision Compare, PDF Extract, Drafting)"]
        PyEngine["Deterministic Python Decimal Engine<br/>(Telangana SoR 2026-27 · Zero Float Math)"]
        PDF["ReportLab PDF Generator"]
    end

    Owner -->|HTTPS / REST| Nginx
    Caretaker -->|WSS 16kHz PCM + 1FPS JPEG| Nginx
    Nginx --> FastAPI
    FastAPI --> Live
    FastAPI --> Orch
    Orch --> Sub
    Orch --> PyEngine
    Live --> PyEngine
    FastAPI --> PDF
```

### Verification & Reliability Proof
- **55/55 automated pytest tests passing**, including the 5-case mandatory reliability matrix:
  1. Valid comparable quotation (`within_reference_range`)
  2. Inflated line item (`above_reference_range`)
  3. Bundled/lump-sum (`needs_clarification`) & unmatched item (`unverified`)
  4. Blurry photo rejection (`unable_to_assess`, Laplacian sharpness guard)
  5. Quotation arithmetic mismatch detection
  - Plus composite anti-double-counting, owner workspace isolation (`403` / WS `4403`), multilingual Live instructions, and ReportLab PDF validation.
- **Live Gemini 4 + Gemini Live Smoke Test Verified:** Confirmed real `gemini-4-live` 24kHz PCM audio output with autonomous ADK tool calls (`get_baseline_context` + `lookup_live_sor_benchmark`) and `gemini-4-hydrogen` (`HIGH`) PDF extraction (`4/4` Telangana SoR codes matched).
- **Honest Provenance:** Every API response carries `execution_mode: "live_gemini" | "synthetic_fallback"`, and the MVP rate card is explicitly tagged `synthetic_mvp_benchmark`.

---

## 3. 2-Minute Demo Video Script

| Time | Screen / Action | What to Say |
| :--- | :--- | :--- |
| **0:00–0:20** | Open `/` on phone or desktop | *"Meet GharAudit AI — a remote property inspection and quotation audit copilot for NRI and remote homeowners in Hyderabad. Our rule is simple: Gemini understands the evidence, Python verifies the numbers, and the owner makes the decision."* |
| **0:20–0:45** | Open `/properties` → tap **Invite Caretaker** on `HYD-001` → open `/walkthrough/[token]` | *"From abroad, the owner generates a login-free Caretaker Walkthrough link and shares it on WhatsApp. The caretaker in Hyderabad opens it on their phone, picks Telugu, Hindi, or English, and starts a real-time Gemini 4 Live camera walkthrough."* |
| **0:45–1:15** | On `/live` → point camera at wall → tap **Capture & check** & ask for SoR rate | *"Gemini 4 Live watches the 1 FPS camera feed, coaches the caretaker in real time, runs sharpness checks before saving evidence frames, and calls our deterministic Python Telangana SoR engine so it never hallucinates rupee amounts aloud."* |
| **1:15–1:45** | Open `/audits/hyd-001` → drag **Before/After Slider**, tap **Defect Pins**, show **Pricing Audit** | *"Back in the owner's workspace, they drag the Before/After slider with clickable defect pins, inspect the contractor's ₹30,000 quotation audited in pure Python Decimal against Telangana SoR 2026–27 — flagging ₹23,200 in comparable pricing variance and unverified lump-sum plumbing."* |
| **1:45–2:00** | Tap **Download PDF Report** & **Send on WhatsApp** | *"In one tap, the owner downloads a branded PDF Audit Report and sends a polite, evidence-grounded clarification message to the contractor on WhatsApp. Inspect. Verify. Protect."* |

---

## 4. Pre-Submit Checklist for Kaggle
- [ ] Make GitHub repo public if required by Kaggle judges (`gh repo edit thirumaleshp/gharaudit-ai --visibility public --accept-visibility-change-consequences`) — `.env` is verified excluded (`git ls-files .env` is empty).
- [ ] Paste Section 2 into the Kaggle Writeup body and attach 2–3 screenshots (Live Studio, Before/After Slider + Defect Pins, Telangana SoR Pricing Audit / PDF Report).
- [ ] Attach the live Cloud Run URL: `https://gharaudit-ai-924559218781.asia-south1.run.app`.
- [ ] Record & attach your 2-minute demo video using Section 3 above.
