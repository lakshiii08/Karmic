"""Optional wage-explanation assistant.

The caller supplies figures already computed by KARMIC's deterministic wage
engine. This module explains them; it never calculates or invents pay.
"""
from typing import Any

from .ollama_client import generate


async def ask_assistant(question: str, context: dict[str, Any], language: str = "en") -> dict[str, Any]:
    """Explain pre-computed wage facts with Ollama or a deterministic template."""
    try:
        answer = await generate(_build_prompt(question, context, language))
        return {"answer": answer, "is_fallback": False, "fallback_reason": None, "context": context}
    except Exception:
        # Essential wage views remain available without a local model. Make the
        # degraded mode explicit so users do not mistake a template for AI.
        return {
            "answer": _generate_template_response(context, language),
            "is_fallback": True,
            "fallback_reason": "Local AI is unavailable, so this is a deterministic summary of verified figures.",
            "context": context,
        }


def _build_prompt(question: str, context: dict[str, Any], language: str) -> str:
    language_instruction = "Answer in Hindi (Devanagari script)" if language == "hi" else "Answer in English"
    context_lines = "\n".join(f"{key}: {value}" for key, value in context.items())
    return f"""You explain wage calculations to a worker. Use ONLY the numbers provided.
Never invent or calculate numbers yourself.

{language_instruction}.

Context:
{context_lines}

Question: {question}

Provide a clear, simple explanation using the exact numbers from the context."""


def _generate_template_response(context: dict[str, Any], language: str) -> str:
    return _hindi_template(context) if language == "hi" else _english_template(context)


def _english_template(context: dict[str, Any]) -> str:
    net = context.get("net")
    if net is None:
        return "I need a generated wage statement before I can explain the pay figures."

    parts = [f"Your total pay is ₹{net}."]
    for field, label in (
        ("gross", "Base pay"),
        ("overtime_pay", "Overtime"),
        ("piece_rate_pay", "Piece-rate work"),
        ("advances_recovered", "Advance recovery"),
        ("deductions_total", "Other deductions"),
    ):
        value = context.get(field)
        if value is not None:
            parts.append(f"{label}: ₹{value}.")
    return " ".join(parts)


def _hindi_template(context: dict[str, Any]) -> str:
    net = context.get("net")
    if net is None:
        return "वेतन की व्याख्या के लिए पहले वेतन विवरण चाहिए।"

    parts = [f"आपका कुल वेतन ₹{net} है।"]
    for field, label in (
        ("gross", "मूल वेतन"),
        ("overtime_pay", "ओवरटाइम"),
        ("piece_rate_pay", "टुकड़ा दर काम"),
        ("advances_recovered", "अग्रिम वसूली"),
        ("deductions_total", "अन्य कटौती"),
    ):
        value = context.get(field)
        if value is not None:
            parts.append(f"{label}: ₹{value}।")
    return " ".join(parts)
