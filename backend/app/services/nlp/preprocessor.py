"""Text normalization helpers that preserve raw complaint text separately."""

import re

_URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_WHITESPACE_RE = re.compile(r"\s+")
_PUNCT_RE = re.compile(r"[^a-z0-9\s/]+")


def normalize_complaint_text(raw_text: str) -> str:
    """Normalize complaint text for NLP/similarity while preserving semantic words."""
    text = raw_text.strip().lower()
    text = _URL_RE.sub(" ", text)
    text = _PUNCT_RE.sub(" ", text)
    text = _WHITESPACE_RE.sub(" ", text).strip()
    return text
