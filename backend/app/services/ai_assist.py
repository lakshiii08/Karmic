"""
AI Assist Service - Local AI explanations with fallback.

Uses Ollama for natural language explanations of wage calculations.
Falls back to template-based responses if Ollama is unavailable.
"""
import httpx
from typing import Dict, Any
from app.core.config import settings


async def ask_assistant(
    question: str,
    context: Dict[str, Any],
    language: str = "en"
) -> Dict[str, Any]:
    """
    Ask the AI assistant a question with provided context.
    
    Args:
        question: User's question
        context: Relevant wage/work data
        language: Language code ('en' or 'hi')
        
    Returns:
        Dict with 'answer', 'is_fallback', and 'context'
    """
    # Try Ollama first
    try:
        answer = await _query_ollama(question, context, language)
        return {
            "answer": answer,
            "is_fallback": False,
            "context": context
        }
    except Exception:
        # Fall back to template
        answer = _generate_template_response(context, language)
        return {
            "answer": answer,
            "is_fallback": True,
            "context": context
        }


async def _query_ollama(question: str, context: Dict[str, Any], language: str) -> str:
    """Query Ollama API with timeout."""
    prompt = _build_prompt(question, context, language)
    
    async with httpx.AsyncClient(timeout=settings.OLLAMA_TIMEOUT) as client:
        response = await client.post(
            f"{settings.OLLAMA_BASE_URL}/api/generate",
            json={
                "model": settings.OLLAMA_MODEL,
                "prompt": prompt,
                "stream": False
            }
        )
        response.raise_for_status()
        result = response.json()
        return result.get("response", "")


def _build_prompt(question: str, context: Dict[str, Any], language: str) -> str:
    """Build prompt for Ollama."""
    lang_instruction = "Answer in Hindi (Devanagari script)" if language == "hi" else "Answer in English"
    
    context_str = "\n".join([f"{k}: {v}" for k, v in context.items()])
    
    return f"""You are explaining wage calculations to a worker. Use ONLY the numbers provided.
Never invent or calculate numbers yourself.

{lang_instruction}.

Context:
{context_str}

Question: {question}

Provide a clear, simple explanation using the exact numbers from the context."""


def _generate_template_response(context: Dict[str, Any], language: str) -> str:
    """Generate template-based response (fallback)."""
    if language == "hi":
        return _hindi_template(context)
    return _english_template(context)


def _english_template(context: Dict[str, Any]) -> str:
    """English template response."""
    gross = context.get("gross", 0)
    overtime = context.get("overtime_pay", 0)
    piece_rate = context.get("piece_rate_pay", 0)
    deductions = context.get("deductions_total", 0)
    advances = context.get("advances_recovered", 0)
    net = context.get("net", 0)
    
    parts = [f"Your total pay is ₹{net}."]
    
    if gross > 0:
        parts.append(f"Base pay: ₹{gross}.")
    if overtime > 0:
        parts.append(f"Overtime: ₹{overtime}.")
    if piece_rate > 0:
        parts.append(f"Piece-rate work: ₹{piece_rate}.")
    if advances > 0:
        parts.append(f"Advance recovery: ₹{advances}.")
    if deductions > 0:
        parts.append(f"Other deductions: ₹{deductions}.")
    
    return " ".join(parts)


def _hindi_template(context: Dict[str, Any]) -> str:
    """Hindi template response."""
    gross = context.get("gross", 0)
    overtime = context.get("overtime_pay", 0)
    piece_rate = context.get("piece_rate_pay", 0)
    deductions = context.get("deductions_total", 0)
    advances = context.get("advances_recovered", 0)
    net = context.get("net", 0)
    
    parts = [f"आपका कुल वेतन ₹{net} है।"]
    
    if gross > 0:
        parts.append(f"मूल वेतन: ₹{gross}।")
    if overtime > 0:
        parts.append(f"ओवरटाइम: ₹{overtime}।")
    if piece_rate > 0:
        parts.append(f"टुकड़ा दर काम: ₹{piece_rate}।")
    if advances > 0:
        parts.append(f"अग्रिम वसूली: ₹{advances}।")
    if deductions > 0:
        parts.append(f"अन्य कटौती: ₹{deductions}।")
    
    return " ".join(parts)
