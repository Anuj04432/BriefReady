"""Deterministic rule engine for BriefReady: explicit facts, vague terms, and missing scope pillars."""

from dataclasses import dataclass
import re
from app.schemas import EvidenceItem


PILLAR_PAGES = "Pages & Scope"
PILLAR_FEATURES = "Core Features"
PILLAR_CONTENT = "Content & Assets Owner"
PILLAR_DEADLINE = "Timeline & Deadline"
PILLAR_CONSTRAINTS = "Constraints & Budget"
PILLAR_DOD = "Definition of Done"
PILLAR_DELIVERABLE = "Deliverable & Overview"


@dataclass(frozen=True)
class VagueRule:
    pattern: str
    pillar: str
    title: str
    risk_note: str
    question: str
    options: tuple[str, ...]
    priority: int = 2


VAGUE_RULES: tuple[VagueRule, ...] = (
    VagueRule(
        pattern=r"\bmodern\b",
        pillar=PILLAR_DELIVERABLE,
        title='Subjective style term: "modern"',
        risk_note='"Modern" means different things to different clients (minimalist editorial, bold SaaS, or animated showcase) and causes visual rework.',
        question='When you say "modern", do you have 1–2 reference websites whose style you like?',
        options=("Minimalist & text-focused", "Visual / photo-heavy", "I can share 2 example links"),
        priority=2,
    ),
    VagueRule(
        pattern=r"\b(?:simple|basic|nothing too complicated|lightweight)\b",
        pillar=PILLAR_PAGES,
        title="Undefined complexity boundary",
        risk_note="What feels 'simple' to a client often still assumes multiple screens, admin tools, or integrations under the hood.",
        question='To make sure we align on "simple", which essential pages or user actions must be included in version 1?',
        options=("1–3 static info pages", "4–6 pages + contact form", "Interactive tool / dashboard"),
        priority=1,
    ),
    VagueRule(
        pattern=r"\b(?:clean|cleaner|sleek|nice|professional|polished)\b",
        pillar=PILLAR_DELIVERABLE,
        title="Unmeasured design expectation",
        risk_note="Adjectives like 'clean' or 'cleaner' do not specify whether layout, typography, branding, or copy also need to change.",
        question="Which parts of the current look feel cluttered, and are you providing brand colors/fonts or should we propose them?",
        options=("Keep current brand colors/logo", "Refresh full visual style", "Share reference sites"),
        priority=2,
    ),
    VagueRule(
        pattern=r"\b(?:quickly|asap|fast|soon|urgent|urgently|right away)\b",
        pillar=PILLAR_DEADLINE,
        title="Urgent but unquantified timeline",
        risk_note="Words like 'quickly' or 'ASAP' can mean 48 hours to a client and 3 weeks to a builder.",
        question="What exact calendar date do you need this live, and is there a fixed event or launch driving that date?",
        options=("Within 1 week", "Within 2–3 weeks", "Flexible — share exact target date"),
        priority=1,
    ),
    VagueRule(
        pattern=r"\b(?:next week|next month|this month|this week|end of the month)\b",
        pillar=PILLAR_DEADLINE,
        title="Relative timeframe without a fixed date",
        risk_note="Relative dates create ambiguity around kickoff day, review windows, and exact launch date.",
        question="Which exact date (and timezone) should we treat as the target launch deadline?",
        options=("First week of the period", "End of the period", "Share exact calendar date"),
        priority=1,
    ),
    VagueRule(
        pattern=r"\b(?:budget[- ]friendly|affordable|cheap|reasonable price|low cost)\b",
        pillar=PILLAR_CONSTRAINTS,
        title="Undefined budget range",
        risk_note="Without a rough budget range, it is impossible to recommend custom builds vs. lightweight templates.",
        question="What approximate budget range are you targeting so we can recommend the right scope for it?",
        options=("Under $500 / ₹40k", "$500–$1,500 / ₹40k–₹1.2L", "$1,500+ / Open to quote"),
        priority=1,
    ),
    VagueRule(
        pattern=r"\b(?:similar to|like)\s+[A-Za-z0-9][A-Za-z0-9._-]*(?:\s+(?!with\b|and\b|for\b|but\b|by\b|in\b|on\b|under\b|budget\b)[A-Za-z0-9._-]+)?",
        pillar=PILLAR_FEATURES,
        title="Broad product comparison",
        risk_note="Referencing an established product doesn't clarify which 20% of its features you actually need for v1.",
        question="Which 2–3 specific workflows from that reference product are must-haves for your launch?",
        options=("Core booking/action flow only", "Include user accounts & notifications", "Full parity (higher scope)"),
        priority=1,
    ),
    VagueRule(
        pattern=r"\b(?:user[- ]friendly|easy to use|easy for customers|intuitive|seamless)\b",
        pillar=PILLAR_FEATURES,
        title="Unverified usability goal",
        risk_note="States an outcome ('easy for customers') without naming the specific customer journey (e.g., menu lookup, checkout, booking).",
        question="What is the #1 action a customer should be able to complete on the site in under 30 seconds?",
        options=("Contact / submit inquiry", "Browse menu / catalog", "Book or pay online"),
        priority=2,
    ),
    VagueRule(
        pattern=r"\b(?:if possible|maybe|etc\.?|and more|and stuff|something like that)\b",
        pillar=PILLAR_PAGES,
        title="Open-ended scope qualifier",
        risk_note="Phrases like 'if possible' or 'etc.' hide optional features that may later be treated as mandatory.",
        question="Should items mentioned as optional ('if possible' / 'etc.') be included in the initial milestone or deferred to phase 2?",
        options=("Must-have for launch", "Nice-to-have if budget allows", "Defer to Phase 2"),
        priority=2,
    ),
)


@dataclass(frozen=True)
class PillarMeta:
    pillar: str
    missing_title: str
    missing_detail: str
    risk_note: str
    question: str
    options: tuple[str, ...]
    priority: int


CORE_PILLARS: tuple[PillarMeta, ...] = (
    PillarMeta(
        pillar=PILLAR_PAGES,
        missing_title="Page count & site/app structure",
        missing_detail="No specific pages, screens, or sections are listed in the request.",
        risk_note="Estimating effort accurately is impossible without knowing whether this is 1 landing page or 8+ screens.",
        question="Which specific pages or screens do you need at launch (e.g., Home, About, Services, Contact)?",
        options=("Single landing page", "3–5 standard pages", "Custom multi-screen app"),
        priority=1,
    ),
    PillarMeta(
        pillar=PILLAR_FEATURES,
        missing_title="Core features & functional actions",
        missing_detail="No concrete interactive features (forms, booking, payments, login, integrations) are confirmed.",
        risk_note="Hidden functional expectations—like e-commerce or booking—dramatically change build time.",
        question="What specific actions must users be able to perform (e.g., contact form, online booking, payments, login)?",
        options=("Information + contact form only", "Booking / lead capture", "Accounts / payments"),
        priority=1,
    ),
    PillarMeta(
        pillar=PILLAR_CONTENT,
        missing_title="Content, copy & media ownership",
        missing_detail="The request does not state who will write text, supply photos/videos, or provide brand assets.",
        risk_note="Waiting on client copy and photos is the #1 cause of freelance project delays.",
        question="Will you provide all text, logo files, and images before we start, or do you need content creation included?",
        options=("Client provides all text & photos", "Client provides logo; placeholder copy needed", "Need full copywriting & sourcing"),
        priority=1,
    ),
    PillarMeta(
        pillar=PILLAR_DEADLINE,
        missing_title="Confirmed target launch date",
        missing_detail="No concrete calendar deadline or milestone schedule is stated.",
        risk_note="Without an agreed date and feedback turnaround window, launch expectations diverge immediately.",
        question="What is your target launch date, and how quickly can you review drafts during the build?",
        options=("Fixed date (please specify)", "2–4 weeks from kickoff", "Flexible timeline"),
        priority=1,
    ),
    PillarMeta(
        pillar=PILLAR_CONSTRAINTS,
        missing_title="Budget, hosting & technical constraints",
        missing_detail="No budget range, platform preference, domain/hosting ownership, or CMS constraint is specified.",
        risk_note="Choosing a tech stack or hosting setup without knowing constraints can require rebuilding later.",
        question="Do you already have a domain, hosting, or preferred platform/CMS, and what budget range are we working within?",
        options=("Already have domain/hosting", "Need fresh setup & recommendations", "Preferred CMS / stack"),
        priority=2,
    ),
    PillarMeta(
        pillar=PILLAR_DOD,
        missing_title="Definition of done & sign-off criteria",
        missing_detail="No acceptance criteria or approval process is defined for marking the project complete.",
        risk_note="Without an explicit definition of done, revision cycles can stretch indefinitely.",
        question="How will we confirm the project is ready to launch (e.g., staging link review, mobile check, final sign-off)?",
        options=("Staging review + 1–2 revision rounds", "Checklist sign-off before go-live", "Other approval process"),
        priority=2,
    ),
)


def _extract_clause(raw_text: str, start: int, end: int) -> str:
    """Return a clean, readable verbatim substring surrounding [start, end] inside raw_text."""
    clause_start = start
    while clause_start > 0 and raw_text[clause_start - 1] not in ".!?\n;":
        clause_start -= 1
    clause_end = end
    while clause_end < len(raw_text) and raw_text[clause_end] not in ".!?\n;":
        clause_end += 1
    snippet = raw_text[clause_start:clause_end].strip(" \t\r\n,;:-")
    if 0 < len(snippet) <= 130:
        return snippet
    return raw_text[start:end].strip()


def _is_negated_in_clause(raw_text: str, start: int) -> bool:
    """Return True if the match at `start` is governed by a negation in its sentence clause."""
    clause_start = start
    while clause_start > 0 and raw_text[clause_start - 1] not in ".!?\n;":
        clause_start -= 1
    prefix = raw_text[clause_start:start].lower()
    # Reset negation if a contrast conjunction appears closer to the term
    for conj in (" but ", " however ", " except "):
        pos = prefix.rfind(conj)
        if pos != -1:
            prefix = prefix[pos + len(conj):]
    return bool(re.search(r"\b(?:no|not|without|don'?t\s+need|do\s+not\s+need|exclude|skip)\b", prefix))


def run_deterministic_extraction(raw_text: str) -> tuple[list[EvidenceItem], list[EvidenceItem]]:
    """Extract candidate Confirmed and Unclear EvidenceItems using deterministic patterns."""
    confirmed: list[EvidenceItem] = []
    unclear: list[EvidenceItem] = []
    counter = 0

    def next_id(prefix: str) -> str:
        nonlocal counter
        counter += 1
        return f"{prefix}-{counter}"

    # 1. Deliverables & domain (quote the deliverable noun phrase cleanly, not unrelated vague words)
    deliverable_patterns = [
        (
            r"\b(?:e-?commerce\s+(?:website|site|store)|online\s+store|web\s+app(?:lication)?|"
            r"mobile\s+app|booking\s+app|landing\s+page|portfolio\s+site|marketing\s+website|"
            r"website|web\s+site|current\s+site|existing\s+site|site\s+redesign|redesign|dashboard|api)"
            r"(?:\s+for\s+(?:our|the|a)?\s*[A-Za-z0-9 &'-]{2,25}?(?=\s+(?:quickly|asap|soon|fast|today|by|in|within|under|with)\b|[.,!?\n]|$))?",
            "Deliverable",
        ),
    ]
    for pat, label in deliverable_patterns:
        for m in re.finditer(pat, raw_text, flags=re.IGNORECASE):
            quote = m.group(0).strip(" \t\r\n,;:-")
            confirmed.append(
                EvidenceItem(
                    id=next_id("conf"),
                    pillar=PILLAR_DELIVERABLE,
                    title=f"{label}: {quote}",
                    detail=f"Client explicitly requested: {quote}.",
                    status="confirmed",
                    quote=quote,
                    priority=1,
                )
            )
            break

    # 2. Explicit page counts or named pages
    page_count_match = re.search(
        r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*[- ]?\s*pages?\b(?:\s*\([^)]{1,100}\))?",
        raw_text,
        flags=re.IGNORECASE,
    )
    if page_count_match:
        quote = page_count_match.group(0).strip()
        confirmed.append(
            EvidenceItem(
                id=next_id("conf"),
                pillar=PILLAR_PAGES,
                title="Page count & structure specified",
                detail=f"Explicit page scope stated: {quote}.",
                status="confirmed",
                quote=quote,
                priority=1,
            )
        )
    else:
        named_page_matches = [
            m
            for m in re.finditer(
                r"\b(?:home|about(?:\s+us)?|services|pricing|contact(?:\s+us)?|blog|menu|faq|checkout|login)\s*(?:page|section)?\b",
                raw_text,
                flags=re.IGNORECASE,
            )
            if not _is_negated_in_clause(raw_text, m.start())
        ]
        if len(named_page_matches) >= 2:
            first_m = named_page_matches[0]
            quote = _extract_clause(raw_text, first_m.start(), first_m.end())
            unique_pages = dict.fromkeys(m.group(0).strip() for m in named_page_matches)
            confirmed.append(
                EvidenceItem(
                    id=next_id("conf"),
                    pillar=PILLAR_PAGES,
                    title="Named pages referenced",
                    detail=f"Pages mentioned: {', '.join(unique_pages)}.",
                    status="confirmed",
                    quote=quote,
                    priority=1,
                )
            )

    # 3. Explicit features / actions (skip negated mentions such as "no login, no payments")
    feature_regex = (
        r"\b(?:"
        r"contact\s+form|appointment\s+request\s+form|booking\s+form|online\s+booking|"
        r"user\s+login|login|authentication|sign[- ]?up|notifications?|email\s+alerts?|"
        r"stripe\s+checkout|payment\s+gateway|payments?|checkout|cart|"
        r"google\s+maps\s+embed|search|admin\s+panel|cms|analytics|mobile[- ]responsive|mobile\s+friendly"
        r")\b"
    )
    seen_features: set[str] = set()
    for m in re.finditer(feature_regex, raw_text, flags=re.IGNORECASE):
        if _is_negated_in_clause(raw_text, m.start()):
            continue
        feat = m.group(0).strip()
        key = feat.lower()
        if key in seen_features:
            continue
        seen_features.add(key)
        confirmed.append(
            EvidenceItem(
                id=next_id("conf"),
                pillar=PILLAR_FEATURES,
                title=f"Feature requested: {feat}",
                detail=f"Explicit functional requirement stated: {feat}.",
                status="confirmed",
                quote=feat,
                priority=1,
            )
        )

    # 4. Explicit calendar deadlines or durations (month-first & day-first; skip asset-delivery dates)
    month_pat = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
    date_pat = rf"(?:{month_pat}\s+\d{{1,2}}(?:,?\s+\d{{4}})?|\d{{1,2}}\s+{month_pat}(?:,?\s+\d{{4}})?)"
    deadline_regex = (
        rf"\b(?:"
        rf"(?:target\s+launch(?:\s+date)?(?:\s+is)?|launch(?:\s+date)?(?:\s+is)?|live\s+by|deadline(?:\s+is)?|due(?:\s+date)?(?:\s+is)?)\s+{date_pat}"
        rf"|(?:by|before)\s+{date_pat}"
        rf"|(?:in|within)\s+\d+\s+(?:days?|weeks?|months?)"
        rf"|\d{{4}}-\d{{2}}-\d{{2}}"
        rf"|by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)"
        rf")\b"
    )
    deadline_matches = []
    for m in re.finditer(deadline_regex, raw_text, flags=re.IGNORECASE):
        clause = _extract_clause(raw_text, m.start(), m.end())
        clause_low = clause.lower()
        is_asset_clause = bool(
            re.search(r"\b(?:copy|photos?|images?|logo|assets?|content)\b", clause_low)
            and re.search(r"\b(?:send|supply|provide|share|upload|sent)\b", clause_low)
            and not re.search(r"\b(?:launch|live|deadline|go[- ]live)\b", clause_low)
        )
        if not is_asset_clause:
            deadline_matches.append((m, clause))

    if deadline_matches:
        preferred, quote = next(
            (
                pair
                for pair in deadline_matches
                if any(k in pair[0].group(0).lower() for k in ("launch", "live", "deadline", "due"))
            ),
            deadline_matches[0],
        )
        confirmed.append(
            EvidenceItem(
                id=next_id("conf"),
                pillar=PILLAR_DEADLINE,
                title="Explicit timeline / deadline",
                detail=f"Concrete date or timeframe stated: {preferred.group(0).strip()}.",
                status="confirmed",
                quote=quote,
                priority=1,
            )
        )

    # 5. Content / asset ownership
    content_regex = (
        r"\b(?:we|client|our\s+team|i|you)\s+(?:will\s+)?(?:supply|provide|send|share|upload|deliver|write|handle|create)\s+"
        r"(?:all\s+)?(?:the\s+)?(?:copy|text|content|photos?|images?|logo(?:\s+files?)?|assets?|branding)\b[^.!?\n]*"
    )
    cm = re.search(content_regex, raw_text, flags=re.IGNORECASE)
    if cm:
        quote = cm.group(0).strip(" \t\r\n,;.")
        confirmed.append(
            EvidenceItem(
                id=next_id("conf"),
                pillar=PILLAR_CONTENT,
                title="Content & asset responsibility stated",
                detail=f"Ownership clarified in request: {quote}.",
                status="confirmed",
                quote=quote,
                priority=1,
            )
        )

    # 6. Budget / technical / preservation constraints
    constraint_patterns = [
        r"\bbudget\s*(?:is|of|:)?\s*(?:\$|₹|€|£|Rs\.?|USD|INR)?\s*[\d,]+(?:\s*(?:k|USD|INR))?\b",
        r"\b(?:under|max(?:imum)?|up\s+to)\s+(?:\$|₹|€|£|Rs\.?|USD|INR)\s*[\d,]+(?:\s*(?:k|USD|INR))?\b",
        r"\b(?:hosted\s+on|using|built\s+(?:in|with)|on)\s+(?:vercel|netlify|render|aws|wordpress|shopify|webflow|next\.?js|react|fastapi|python)(?:[^.!?\n]|\.(?:js|ts|py|io))*",
        r"\balready\s+have\s+(?:a\s+|an\s+|our\s+)?(?:wordpress|shopify|webflow|vercel|netlify|aws|domain|hosting)(?:\s+hosting)?\b",
        r"\bkeep\s+(?:our\s+)?existing\s+[a-z0-9-]{2,20}\b",
    ]
    for pat in constraint_patterns:
        for m in re.finditer(pat, raw_text, flags=re.IGNORECASE):
            quote = m.group(0).strip(" \t\r\n,;.")
            confirmed.append(
                EvidenceItem(
                    id=next_id("conf"),
                    pillar=PILLAR_CONSTRAINTS,
                    title="Technical or budget constraint",
                    detail=f"Explicit constraint stated: {quote}.",
                    status="confirmed",
                    quote=quote,
                    priority=2,
                )
            )

    # 7. Definition of done / approval criteria
    dod_regex = r"\b(?:done\s+means|sign[- ]?off|approval|acceptance\s+testing|tested\s+across|before\s+dns\s+cutover|staging\s+review)\b[^.!?\n]*"
    dod_m = re.search(dod_regex, raw_text, flags=re.IGNORECASE)
    if dod_m:
        quote = _extract_clause(raw_text, dod_m.start(), dod_m.end())
        confirmed.append(
            EvidenceItem(
                id=next_id("conf"),
                pillar=PILLAR_DOD,
                title="Acceptance / sign-off criteria stated",
                detail=f"Definition of done referenced: {quote}.",
                status="confirmed",
                quote=quote,
                priority=2,
            )
        )

    # 8. Vague wording rules
    seen_quotes: set[str] = set()
    for rule in VAGUE_RULES:
        for m in re.finditer(rule.pattern, raw_text, flags=re.IGNORECASE):
            exact_phrase = m.group(0).strip()
            norm = exact_phrase.lower()
            if norm in seen_quotes:
                continue
            seen_quotes.add(norm)
            unclear.append(
                EvidenceItem(
                    id=next_id("unc"),
                    pillar=rule.pillar,
                    title=rule.title,
                    detail=f'Phrase "{exact_phrase}" needs concrete clarification before work begins.',
                    status="unclear",
                    quote=exact_phrase,
                    risk_note=rule.risk_note,
                    suggested_question=rule.question,
                    question_options=list(rule.options),
                    priority=rule.priority,
                )
            )

    return confirmed, unclear


def extract_exclusions(raw_text: str) -> list[EvidenceItem]:
    """Capture explicitly negated features or pages so they surface as Out of Scope."""
    exclusions: list[EvidenceItem] = []
    seen: set[str] = set()
    exclusion_pattern = (
        r"\b(?:"
        r"contact\s+form|appointment\s+request\s+form|booking\s+form|online\s+booking|"
        r"user\s+login|login|authentication|sign[- ]?up|notifications?|email\s+alerts?|"
        r"stripe\s+checkout|payment\s+gateway|payments?|checkout|cart|"
        r"google\s+maps\s+embed|search|admin\s+panel|cms|analytics|blog|menu|faq"
        r")\b"
    )
    counter = 0
    for m in re.finditer(exclusion_pattern, raw_text, flags=re.IGNORECASE):
        if not _is_negated_in_clause(raw_text, m.start()):
            continue
        term = m.group(0).strip()
        key = term.lower()
        if key in seen:
            continue
        seen.add(key)
        counter += 1
        quote = _extract_clause(raw_text, m.start(), m.end())
        exclusions.append(
            EvidenceItem(
                id=f"excl-{counter}",
                pillar=PILLAR_FEATURES,
                title=f"Excluded: {term}",
                detail=f'Client explicitly ruled out "{term}" from scope.',
                status="confirmed",
                quote=quote,
                priority=3,
            )
        )
    return exclusions
