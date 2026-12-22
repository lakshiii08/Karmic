"""Small, optional Ollama client shared by KARMIC AI features."""
from typing import Any
import httpx

from app.core.config import settings


class OllamaUnavailableError(RuntimeError):
    """Raised when the optional local model cannot provide a valid response."""


async def generate(prompt: str, *, json_mode: bool = False) -> str:
    """Generate a non-streaming response from configured local Ollama.

    The caller must validate all returned content. This function intentionally
    knows nothing about wages, work logs, or authorization.
    """
    request: dict[str, Any] = {
        "model": settings.OLLAMA_MODEL,
        "prompt": prompt,
        "stream": False,
    }
    if json_mode:
        request["format"] = "json"

    try:
        async with httpx.AsyncClient(timeout=settings.OLLAMA_TIMEOUT) as client:
            response = await client.post(f"{settings.OLLAMA_BASE_URL}/api/generate", json=request)
            response.raise_for_status()
            value = response.json().get("response")
    except (httpx.HTTPError, ValueError) as exc:
        raise OllamaUnavailableError("Local AI assistant is unavailable") from exc

    if not isinstance(value, str) or not value.strip():
        raise OllamaUnavailableError("Local AI assistant returned an empty response")
    return value.strip()
