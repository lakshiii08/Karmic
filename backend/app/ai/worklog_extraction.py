"""Natural-language work-log draft extraction.

This module can prefill a form, but deliberately cannot submit or approve a
work log. All model-produced values are treated as untrusted until they are
shown to be explicitly supported by the worker's source text.
"""
import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any, Optional

from app.schemas.assist import WorkLogExtractionResponse
from .ollama_client import generate
from .validation import (
    CATEGORY_PATTERNS,
    UNIT_PATTERNS,
    clarification,
    description_from_source,
    detect_category,
    quantity_unit_pairs,
)


def extract_worklog_rule_based(text: str, language: str = "en") -> WorkLogExtractionResponse:
    """Return only explicit facts that a worker must review before submission."""
    category = detect_category(text)
    description = description_from_source(text)
    pairs = quantity_unit_pairs(text)

    ambiguities: list[str] = []
    quantity: Optional[Decimal] = None
    unit: Optional[str] = None
    if len(pairs) == 1:
        quantity, unit = pairs[0]
    elif len(pairs) > 1:
        ambiguities.append("More than one quantity and unit were found")
    elif re.search(r"\d+(?:\.\d+)?", text):
        ambiguities.append("A number was found without a recognised measurement unit")

    missing: list[str] = []
    if category is None:
        missing.append("work_category")
    if description is None:
        missing.append("description")
    if quantity is None:
        missing.append("quantity")
    if unit is None:
        missing.append("unit")

    if not missing and not ambiguities:
        return WorkLogExtractionResponse(
            status="complete",
            source="rule_based",
            work_category=category,
            description=description,
            quantity=quantity,
            unit=unit,
        )

    return WorkLogExtractionResponse(
        status="needs_clarification",
        source="rule_based",
        work_category=category,
        description=description,
        quantity=quantity,
        unit=unit,
        missing_fields=missing,
        ambiguities=ambiguities,
        clarification_question=clarification(language, missing, ambiguities),
    )


def _strip_json_fence(value: str) -> str:
    value = value.strip()
    if value.startswith("```"):
        value = re.sub(r"^```(?:json)?\s*", "", value, flags=re.IGNORECASE)
        value = re.sub(r"\s*```$", "", value)
    return value.strip()


async def _query_ollama_extraction(text: str, language: str) -> dict[str, Any]:
    prompt = f"""Extract a WORK-LOG DRAFT from this worker description. Do not invent facts.
Return JSON only with keys: work_category, description, quantity, unit.
Use null when the text does not explicitly provide a value. Never return wage rates.
Known categories: {', '.join(CATEGORY_PATTERNS)}.
Known units: {', '.join(UNIT_PATTERNS)}.
Language: {language}
Description: {text}
"""
    value = await generate(prompt, json_mode=True)
    parsed = json.loads(_strip_json_fence(value))
    if not isinstance(parsed, dict):
        raise ValueError("Ollama response is not a JSON object")
    return parsed


def _validate_model_suggestion(source_text: str, suggestion: dict[str, Any], language: str) -> WorkLogExtractionResponse:
    """Accept an LLM draft only when it matches deterministic source evidence."""
    rule = extract_worklog_rule_based(source_text, language)
    if rule.status == "complete":
        return rule

    pairs = quantity_unit_pairs(source_text)
    if len(pairs) != 1:
        return rule
    source_quantity, source_unit = pairs[0]

    category = detect_category(source_text)
    if suggestion.get("work_category") is not None and suggestion["work_category"] != category:
        return rule

    proposed_quantity = suggestion.get("quantity")
    try:
        if proposed_quantity is not None and Decimal(str(proposed_quantity)) != source_quantity:
            return rule
    except (InvalidOperation, ValueError):
        return rule

    if suggestion.get("unit") is not None and str(suggestion["unit"]) != source_unit:
        return rule

    # Keep description source-derived. A free-form LLM paraphrase is not
    # evidence that new work details occurred.
    description = description_from_source(source_text)
    if category and description:
        return WorkLogExtractionResponse(
            status="complete",
            source="ollama",
            work_category=category,
            description=description,
            quantity=source_quantity,
            unit=source_unit,
        )
    return rule


async def extract_worklog(text: str, language: str = "en") -> WorkLogExtractionResponse:
    """Extract a draft with a rule-based/offline path and optional Ollama assist."""
    rule = extract_worklog_rule_based(text, language)
    if rule.status == "complete":
        return rule

    try:
        suggestion = await _query_ollama_extraction(text, language)
        return _validate_model_suggestion(text, suggestion, language)
    except Exception:
        # Missing/ambiguous data remains visible as such. The application can
        # still show the manual form when Ollama is stopped or unavailable.
        return rule
