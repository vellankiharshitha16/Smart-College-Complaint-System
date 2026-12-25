"""TF-IDF and cosine similarity duplicate complaint detection with cached vectors."""

from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock
from typing import Iterable

import joblib
from scipy.sparse import csr_matrix, vstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.services.nlp.preprocessor import normalize_complaint_text


@dataclass
class DuplicateMatch:
    complaint_id: int
    category: str
    status: str
    similarity_score: float
    excerpt: str


@dataclass
class DuplicateCheckResult:
    is_possible_duplicate: bool
    max_similarity_score: float
    threshold: float
    matches: list[DuplicateMatch] = field(default_factory=list)


class DuplicateDetectorService:
    """Maintains cached TF-IDF vectors for existing complaints to avoid recomputation per request."""

    def __init__(self, cache_path: Path | None = None) -> None:
        self._lock = Lock()
        self._cache_path = cache_path
        self._vectorizer: TfidfVectorizer | None = None
        self._matrix: csr_matrix | None = None
        self._records: list[dict] = []
        self._indexed_ids: set[int] = set()

    def _fit_vectorizer(self, texts: list[str]) -> TfidfVectorizer:
        vec = TfidfVectorizer(
            ngram_range=(1, 2),
            stop_words="english",
            sublinear_tf=True,
            max_features=15000,
        )
        vec.fit(texts)
        return vec

    def initialize_from_corpus(self, corpus_texts: Iterable[str]) -> None:
        cleaned = [normalize_complaint_text(t) for t in corpus_texts if t and t.strip()]
        if not cleaned:
            cleaned = ["general campus complaint"]
        with self._lock:
            if self._vectorizer is None:
                self._vectorizer = self._fit_vectorizer(cleaned)

    def sync_with_records(self, records: list[dict]) -> None:
        """Incrementally vectorize only records not already cached in memory."""
        with self._lock:
            record_ids = {r["id"] for r in records}
            # Rebuild cleanly if records were deleted or come from an isolated test DB
            if self._indexed_ids - record_ids or self._vectorizer is None:
                self._records = []
                self._indexed_ids = set()
                self._matrix = None
                if self._vectorizer is None:
                    seed_texts = [normalize_complaint_text(r["raw_text"]) for r in records] or ["general campus complaint"]
                    self._vectorizer = self._fit_vectorizer(seed_texts)

            new_records = [r for r in records if r["id"] not in self._indexed_ids]
            if not new_records:
                return

            new_texts = [normalize_complaint_text(r["raw_text"]) for r in new_records]
            new_vecs = self._vectorizer.transform(new_texts)
            if self._matrix is None:
                self._matrix = new_vecs
            else:
                self._matrix = vstack([self._matrix, new_vecs], format="csr")

            for rec in new_records:
                self._records.append(rec)
                self._indexed_ids.add(rec["id"])

            if self._cache_path is not None:
                self._save_cache_unlocked()

    def _save_cache_unlocked(self) -> None:
        if self._cache_path is None or self._vectorizer is None:
            return
        self._cache_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(
            {
                "vectorizer": self._vectorizer,
                "matrix": self._matrix,
                "records": self._records,
            },
            self._cache_path,
        )

    def load_cache(self) -> bool:
        if self._cache_path is None or not self._cache_path.exists():
            return False
        try:
            payload = joblib.load(self._cache_path)
            with self._lock:
                self._vectorizer = payload["vectorizer"]
                self._matrix = payload["matrix"]
                self._records = payload["records"]
                self._indexed_ids = {r["id"] for r in self._records}
            return True
        except Exception:
            return False

    def check_duplicate(
        self,
        raw_text: str,
        existing_records: list[dict],
        threshold: float = 0.80,
        top_k: int = 5,
    ) -> DuplicateCheckResult:
        if not existing_records:
            return DuplicateCheckResult(
                is_possible_duplicate=False,
                max_similarity_score=0.0,
                threshold=threshold,
                matches=[],
            )

        self.sync_with_records(existing_records)
        norm_text = normalize_complaint_text(raw_text)

        with self._lock:
            if self._vectorizer is None or self._matrix is None or self._matrix.shape[0] == 0:
                return DuplicateCheckResult(
                    is_possible_duplicate=False,
                    max_similarity_score=0.0,
                    threshold=threshold,
                    matches=[],
                )
            query_vec = self._vectorizer.transform([norm_text])
            scores = cosine_similarity(query_vec, self._matrix)[0]
            records_snapshot = list(self._records)

        adjusted_scores: list[tuple[dict, float]] = []
        for rec, score in zip(records_snapshot, scores):
            sim = float(score)
            if norm_text and normalize_complaint_text(rec["raw_text"]) == norm_text:
                sim = 1.0
            adjusted_scores.append((rec, sim))

        scored = sorted(
            adjusted_scores,
            key=lambda pair: pair[1],
            reverse=True,
        )
        max_score = round(float(scored[0][1]), 4) if scored else 0.0
        matches: list[DuplicateMatch] = []
        for rec, score in scored[:top_k]:
            sim = round(float(score), 4)
            if sim >= threshold:
                snippet = rec["raw_text"][:140] + ("..." if len(rec["raw_text"]) > 140 else "")
                matches.append(
                    DuplicateMatch(
                        complaint_id=int(rec["id"]),
                        category=str(rec["category"]),
                        status=str(rec["status"]),
                        similarity_score=sim,
                        excerpt=snippet,
                    )
                )

        return DuplicateCheckResult(
            is_possible_duplicate=len(matches) > 0,
            max_similarity_score=max_score,
            threshold=threshold,
            matches=matches,
        )
