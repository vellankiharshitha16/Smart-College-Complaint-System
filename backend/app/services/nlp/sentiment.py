"""Optional, modular sentiment analysis service.

Sentiment is strictly decoupled from severity detection.
The application functions normally when sentiment analysis is disabled.
"""

from dataclasses import dataclass
import re
from typing import Protocol


@dataclass
class SentimentResult:
    enabled: bool
    label: str | None = None
    score: float | None = None
    provider: str = "disabled"


class SentimentAnalyzer(Protocol):
    def analyze(self, text: str) -> SentimentResult:
        ...


class DisabledSentimentAnalyzer:
    def analyze(self, text: str) -> SentimentResult:
        return SentimentResult(enabled=False, label=None, score=None, provider="disabled")


class LightweightLexiconSentimentAnalyzer:
    """Offline, zero-download modular sentiment analyzer (VADER if locally cached, else small lexicon)."""

    _NEGATIVE_WORDS = {
        "bad", "terrible", "worst", "slow", "broken", "dirty", "unsafe", "poor",
        "damaged", "failed", "failing", "delay", "delayed", "noisy", "problem",
        "issue", "faulty", "unclean", "rude", "overcrowded", "horrible", "awful",
        "unusable", "missing", "incorrect", "discrepancy", "hazard", "urgent",
    }
    _POSITIVE_WORDS = {
        "good", "great", "helpful", "clean", "fast", "resolved", "working",
        "appreciate", "thank", "thanks", "improved", "smooth", "prompt",
    }

    def __init__(self) -> None:
        self._vader = None
        try:
            from nltk.sentiment import SentimentIntensityAnalyzer
            self._vader = SentimentIntensityAnalyzer()
        except Exception:
            self._vader = None

    def analyze(self, text: str) -> SentimentResult:
        if self._vader is not None:
            scores = self._vader.polarity_scores(text)
            compound = float(scores["compound"])
            label = "Negative" if compound <= -0.05 else ("Positive" if compound >= 0.05 else "Neutral")
            return SentimentResult(enabled=True, label=label, score=round(compound, 4), provider="nltk_vader")

        tokens = re.findall(r"[a-z]+", text.lower())
        if not tokens:
            return SentimentResult(enabled=True, label="Neutral", score=0.0, provider="lightweight_lexicon")
        neg = sum(1 for t in tokens if t in self._NEGATIVE_WORDS)
        pos = sum(1 for t in tokens if t in self._POSITIVE_WORDS)
        raw_score = (pos - neg) / max(len(tokens), 1)
        score = max(-1.0, min(1.0, round(raw_score * 3.0, 4)))
        if score <= -0.05:
            label = "Negative"
        elif score >= 0.05:
            label = "Positive"
        else:
            label = "Neutral"
        return SentimentResult(enabled=True, label=label, score=score, provider="lightweight_lexicon")


def get_sentiment_analyzer(enabled: bool) -> SentimentAnalyzer:
    if not enabled:
        return DisabledSentimentAnalyzer()
    return LightweightLexiconSentimentAnalyzer()
