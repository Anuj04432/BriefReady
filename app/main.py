"""FastAPI entry point for BriefReady (Phase 1 backend API + Phase 2 UI mount)."""

from pathlib import Path
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from app.extractor import analyze_request
from app.samples import SAMPLE_REQUESTS
from app.schemas import AnalyzeRequest, AnalyzeResponse, SampleRequest


BASE_DIR = Path(__file__).resolve().parent.parent

app = FastAPI(
    title="BriefReady — Project Brief Review",
    description="Turns vague client requests into proof-backed briefs, checklists, and client questions.",
    version="0.1.0",
)


@app.get("/health")
def health_check() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "briefready"}


@app.get("/")
def root_status() -> JSONResponse:
    """Phase 1 root status endpoint (replaced by Editorial Scope Desk HTML UI in Phase 2)."""
    return JSONResponse(
        {
            "app": "BriefReady",
            "phase": "Phase 1 — Backend API & Quote-Verification Engine",
            "docs": "/docs",
            "samples": "/api/samples",
            "analyze": "POST /api/analyze",
        }
    )


@app.get("/api/samples", response_model=list[SampleRequest])
def get_samples() -> list[SampleRequest]:
    """Return curated realistic sample project requests."""
    return SAMPLE_REQUESTS


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_project_request(payload: AnalyzeRequest) -> AnalyzeResponse:
    """Analyze one pasted client request and return verified brief, gaps, and questions."""
    return analyze_request(raw_text=payload.raw_text, use_llm=payload.use_llm)
