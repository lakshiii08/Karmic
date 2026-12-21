"""
AI Assist API endpoint.
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.services import ai_assist

router = APIRouter(prefix="/assist", tags=["assist"])


class AssistRequest(BaseModel):
    """AI assist request."""
    question: str
    language: str = "en"  # 'en' or 'hi'
    context: dict = {}


class AssistResponse(BaseModel):
    """AI assist response."""
    answer: str
    is_fallback: bool
    context: dict


@router.post("/chat", response_model=AssistResponse)
async def ask_assistant(
    request: AssistRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Ask the AI assistant a question about wages or work.
    
    The AI explains pre-computed numbers, never calculates them.
    Falls back to template responses if Ollama is unavailable.
    """
    result = await ai_assist.ask_assistant(
        question=request.question,
        context=request.context,
        language=request.language
    )
    
    return AssistResponse(**result)
