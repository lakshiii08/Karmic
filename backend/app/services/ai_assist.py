"""Compatibility facade for KARMIC AI services.

AI implementations now live in `app.ai`. This module remains so existing
routes/imports keep working while the backend uses a clearer AI package.
"""
from app.ai.wage_explanations import ask_assistant
from app.ai.worklog_extraction import extract_worklog, extract_worklog_rule_based

__all__ = ["ask_assistant", "extract_worklog", "extract_worklog_rule_based"]
