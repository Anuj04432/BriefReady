"""Hybrid extraction orchestrator: deterministic rules + optional verified LLM extraction."""

import json
import os
import urllib.error
import urllib.request
from dotenv import load_dotenv
from app.rules import extract_exclusions, run_deterministic_extraction
from app.schemas import AnalyzeResponse, EngineMode, EvidenceItem
from app.verifier import verify_and_assemble

load_dotenv()



_LLM_SYSTEM_PROMPT = (
    "You extract requirements from a client project request into strict JSON.\n"
    "RULES:\n"
    "1. NEVER invent or guess details not stated in the message.\n"
    "2. Every item MUST include an exact verbatim 'quote' copied character-for-character from the input.\n"
    "3. Return JSON with keys 'confirmed' and 'unclear' (arrays of objects with: "
    "pillar, title, detail, quote, risk_note, suggested_question, priority [1 or 2]).\n"
    "4. Valid pillars: 'Deliverable & Overview', 'Pages & Scope', 'Core Features', "
    "'Content & Assets Owner', 'Timeline & Deadline', 'Constraints & Budget', 'Definition of Done'."
)


_FALLBACK_MODELS = ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-lite-latest")


def _call_gemini_structured(raw_text: str, api_key: str, model: str) -> tuple[list[EvidenceItem], list[EvidenceItem]]:
    """Call Gemini REST API via stdlib urllib with strict JSON output; raises on failure."""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": f"{_LLM_SYSTEM_PROMPT}\n\nCLIENT REQUEST:\n{raw_text}"}
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    text_out = data["candidates"][0]["content"]["parts"][0]["text"]
    parsed = json.loads(text_out)

    conf_items: list[EvidenceItem] = []
    unc_items: list[EvidenceItem] = []

    for idx, row in enumerate(parsed.get("confirmed", []), start=1):
        conf_items.append(
            EvidenceItem(
                id=f"llm-c-{idx}",
                pillar=str(row.get("pillar", "Deliverable & Overview")),
                title=str(row.get("title", "Confirmed requirement")),
                detail=str(row.get("detail", "")),
                status="confirmed",
                quote=row.get("quote"),
                priority=int(row.get("priority", 1)) if str(row.get("priority", "1")) in {"1", "2", "3"} else 1,
            )
        )
    for idx, row in enumerate(parsed.get("unclear", []), start=1):
        unc_items.append(
            EvidenceItem(
                id=f"llm-u-{idx}",
                pillar=str(row.get("pillar", "Deliverable & Overview")),
                title=str(row.get("title", "Unclear wording")),
                detail=str(row.get("detail", "")),
                status="unclear",
                quote=row.get("quote"),
                risk_note=row.get("risk_note"),
                suggested_question=row.get("suggested_question"),
                priority=int(row.get("priority", 2)) if str(row.get("priority", "2")) in {"1", "2", "3"} else 2,
            )
        )
    return conf_items, unc_items


def analyze_request(raw_text: str, use_llm: bool = True) -> AnalyzeResponse:
    """Run extraction and pass all candidates through the programmatic quote-verification guardrail."""
    det_confirmed, det_unclear = run_deterministic_extraction(raw_text)
    exclusions = extract_exclusions(raw_text)
    engine_mode: EngineMode = "deterministic_rules"
    fallback_reason: str | None = None

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    primary_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"

    if use_llm and api_key:
        models_to_try = list(dict.fromkeys([primary_model, *_FALLBACK_MODELS]))
        last_error: str | None = None
        for model in models_to_try:
            try:
                llm_confirmed, llm_unclear = _call_gemini_structured(raw_text, api_key, model)
                det_confirmed = det_confirmed + llm_confirmed
                det_unclear = det_unclear + llm_unclear
                engine_mode = "hybrid_verified"
                last_error = None
                break
            except urllib.error.HTTPError as exc:
                last_error = f"HTTP {exc.code}"
                continue
            except TimeoutError:
                last_error = "timeout"
                continue
            except (urllib.error.URLError, KeyError, IndexError, ValueError):
                last_error = "service error"
                continue
        if engine_mode != "hybrid_verified" and last_error:
            fallback_reason = f"AI temporarily unavailable ({last_error}) — ran on deterministic rules."

    return verify_and_assemble(
        raw_text=raw_text,
        candidate_confirmed=det_confirmed,
        candidate_unclear=det_unclear,
        engine_mode=engine_mode,
        candidate_exclusions=exclusions,
        fallback_reason=fallback_reason,
    )
