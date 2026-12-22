"""Strict contracts for KARMIC Assist work-log extraction.

The response represents a *draft* for a human to review. It is never a work
log submission or approval, and deliberately has no wage-rate field.
"""
from decimal import Decimal
from typing import Literal, Optional
from pydantic import BaseModel, Field, field_validator, model_validator


ExtractionStatus = Literal["complete", "needs_clarification", "unavailable"]
ExtractionSource = Literal["rule_based", "ollama", "unavailable"]


class WorkLogExtractionRequest(BaseModel):
    """Natural-language description the worker wants help structuring."""

    text: str = Field(..., min_length=3, max_length=1000)
    language: Literal["en", "hi"] = "en"

    @field_validator("text")
    @classmethod
    def require_meaningful_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Work description cannot be blank")
        return value


class WorkLogExtractionResponse(BaseModel):
    """Validated, non-authoritative extraction result for form prefill."""

    status: ExtractionStatus
    source: ExtractionSource
    work_category: Optional[str] = None
    description: Optional[str] = None
    quantity: Optional[Decimal] = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    unit: Optional[str] = Field(default=None, max_length=50)
    missing_fields: list[Literal["work_category", "description", "quantity", "unit"]] = Field(default_factory=list)
    ambiguities: list[str] = Field(default_factory=list)
    clarification_question: Optional[str] = Field(default=None, max_length=500)
    requires_manual_review: bool = True
    # Explicit reminder to API consumers that this is a suggestion only.
    auto_submit_allowed: Literal[False] = False

    @model_validator(mode="after")
    def validate_status_consistency(self):
        if self.status == "complete" and (self.missing_fields or self.ambiguities):
            raise ValueError("A complete extraction cannot contain missing fields or ambiguities")
        if self.status != "complete" and not self.clarification_question:
            raise ValueError("Incomplete extraction must explain what needs clarification")
        return self
