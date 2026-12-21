"""FastAPI entry point for BriefReady: serves the Editorial Scope Desk UI and API."""

from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from app.extractor import analyze_request
from app.samples import SAMPLE_REQUESTS
from app.schemas import AnalyzeRequest, AnalyzeResponse, SampleRequest


BASE_DIR = Path(__file__).resolve().parent.parent

app = FastAPI(
    title="BriefReady — Project Brief Review",
    description="Turns vague client requests into proof-backed briefs, checklists, and client questions.",
    version="0.2.0",
)

app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))


@app.get("/health")
def health_check() -> dict[str, str]:
    """Liveness check endpoint."""
    return {"status": "ok", "service": "briefready"}


@app.get("/", response_class=HTMLResponse)
def render_workbench(request: Request) -> HTMLResponse:
    """Serve the Editorial Scope Desk web application directly (zero sign-in required)."""
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={"samples": SAMPLE_REQUESTS},
    )


@app.get("/api/samples", response_model=list[SampleRequest])
def get_samples() -> list[SampleRequest]:
    """Return curated realistic sample project requests."""
    return SAMPLE_REQUESTS


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_project_request(payload: AnalyzeRequest) -> AnalyzeResponse:
    """Analyze one pasted client request and return verified brief, gaps, and questions."""
    return analyze_request(raw_text=payload.raw_text, use_llm=payload.use_llm)
