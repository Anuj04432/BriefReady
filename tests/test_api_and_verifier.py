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


