"""Phase 1 tests for BriefReady API, rule engine, and quote-verification guardrail."""

from fastapi.testclient import TestClient
from app.main import app
from app.schemas import EvidenceItem
from app.verifier import locate_quote_span, verify_and_assemble


client = TestClient(app)


def test_health_and_samples() -> None:
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    samples = client.get("/api/samples")
    assert samples.status_code == 200
    data = samples.json()
    assert len(data) == 4
    assert all("id" in s and "text" in s for s in data)


def test_validation_rejects_blank_and_whitespace() -> None:
    res_empty = client.post("/api/analyze", json={"raw_text": ""})
    assert res_empty.status_code == 422

    res_ws = client.post("/api/analyze", json={"raw_text": "   \n\t  "})
    assert res_ws.status_code == 422


def test_vague_prompt_never_invents_missing_details() -> None:
    raw = "Build a modern website quickly"
    res = client.post("/api/analyze", json={"raw_text": raw, "use_llm": False})
    assert res.status_code == 200
    body = res.json()

    assert body["original_text"] == raw
    assert body["engine_mode"] == "deterministic_rules"
    assert len(body["confirmed"]) == 1
    assert "website" in body["confirmed"][0]["quote"].lower()

    unclear_quotes = {u["quote"].lower() for u in body["unclear"]}
    assert "modern" in unclear_quotes
    assert "quickly" in unclear_quotes

    # All 6 core pillars must remain Missing (not guessed)
    assert len(body["missing"]) == 6
    brief = body["brief"]
    assert brief["pages_and_structure"] == "To be confirmed"
    assert brief["core_features"] == "To be confirmed"
    assert brief["timeline_and_deadline"] == "To be confirmed"
    assert brief["content_and_assets_owner"] == "To be confirmed"
    assert brief["constraints_and_budget"] == "To be confirmed"
    assert brief["definition_of_done"] == "To be confirmed"

    assert len(body["questions"]) >= 4
    assert body["readiness_score"] < 40


def test_detailed_spec_extracts_all_pillars_with_exact_quotes() -> None:
    samples = client.get("/api/samples").json()
    detailed = next(s for s in samples if s["id"] == "detailed-clinic")

    res = client.post("/api/analyze", json={"raw_text": detailed["text"], "use_llm": False})
    assert res.status_code == 200
    body = res.json()

    assert body["readiness_score"] >= 80
    assert len(body["missing"]) == 0
    assert body["brief"]["pages_and_structure"] != "To be confirmed"
    assert body["brief"]["core_features"] != "To be confirmed"
    assert "January 20, 2027" in body["brief"]["timeline_and_deadline"]
    assert body["brief"]["content_and_assets_owner"] != "To be confirmed"
    assert "$1,800" in body["brief"]["constraints_and_budget"]
    assert body["brief"]["definition_of_done"] != "To be confirmed"

    # Every Confirmed item must carry verified indices inside original_text
    for item in body["confirmed"]:
        assert item["start_idx"] is not None
        assert item["end_idx"] is not None
        sliced = detailed["text"][item["start_idx"]:item["end_idx"]]
        assert sliced.lower() == item["quote"].lower()


def test_quote_verifier_blocks_hallucinated_claims() -> None:
    raw = "Build a modern website quickly"
    hallucinated = [
        EvidenceItem(
            id="fake-1",
            pillar="Pages & Scope",
            title="5 pages invented",
            detail="Invented 5 pages.",
            status="confirmed",
            quote="5 pages including checkout",
            priority=1,
        ),
        EvidenceItem(
            id="fake-2",
            pillar="Timeline & Deadline",
            title="Deadline invented",
            detail="Invented deadline.",
            status="confirmed",
            quote=None,
            priority=1,
        ),
        EvidenceItem(
            id="real-1",
            pillar="Deliverable & Overview",
            title="Website",
            detail="Website requested.",
            status="confirmed",
            quote="website",
            priority=1,
        ),
    ]

    result = verify_and_assemble(
        raw_text=raw,
        candidate_confirmed=hallucinated,
        candidate_unclear=[],
        engine_mode="hybrid_verified",
    )

    assert result.rejected_unverified_count == 2
    assert len(result.confirmed) == 1
    assert result.confirmed[0].quote == "website"
    assert result.brief.pages_and_structure == "To be confirmed"
    assert result.brief.timeline_and_deadline == "To be confirmed"


def test_locate_quote_span_handles_whitespace() -> None:
    raw = "Need a   simple\nbooking app ASAP."
    span = locate_quote_span(raw, "simple booking app")
    assert span is not None
    start, end, exact = span
    assert raw[start:end] == exact
    assert "booking app" in exact


def test_ui_homepage_and_static_assets_accessible_without_auth() -> None:
    home = client.get("/")
    assert home.status_code == 200
    assert "text/html" in home.headers["content-type"]
    assert "BriefReady" in home.text
    assert "Bakery Website" in home.text
    assert "save-indicator" in home.text
    assert "toast-banner" in home.text

    for asset in ("/static/css/tokens.css", "/static/css/app.css", "/static/js/app.js"):
        res = client.get(asset)
        assert res.status_code == 200

    js_res = client.get("/static/js/app.js")
    assert "briefready_draft_v1" in js_res.text
    assert "copyToClipboard" in js_res.text
    assert "promoteGapToConfirmed" in js_res.text


def test_negated_features_and_pages_are_not_confirmed() -> None:
    raw = "Build a simple website. No login, no payments, and no blog needed."
    res = client.post("/api/analyze", json={"raw_text": raw, "use_llm": False})
    assert res.status_code == 200
    body = res.json()
    confirmed_quotes = [c["quote"].lower() for c in body["confirmed"]]
    assert "login" not in confirmed_quotes
    assert "payments" not in confirmed_quotes
    assert body["brief"]["pages_and_structure"] == "To be confirmed"
    assert body["brief"]["core_features"] == "To be confirmed"


def test_indian_budget_day_first_date_share_and_existing_hosting() -> None:
    raw = (
        "Need an online store for kurtis under ₹30,000 by 15 January 2027. "
        "Client will share photos. We already have WordPress hosting."
    )
    res = client.post("/api/analyze", json={"raw_text": raw, "use_llm": False})
    assert res.status_code == 200
    body = res.json()
    assert "15 January 2027" in body["brief"]["timeline_and_deadline"]
    assert "share photos" in body["brief"]["content_and_assets_owner"].lower()
    assert "30,000" in body["brief"]["constraints_and_budget"]
    assert "wordpress hosting" in body["brief"]["constraints_and_budget"].lower()

    rs_res = client.post(
        "/api/analyze",
        json={"raw_text": "Landing page needed. Budget is Rs 15,000.", "use_llm": False},
    )
    assert rs_res.status_code == 200
    assert "15,000" in rs_res.json()["brief"]["constraints_and_budget"]


def test_launch_deadline_preferred_over_asset_delivery_date() -> None:
    raw = "We will send copy by Dec 28. Site should be live by Jan 10."
    res = client.post("/api/analyze", json={"raw_text": raw, "use_llm": False})
    assert res.status_code == 200
    body = res.json()
    assert "Jan 10" in body["brief"]["timeline_and_deadline"]
    assert "Dec 28" not in body["brief"]["timeline_and_deadline"]


def test_like_x_regex_does_not_swallow_following_features() -> None:
    raw = "Build a marketplace like Amazon with payments and admin panel."
    res = client.post("/api/analyze", json={"raw_text": raw, "use_llm": False})
    assert res.status_code == 200
    body = res.json()
    unclear_quotes = [u["quote"].lower() for u in body["unclear"]]
    assert "like amazon" in unclear_quotes
    assert all("with payments" not in q for q in unclear_quotes)


def test_exclusions_captured_with_verified_quotes() -> None:
    raw = "Build a simple website. No login, no payments, and no blog needed."
    res = client.post("/api/analyze", json={"raw_text": raw, "use_llm": False})
    assert res.status_code == 200
    body = res.json()
    excl_titles = [e["title"].lower() for e in body["exclusions"]]
    assert any("login" in t for t in excl_titles)
    assert any("payments" in t for t in excl_titles)
    assert any("blog" in t for t in excl_titles)
    for item in body["exclusions"]:
        assert item["start_idx"] is not None
        assert item["end_idx"] is not None


def test_ui_contains_polish_controls() -> None:
    home = client.get("/")
    assert home.status_code == 200
    assert "char-counter" in home.text
    assert "word-counter" in home.text
    assert "use-llm-toggle" in home.text

    js_res = client.get("/static/js/app.js")
    assert "downloadTextFile" in js_res.text
    assert "rejected_unverified_count" in js_res.text
    assert "fallback_reason" in js_res.text




