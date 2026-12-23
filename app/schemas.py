"""Pydantic v2 data contracts for BriefReady analysis and brief generation."""

from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator


ItemStatus = Literal["confirmed", "unclear", "missing"]
QuestionTier = Literal["blocker", "clarify"]
EngineMode = Literal["deterministic_rules", "hybrid_verified"]


class AnalyzeRequest(BaseModel):
    """Incoming request payload containing one pasted client message."""

    raw_text: str = Field(..., min_length=1, max_length=15000)
    use_llm: bool = Field(default=True)

    @field_validator("raw_text")
    @classmethod
    def validate_non_whitespace(cls, value: str) -> str:
        """Ensure pasted request is not blank whitespace."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Project request text cannot be empty or whitespace only.")
        return value


class EvidenceItem(BaseModel):
    """Single extracted requirement, vague term, or missing scope decision."""

    id: str
    pillar: str
    title: str
    detail: str
    status: ItemStatus
    quote: Optional[str] = None
    start_idx: Optional[int] = None
    end_idx: Optional[int] = None
    risk_note: Optional[str] = None
    suggested_question: Optional[str] = None
    question_options: list[str] = Field(default_factory=list)
    priority: int = Field(default=2, ge=1, le=3)


class ChecklistItem(BaseModel):
    """Deliverable line item in the generated checklist."""

    id: str
    label: str
    status: Literal["Confirmed", "To be confirmed"]
    source_quote: Optional[str] = None
    done: bool = False


class BriefDraft(BaseModel):
    """Facts-only draft brief where unresolved fields remain 'To be confirmed'."""

    project_overview: str
    confirmed_scope: list[str] = Field(default_factory=list)
    pages_and_structure: str = "To be confirmed"
    core_features: str = "To be confirmed"
    timeline_and_deadline: str = "To be confirmed"
    content_and_assets_owner: str = "To be confirmed"
    constraints_and_budget: str = "To be confirmed"
    definition_of_done: str = "To be confirmed"


class ClientQuestion(BaseModel):
    """Prioritized clarification question ready to send to the client."""

    id: str
    tier: QuestionTier
    pillar: str
    question: str
    options: list[str] = Field(default_factory=list)
    linked_item_id: str


class SampleRequest(BaseModel):
    """Built-in realistic client request for quick testing."""

    id: str
    label: str
    tag: str
    text: str


class AnalyzeResponse(BaseModel):
    """Complete structured review returned to the BriefReady workbench."""

    original_text: str
    readiness_score: int = Field(..., ge=0, le=100)
    readiness_label: str
    confirmed: list[EvidenceItem] = Field(default_factory=list)
    unclear: list[EvidenceItem] = Field(default_factory=list)
    missing: list[EvidenceItem] = Field(default_factory=list)
    exclusions: list[EvidenceItem] = Field(default_factory=list)
    brief: BriefDraft
    checklist: list[ChecklistItem] = Field(default_factory=list)
    questions: list[ClientQuestion] = Field(default_factory=list)
    engine_mode: EngineMode
    rejected_unverified_count: int = 0
    fallback_reason: Optional[str] = None
