"""TF-IDF complaint category classifier with grouped template evaluation and low-confidence fallback."""

from dataclasses import dataclass, field
from datetime import datetime, timezone
import inspect
import json
from pathlib import Path
from threading import Lock
from typing import Any

import joblib
import numpy as np
import pandas as pd
from scipy.sparse.csgraph import connected_components
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC

from app.core.constants import CATEGORIES
from app.services.nlp.preprocessor import normalize_complaint_text


@dataclass
class CategoryPrediction:
    predicted_category: str
    confidence_score: float
    is_low_confidence: bool
    needs_human_review: bool
    top_predictions: list[dict[str, float | str]]
    model_name: str
    model_version: str
    fallback_reason: str | None = None


@dataclass
class ClassifierEvaluationReport:
    dataset_stats: dict[str, Any]
    models: dict[str, dict[str, Any]]
    selected_model: str
    model_version: str
    limitations: list[str] = field(default_factory=list)


def _build_template_groups(texts: list[str], similarity_threshold: float = 0.65) -> np.ndarray:
    """Group near-duplicate / template-sharing texts into connected components to prevent leakage."""
    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
    X = vec.fit_transform(texts)
    sim = (X @ X.T).toarray()
    adjacency = (sim >= similarity_threshold).astype(int)
    np.fill_diagonal(adjacency, 1)
    _, labels = connected_components(adjacency, directed=False)
    return labels


def _build_logistic_regression() -> LogisticRegression:
    params = inspect.signature(LogisticRegression.__init__).parameters
    if "alpha" in params:
        return LogisticRegression(
            max_iter=1000,
            alpha=0.5,
            class_weight="balanced",
            random_state=42,
        )
    return LogisticRegression(
        max_iter=1000,
        C=2.0,
        class_weight="balanced",
        random_state=42,
    )


def _evaluate_model_cv(
    name: str,
    estimator_factory,
    texts: np.ndarray,
    y: np.ndarray,
    groups: np.ndarray,
    categories: list[str],
    n_splits: int = 5,
) -> dict[str, Any]:
    unique_groups = len(np.unique(groups))
    splits = min(n_splits, unique_groups)
    cv = StratifiedGroupKFold(n_splits=splits)

    oof_preds = np.empty(len(y), dtype=object)
    fold_macro_f1: list[float] = []

    for train_idx, val_idx in cv.split(texts, y, groups):
        pipe = Pipeline(
            [
                (
                    "tfidf",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        sublinear_tf=True,
                        min_df=1,
                        max_features=12000,
                    ),
                ),
                ("clf", estimator_factory()),
            ]
        )
        pipe.fit(texts[train_idx], y[train_idx])
        preds = pipe.predict(texts[val_idx])
        oof_preds[val_idx] = preds
        fold_macro_f1.append(float(f1_score(y[val_idx], preds, average="macro", zero_division=0)))

    report = classification_report(
        y,
        oof_preds,
        labels=categories,
        output_dict=True,
        zero_division=0,
    )
    cm = confusion_matrix(y, oof_preds, labels=categories)

    per_category = {
        cat: {
            "precision": round(float(report[cat]["precision"]), 4),
            "recall": round(float(report[cat]["recall"]), 4),
            "f1_score": round(float(report[cat]["f1-score"]), 4),
            "support": int(report[cat]["support"]),
        }
        for cat in categories
    }

    return {
        "model_name": name,
        "evaluation_strategy": f"StratifiedGroupKFold(n_splits={splits}, template_similarity_threshold=0.65)",
        "accuracy": round(float(accuracy_score(y, oof_preds)), 4),
        "macro_f1": round(float(f1_score(y, oof_preds, average="macro", zero_division=0)), 4),
        "weighted_f1": round(float(f1_score(y, oof_preds, average="weighted", zero_division=0)), 4),
        "fold_macro_f1_mean": round(float(np.mean(fold_macro_f1)), 4),
        "fold_macro_f1_std": round(float(np.std(fold_macro_f1)), 4),
        "per_category": per_category,
        "confusion_matrix_labels": categories,
        "confusion_matrix": cm.tolist(),
    }


def train_and_evaluate_classifier(
    dataset_path: Path,
    model_dir: Path,
    template_similarity_threshold: float = 0.65,
) -> ClassifierEvaluationReport:
    """Train Logistic Regression & Linear SVM with grouped CV, persist best pipeline and metrics."""
    if not dataset_path.exists():
        raise FileNotFoundError(f"Dataset not found at {dataset_path}")

    raw_df = pd.read_csv(dataset_path)
    if "complaint" not in raw_df.columns or "category" not in raw_df.columns:
        raise ValueError("Dataset must contain 'complaint' and 'category' columns.")

    original_rows = int(len(raw_df))
    df = raw_df[["complaint", "category"]].dropna().copy()
    df["complaint"] = df["complaint"].astype(str).str.strip()
    df["category"] = df["category"].astype(str).str.strip()
    df["normalized_text"] = df["complaint"].apply(normalize_complaint_text)

    # Remove exact duplicates while preserving original CSV untouched
    dedup_df = df.drop_duplicates(subset=["normalized_text"], keep="first").reset_index(drop=True)
    unique_rows = int(len(dedup_df))
    removed_duplicates = original_rows - unique_rows

    avg_words = float(dedup_df["complaint"].str.split().str.len().mean()) if unique_rows > 0 else 0.0
    categories = sorted(set(CATEGORIES).union(set(dedup_df["category"].unique())))

    texts = dedup_df["normalized_text"].to_numpy()
    y = dedup_df["category"].to_numpy()
    groups = _build_template_groups(texts.tolist(), similarity_threshold=template_similarity_threshold)
    num_groups = int(len(np.unique(groups)))

    lr_metrics = _evaluate_model_cv(
        name="tfidf_logistic_regression",
        estimator_factory=_build_logistic_regression,
        texts=texts,
        y=y,
        groups=groups,
        categories=categories,
    )

    svm_metrics = _evaluate_model_cv(
        name="tfidf_linear_svm",
        estimator_factory=lambda: CalibratedClassifierCV(
            estimator=LinearSVC(C=1.0, class_weight="balanced", random_state=42),
            cv=3,
            method="sigmoid",
        ),
        texts=texts,
        y=y,
        groups=groups,
        categories=categories,
    )

    # Select best model by grouped macro F1 (tie-break to Logistic Regression for calibrated probabilities)
    if svm_metrics["macro_f1"] > lr_metrics["macro_f1"]:
        selected_name = "tfidf_linear_svm"
        selected_clf = CalibratedClassifierCV(
            estimator=LinearSVC(C=1.0, class_weight="balanced", random_state=42),
            cv=3,
            method="sigmoid",
        )
    else:
        selected_name = "tfidf_logistic_regression"
        selected_clf = _build_logistic_regression()

    final_pipeline = Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    ngram_range=(1, 2),
                    sublinear_tf=True,
                    min_df=1,
                    max_features=12000,
                ),
            ),
            ("clf", selected_clf),
        ]
    )
    final_pipeline.fit(texts, y)

    model_version = datetime.now(timezone.utc).strftime("tfidf-v1-%Y%m%d%H%M%S")
    dataset_stats = {
        "dataset_file": dataset_path.name,
        "original_rows": original_rows,
        "unique_normalized_rows": unique_rows,
        "exact_duplicates_removed": removed_duplicates,
        "template_group_count": num_groups,
        "num_categories": len(categories),
        "avg_word_count_unique": round(avg_words, 2),
    }
    limitations = [
        f"Small dataset ({unique_rows} unique texts across {len(categories)} categories) limits generalization to unseen phrasing.",
        f"Short average complaint length (~{round(avg_words, 2)} words) and repetitive template suffixes reduce lexical diversity.",
        f"Grouped template clustering ({num_groups} groups) was used to reduce leakage; real-world campus complaints may still have lower accuracy than CV scores.",
        "Low-confidence predictions (< threshold) or out-of-vocabulary inputs automatically route with human-review flags.",
    ]

    report = ClassifierEvaluationReport(
        dataset_stats=dataset_stats,
        models={
            "tfidf_logistic_regression": lr_metrics,
            "tfidf_linear_svm": svm_metrics,
        },
        selected_model=selected_name,
        model_version=model_version,
        limitations=limitations,
    )

    model_dir.mkdir(parents=True, exist_ok=True)
    artifact_path = model_dir / "category_classifier.joblib"
    report_path = model_dir / "evaluation_report.json"

    joblib.dump(
        {
            "pipeline": final_pipeline,
            "classes": final_pipeline.classes_.tolist(),
            "model_name": selected_name,
            "model_version": model_version,
            "dataset_stats": dataset_stats,
            "limitations": limitations,
        },
        artifact_path,
    )

    report_path.write_text(
        json.dumps(
            {
                "dataset_stats": report.dataset_stats,
                "models": report.models,
                "selected_model": report.selected_model,
                "model_version": report.model_version,
                "limitations": report.limitations,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    return report


class ComplaintClassifierService:
    """Thread-safe singleton-friendly service that loads the trained NLP pipeline once."""

    def __init__(self, model_dir: Path, dataset_path: Path, confidence_threshold: float = 0.55) -> None:
        self._lock = Lock()
        self._model_dir = model_dir
        self._dataset_path = dataset_path
        self._confidence_threshold = confidence_threshold
        self._pipeline: Pipeline | None = None
        self._classes: list[str] = list(CATEGORIES)
        self._model_name: str = "uninitialized"
        self._model_version: str = "uninitialized"
        self._evaluation_report: dict[str, Any] | None = None

    @property
    def artifact_path(self) -> Path:
        return self._model_dir / "category_classifier.joblib"

    @property
    def report_path(self) -> Path:
        return self._model_dir / "evaluation_report.json"

    def ensure_loaded(self) -> None:
        if self._pipeline is not None:
            return
        with self._lock:
            if self._pipeline is not None:
                return
            if not self.artifact_path.exists():
                train_and_evaluate_classifier(self._dataset_path, self._model_dir)
            payload = joblib.load(self.artifact_path)
            self._pipeline = payload["pipeline"]
            self._classes = list(payload["classes"])
            self._model_name = str(payload["model_name"])
            self._model_version = str(payload["model_version"])
            if self.report_path.exists():
                self._evaluation_report = json.loads(self.report_path.read_text(encoding="utf-8"))

    def get_evaluation_report(self) -> dict[str, Any] | None:
        self.ensure_loaded()
        return self._evaluation_report

    def predict(self, raw_text: str, confidence_threshold: float | None = None) -> CategoryPrediction:
        self.ensure_loaded()
        threshold = confidence_threshold if confidence_threshold is not None else self._confidence_threshold
        normalized = normalize_complaint_text(raw_text)

        if not normalized or len(normalized.split()) == 0:
            return CategoryPrediction(
                predicted_category="Administration",
                confidence_score=0.0,
                is_low_confidence=True,
                needs_human_review=True,
                top_predictions=[],
                model_name=self._model_name,
                model_version=self._model_version,
                fallback_reason="Empty or non-alphanumeric complaint text after normalization.",
            )

        assert self._pipeline is not None
        tfidf = self._pipeline.named_steps["tfidf"]
        vec = tfidf.transform([normalized])

        if vec.nnz == 0:
            return CategoryPrediction(
                predicted_category="Administration",
                confidence_score=0.0,
                is_low_confidence=True,
                needs_human_review=True,
                top_predictions=[],
                model_name=self._model_name,
                model_version=self._model_version,
                fallback_reason="No known vocabulary terms matched; routed to Administrative Office for human review.",
            )

        probs = self._pipeline.predict_proba([normalized])[0]
        ranked_indices = np.argsort(probs)[::-1]
        top_predictions = [
            {"category": str(self._classes[idx]), "confidence": round(float(probs[idx]), 4)}
            for idx in ranked_indices[:3]
        ]

        best_idx = int(ranked_indices[0])
        best_category = str(self._classes[best_idx])
        best_confidence = round(float(probs[best_idx]), 4)
        is_low = best_confidence < threshold

        fallback_reason = None
        if is_low:
            fallback_reason = (
                f"Top prediction confidence ({best_confidence:.2f}) is below threshold ({threshold:.2f}); "
                "flagged for human review."
            )

        return CategoryPrediction(
            predicted_category=best_category,
            confidence_score=best_confidence,
            is_low_confidence=is_low,
            needs_human_review=is_low,
            top_predictions=top_predictions,
            model_name=self._model_name,
            model_version=self._model_version,
            fallback_reason=fallback_reason,
        )
