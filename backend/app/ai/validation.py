"""Deterministic source-backed validation for AI work-log drafts."""
import re
from decimal import Decimal, InvalidOperation
from typing import Optional


# Categories are intentionally finite. An unmatched category is not relabelled
# as "Other" because that would hide information a worker needs to confirm.
CATEGORY_PATTERNS: dict[str, tuple[str, ...]] = {
    "Masonry": (r"\bbrick(?:s)?\b", r"\bblock(?:s)?\b", r"\bmasonry\b", r"\bwall\s+construction\b", r"\bcement\b", r"ईंट", r"दीवार\s+निर्माण", r"चिनाई"),
    "Carpentry": (r"\bcarpentry\b", r"\bwood(?:en)?\b", r"\bdoor(?:s)?\b", r"\bwindow(?:s)?\b", r"बढ़ई", r"लकड़ी"),
    "Painting": (r"\bpaint(?:ed|ing)?\b", r"\bprimer\b", r"\bcoating\b", r"पेंट", r"रंगाई"),
    "Plumbing": (r"\bplumb(?:ing|er)?\b", r"\bpipe(?:s)?\b", r"\bfaucet\b", r"पाइप", r"नल"),
    "Electrical": (r"\belectri(?:cal|cian)\b", r"\bwiring\b", r"\bcable(?:s)?\b", r"बिजली", r"तार"),
    "Excavation": (r"\bexcavat(?:e|ed|ion)\b", r"\bdig(?:ging)?\b", r"\btrench\b", r"खुदाई", r"गड्ढा"),
    "Concrete": (r"\bconcrete\b", r"\bslab\b", r"\bpour(?:ed|ing)?\b", r"कंक्रीट", r"ढलाई"),
    "Cleaning": (r"\bclean(?:ed|ing)?\b", r"\bsweep(?:ing)?\b", r"सफाई", r"झाड़ू"),
}

UNIT_PATTERNS: dict[str, tuple[str, ...]] = {
    "bricks": (r"brick", r"bricks", r"ईंट", r"ईंटें"),
    "blocks": (r"block", r"blocks"),
    "bags": (r"bag", r"bags", r"बोरी", r"बोरियां"),
    "pieces": (r"piece", r"pieces", r"pcs?", r"इकाई"),
    "hours": (r"hour", r"hours", r"hrs?", r"घंटा", r"घंटे"),
    "meters": (r"meter", r"meters", r"metre", r"metres", r"मीटर"),
    "square_meters": (r"m2", r"m²", r"square\s*meters?", r"square\s*metres?", r"वर्ग\s*मीटर"),
    "square_feet": (r"sq\.?\s*ft", r"square\s*feet", r"वर्ग\s*फुट"),
    "kilograms": (r"kg", r"kgs", r"kilograms?", r"किलो"),
}


def detect_category(text: str) -> Optional[str]:
    """Return a category only when exactly one known category has evidence."""
    matches = [
        category
        for category, patterns in CATEGORY_PATTERNS.items()
        if any(re.search(pattern, text, re.IGNORECASE) for pattern in patterns)
    ]
    return matches[0] if len(matches) == 1 else None


def unit_for_token(token: str) -> Optional[str]:
    """Normalize an explicitly supplied unit token to KARMIC's canonical unit."""
    token = token.casefold().strip()
    for canonical, patterns in UNIT_PATTERNS.items():
        if any(re.fullmatch(pattern, token, re.IGNORECASE) for pattern in patterns):
            return canonical
    return None


def quantity_unit_pairs(text: str) -> list[tuple[Decimal, str]]:
    """Find explicit positive number/unit pairs without interpreting bare numbers."""
    tokens = "|".join(sorted({pattern for patterns in UNIT_PATTERNS.values() for pattern in patterns}, key=len, reverse=True))
    pattern = re.compile(
        rf"(?<![-\d.])(?P<quantity>\d+(?:\.\d+)?)\s*(?P<unit>{tokens})\b",
        re.IGNORECASE,
    )
    pairs: list[tuple[Decimal, str]] = []
    for match in pattern.finditer(text):
        try:
            quantity = Decimal(match.group("quantity"))
        except InvalidOperation:
            continue
        unit = unit_for_token(match.group("unit"))
        if quantity > 0 and unit:
            pairs.append((quantity, unit))
    return pairs


def description_from_source(text: str) -> Optional[str]:
    """Produce a minimally cleaned description using only source wording."""
    cleaned = re.sub(
        r"^\s*(?:today\s+)?(?:i\s+)?(?:completed|finished|did|worked\s+on|constructed|built)\s+",
        "",
        text,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .,!;:")
    return cleaned if len(re.sub(r"\d+(?:\.\d+)?", "", cleaned).strip()) >= 4 else None


def clarification(language: str, missing: list[str], ambiguities: list[str]) -> str:
    if language == "hi":
        if ambiguities:
            return "कृपया एक काम की मात्रा और इकाई स्पष्ट करें।"
        labels = {"work_category": "काम का प्रकार", "description": "काम का विवरण", "quantity": "मात्रा", "unit": "इकाई"}
        return f"कृपया {', '.join(labels[item] for item in missing)} बताएं।"
    if ambiguities:
        return "Please clarify one work quantity and unit for this entry."
    labels = {"work_category": "work category", "description": "work description", "quantity": "quantity", "unit": "unit"}
    return f"Please provide the {', '.join(labels[item] for item in missing)}."
