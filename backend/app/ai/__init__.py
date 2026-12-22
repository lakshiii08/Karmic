"""AI helpers for KARMIC.

This package provides optional, backend-only assistance. It never creates,
approves, prices, or submits a work log without an authorized human workflow.
"""
from .wage_explanations import ask_assistant
from .worklog_extraction import extract_worklog, extract_worklog_rule_based

__all__ = ["ask_assistant", "extract_worklog", "extract_worklog_rule_based"]
