# BriefReady — Project Brief Review

**Team:** `Code-Together` (Solo Submission — Anuj Wagmore)  
**Event:** CodeWarriors India 2026 — Round 2: The Build  
**Live Demo:** https://briefready-iulb.onrender.com *(Public — Zero Sign-In)*  
**Repository:** https://github.com/Anuj04432/BriefReady  

> **Turn unstructured client messages into honest, proof-backed project briefs without silent assumptions.**

---

## Problem & Core Principle
Freelancers and small teams frequently receive project requests over chat or email (for example: *"Build a modern website quickly"*) that leave out pages, features, content ownership, deadlines, and the definition of done. Guessing those gaps—or letting a tool silently invent them—creates misaligned expectations, scope creep, and unpaid rework.

**BriefReady** opens directly into a zero-login split-pane workbench where one pasted client request produces:
1. **Confirmed Requirements** (explicitly stated facts, each citing an exact phrase from the pasted request)
2. **Unclear Wording** (subjective terms like *"modern"*, *"simple"*, *"quickly"*, *"ASAP"*, *"budget friendly"* with risk explanations)
3. **Missing Decisions** (unsettled scope across 6 core pillars: Pages & Scope, Core Features, Content & Assets Owner, Timeline & Deadline, Constraints & Budget, Definition of Done)
4. **Editable Draft Brief & Deliverables Checklist** (populated solely from confirmed facts; unresolved fields stay visibly locked as `To be confirmed`)
5. **Prioritized Client Questions** (ranked `Ask First — Blocker` vs. `Good to Clarify`, ready to edit and copy for Email, Chat, or Markdown)

---

## Completed Features (Round 2)
- **Zero-Auth Split-Pane Workbench:** Opens straight into the working tool; built-in one-click sample requests (`Bakery Website`, `Booking App`, `Site Redesign`, `Dental Clinic Spec`) let anyone test the workflow immediately.
- **Programmatic Quote-Verification Guardrail (`app/verifier.py`):** Every `Confirmed` and `Unclear` point must match a verbatim character span `[start_idx, end_idx]` inside the pasted input. Any ungrounded claim is blocked from being marked `Confirmed`.
- **Click-to-Highlight Quote Traceability:** Clicking any `Confirmed` or `Unclear` card highlights and scrolls to the exact cited phrase inside the pinned original wording on the left.
- **Human-in-the-Loop Audit Overrides:** Users can confirm an `Unclear` or `Missing` item manually (using quick-pick chips or typing the answer from a client call), dismiss non-applicable missing pillars, and watch the Readiness Score and Draft Brief update live.
- **Inline-Editable Brief & Deliverables Checklist:** Edit all 7 brief sections inline (`To be confirmed` flips to `Confirmed` automatically when resolved), check/uncheck deliverables, toggle item statuses, and add/remove rows.
- **Prioritized Client Questions & Multi-Format Export:** Toggle questions on/off, edit wording inline, add custom questions, toggle option hints, copy in one click for **Email**, **WhatsApp/Chat**, or **Markdown**, and download `.md` files directly.
- **Explicit Exclusions & Guardrail Transparency:** Surfaces negated features/pages (*"no login, no payments"*) under **Excluded by Client (Out of Scope)**, shows when the guardrail blocks unverified AI claims (`rejected_unverified_count`), and includes a live **AI-assisted vs. Rules-only** toggle (`use_llm`) plus a character/word counter.
- **Local Browser Persistence:** Auto-saves edits in `localStorage` across refreshes with a single `Clear` reset button and zero server-side storage of client messages.

---

## Technology & Implementation Details
- **Backend:** Python 3.11, FastAPI, Uvicorn, Pydantic v2 (`app/main.py`, `app/schemas.py`)
- **Analysis & Guardrail Pipeline:**
  - `app/rules.py` — Deterministic vague-word lexicon, explicit deliverable/page/feature/date/content/constraint/DoD extractors, and 6-pillar missing-decision audit.
  - `app/verifier.py` — Substring & whitespace-normalized span verifier (`locate_quote_span`) and facts-only brief/checklist assembler (`verify_and_assemble`).
  - `app/extractor.py` — Hybrid orchestrator that loads `.env` via `python-dotenv`, runs deterministic Python rules out of the box, optionally augments extraction with a multi-model Gemini fallback chain (`GEMINI_MODEL` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-flash-lite-latest`, `8s` timeout each), and surfaces a plain-English `fallback_reason` if AI is temporarily unavailable.
- **Frontend UI:** FastAPI Jinja2 template (`templates/index.html`) + modular CSS design tokens (`static/css/tokens.css`, `static/css/app.css`) + Vanilla JavaScript (`static/js/app.js`).
- **Testing:** `pytest` + FastAPI `TestClient` (`tests/test_api_and_verifier.py` — 13 passing tests covering validation, negation/exclusions, Indian budgets & day-first dates, launch vs. asset date priority, vague requests, detailed specs, adversarial hallucination blocking, and UI availability).
- **Integrations:** None required (standalone web app).

---

## Changes Made Compared to the Original Round 1 Plan
1. **Accelerated 3 Planned Improvements Into Round 2:** In Round 1 we planned *click-to-highlight quote traceability*, *option-assisted questions*, and *inline editing + multi-format export* as progressive enhancements. We delivered all three inside Round 2 so the core judge workflow is immediately cohesive and practical.
2. **Added Character-Index Span Mapping (`start_idx`, `end_idx`):** Extended `EvidenceItem` and `locate_quote_span` so verified quotes carry exact non-overlapping indices for left-panel `<mark>` highlighting.
3. **Added Human Override & Dismiss Controls:** Added manual `Confirm / Resolve` drawers and `Dismiss / Restore` controls in the Audit tab, keeping manual confirmations clearly labeled separately from original-text quotes.
4. **Added Optional Hybrid Fallback:** Kept `GEMINI_API_KEY` completely optional with automatic fallback to pure deterministic Python rules so the live deployment never fails due to external API quotas or missing keys.

---

## Three Major Improvements Planned for Round 3
*(Meaningful product capabilities beyond visual polish)*
1. **Client Reply Re-Ingestion & Scope Diff Reconciliation:** Paste a client's follow-up reply alongside the original message so BriefReady automatically resolves matching `To be confirmed` fields into `Confirmed` with updated quote citations and renders a before/after scope diff.
2. **Domain-Specific Scoping Profiles:** Selectable project profiles (*Website*, *Web/Mobile App*, *UI/UX Design*, *API/Automation*) that tailor the missing-decision audit pillars and default deliverables checklist to the project type.
3. **Contradiction Detector & Printable Client Sign-Off Export:** Detect conflicting expectations inside the same message (e.g., *"simple MVP"* paired with *"multi-vendor marketplace in 5 days"*) and export a clean, printable client sign-off sheet (HTML/PDF).

---

## Run Locally (`uv`)
```powershell
git clone https://github.com/Anuj04432/BriefReady.git
cd BriefReady
uv venv .venv --python 3.11
uv pip install -r requirements.txt --python .venv\Scripts\python.exe --link-mode=copy
.\.venv\Scripts\Activate.ps1
pytest -v
uvicorn app.main:app --reload
```
Open `http://127.0.0.1:8000` in your browser.

## Deploy Publicly (Zero Sign-In)
- **Render:** Connect this GitHub repo as a Blueprint (`render.yaml` is included) or Web Service (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`).
- **Hugging Face Spaces (Docker) / Container Hosts:** `Dockerfile` exposes port `7860` (`PORT` env var supported).

---

## Submission Integrity & Tools Disclosure
- **Libraries & Frameworks:** FastAPI, Uvicorn, Pydantic v2, Jinja2, `python-dotenv`, `pytest`, `httpx`.
- **AI Assistance Disclosure:** AI coding assistance was used for planning, boilerplate scaffolding, CSS/JS authoring, and test generation under team direction and verification. The application's deterministic analysis engine and programmatic quote-verification guardrail were authored and verified via automated tests (`tests/test_api_and_verifier.py`).
