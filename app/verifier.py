"""Programmatic quote-verification guardrail and facts-only brief assembler."""

import re
from typing import Optional
from app.rules import (
    CORE_PILLARS,
    PILLAR_CONSTRAINTS,
    PILLAR_CONTENT,
    PILLAR_DEADLINE,
    PILLAR_DELIVERABLE,
    PILLAR_DOD,
    PILLAR_FEATURES,
    PILLAR_PAGES,
)
from app.schemas import (
    AnalyzeResponse,
    BriefDraft,
    ChecklistItem,
    ClientQuestion,
    EngineMode,
    EvidenceItem,
)


def locate_quote_span(raw_text: str, quote: Optional[str]) -> Optional[tuple[int, int, str]]:
    """
    Verify that `quote` exists verbatim (case-insensitive) inside `raw_text`.
    Returns (start_idx, end_idx, exact_substring_from_raw_text) or None if ungrounded.
    """
    if not quote:
        return None
    cleaned = quote.strip().strip('"\'“”‘’')
    if len(cleaned) < 2:
        return None

    idx = raw_text.lower().find(cleaned.lower())
    if idx != -1:
        end_idx = idx + len(cleaned)
        return idx, end_idx, raw_text[idx:end_idx]

    # Whitespace-collapsed regex fallback mapped strictly back to raw_text indices
    tokens = [re.escape(tok) for tok in cleaned.split()]
    if not tokens:
        return None
    pattern = r"\s+".join(tokens)
    match = re.search(pattern, raw_text, flags=re.IGNORECASE)
    if match:
        return match.start(), match.end(), raw_text[match.start():match.end()]

    return None


def _dedupe_items(items: list[EvidenceItem]) -> list[EvidenceItem]:
    seen: set[tuple[str, str]] = set()
    unique: list[EvidenceItem] = []
    for item in items:
        key = (item.pillar, (item.quote or item.title).strip().lower())
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


def _join_pillar_details(items: list[EvidenceItem], pillar: str) -> str:
    matches = [i.quote or i.detail for i in items if i.pillar == pillar]
    if not matches:
        return "To be confirmed"
    return " | ".join(dict.fromkeys(matches))


def verify_and_assemble(
    raw_text: str,
    candidate_confirmed: list[EvidenceItem],
    candidate_unclear: list[EvidenceItem],
    engine_mode: EngineMode,
    candidate_exclusions: Optional[list[EvidenceItem]] = None,
    fallback_reason: Optional[str] = None,
) -> AnalyzeResponse:
    """
    Enforce epistemic honesty:
    1. Reject any Confirmed or Unclear item whose quote does not exist in raw_text.
    2. Compute Missing decisions across the 6 core scoping pillars.
    3. Assemble Draft Brief & Checklist using ONLY verified Confirmed items (unresolved = 'To be confirmed').
    4. Compile a short, prioritized list of client questions.
    """
    verified_confirmed: list[EvidenceItem] = []
    verified_unclear: list[EvidenceItem] = []
    rejected_count = 0

    for item in candidate_confirmed:
        span = locate_quote_span(raw_text, item.quote)
        if span is None:
            rejected_count += 1
            continue
        start_idx, end_idx, exact_quote = span
        verified_confirmed.append(
            item.model_copy(
                update={
                    "status": "confirmed",
                    "quote": exact_quote,
                    "start_idx": start_idx,
                    "end_idx": end_idx,
                }
            )
        )

    for item in candidate_unclear:
        span = locate_quote_span(raw_text, item.quote)
        if span is None:
            rejected_count += 1
            continue
        start_idx, end_idx, exact_quote = span
        verified_unclear.append(
            item.model_copy(
                update={
                    "status": "unclear",
                    "quote": exact_quote,
                    "start_idx": start_idx,
                    "end_idx": end_idx,
                }
            )
        )

    verified_confirmed = _dedupe_items(verified_confirmed)
    verified_unclear = _dedupe_items(verified_unclear)

    verified_exclusions: list[EvidenceItem] = []
    for item in candidate_exclusions or []:
        span = locate_quote_span(raw_text, item.quote)
        if span is None:
            continue
        start_idx, end_idx, exact_quote = span
        verified_exclusions.append(
            item.model_copy(
                update={
                    "quote": exact_quote,
                    "start_idx": start_idx,
                    "end_idx": end_idx,
                }
            )
        )
    verified_exclusions = _dedupe_items(verified_exclusions)

    confirmed_pillars = {item.pillar for item in verified_confirmed}
    missing_items: list[EvidenceItem] = []
    for idx, meta in enumerate(CORE_PILLARS, start=1):
        if meta.pillar not in confirmed_pillars:
            missing_items.append(
                EvidenceItem(
                    id=f"miss-{idx}",
                    pillar=meta.pillar,
                    title=meta.missing_title,
                    detail=meta.missing_detail,
                    status="missing",
                    quote=None,
                    risk_note=meta.risk_note,
                    suggested_question=meta.question,
                    question_options=list(meta.options),
                    priority=meta.priority,
                )
            )

    # Readiness Score: weighted across the 6 core pillars + deliverable presence minus unclear penalties
    covered_core = len([p for p in CORE_PILLARS if p.pillar in confirmed_pillars])
    base_score = round((covered_core / len(CORE_PILLARS)) * 85)
    if PILLAR_DELIVERABLE in confirmed_pillars:
        base_score += 15
    penalty = min(len(verified_unclear) * 6, 30)
    readiness_score = max(0, min(100, base_score - penalty))

    if readiness_score >= 75:
        readiness_label = "Strong Brief — Ready to Confirm"
    elif readiness_score >= 40:
        readiness_label = "Partially Defined — Clarify Before Quoting"
    else:
        readiness_label = "Low Readiness — High Scope Risk"

    # Build facts-only BriefDraft
    deliverable_quotes = [
        i.quote for i in verified_confirmed if i.pillar == PILLAR_DELIVERABLE and i.quote
    ]
    overview = (
        f'Confirmed request based on client wording: "{deliverable_quotes[0]}".'
        if deliverable_quotes
        else "Deliverable scope: To be confirmed."
    )

    confirmed_scope = [
        f'{i.title} ("{i.quote}")' for i in verified_confirmed if i.quote
    ]

    brief = BriefDraft(
        project_overview=overview,
        confirmed_scope=confirmed_scope,
        pages_and_structure=_join_pillar_details(verified_confirmed, PILLAR_PAGES),
        core_features=_join_pillar_details(verified_confirmed, PILLAR_FEATURES),
        timeline_and_deadline=_join_pillar_details(verified_confirmed, PILLAR_DEADLINE),
        content_and_assets_owner=_join_pillar_details(verified_confirmed, PILLAR_CONTENT),
        constraints_and_budget=_join_pillar_details(verified_confirmed, PILLAR_CONSTRAINTS),
        definition_of_done=_join_pillar_details(verified_confirmed, PILLAR_DOD),
    )

    # Build Deliverables Checklist (Confirmed items + explicit To be confirmed items for missing pillars)
    checklist: list[ChecklistItem] = []
    for idx, item in enumerate(verified_confirmed, start=1):
        checklist.append(
            ChecklistItem(
                id=f"chk-c-{idx}",
                label=item.title,
                status="Confirmed",
                source_quote=item.quote,
                done=False,
            )
        )
    for idx, miss in enumerate(missing_items, start=1):
        checklist.append(
            ChecklistItem(
                id=f"chk-m-{idx}",
                label=f"{miss.pillar}: {miss.missing_title if hasattr(miss, 'missing_title') else miss.title}",
                status="To be confirmed",
                source_quote=None,
                done=False,
            )
        )

    # Compile prioritized client questions (Blockers first, avoid duplicate pillars when missing already asks it)
    questions: list[ClientQuestion] = []
    seen_q_text: set[str] = set()

    # Priority 1 unclear items first (e.g. "modern", "quickly", "ASAP")
    combined_gaps = sorted(
        verified_unclear + missing_items,
        key=lambda x: (x.priority, 0 if x.status == "unclear" else 1),
    )
    for idx, gap in enumerate(combined_gaps, start=1):
        if not gap.suggested_question:
            continue
        q_norm = gap.suggested_question.strip().lower()
        if q_norm in seen_q_text:
            continue
        seen_q_text.add(q_norm)
        questions.append(
            ClientQuestion(
                id=f"q-{idx}",
                tier="blocker" if gap.priority == 1 else "clarify",
                pillar=gap.pillar,
                question=gap.suggested_question,
                options=gap.question_options,
                linked_item_id=gap.id,
            )
        )
        if len(questions) >= 7:
            break

    return AnalyzeResponse(
        original_text=raw_text,
        readiness_score=readiness_score,
        readiness_label=readiness_label,
        confirmed=verified_confirmed,
        unclear=verified_unclear,
        missing=missing_items,
        exclusions=verified_exclusions,
        brief=brief,
        checklist=checklist,
        questions=questions,
        engine_mode=engine_mode,
        rejected_unverified_count=rejected_count,
        fallback_reason=fallback_reason,
    )
