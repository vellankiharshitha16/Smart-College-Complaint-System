"""CLI utility to train and evaluate the TF-IDF complaint category classifier."""

import json
from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.services.nlp.classifier import train_and_evaluate_classifier


def main() -> None:
    settings = get_settings()
    report = train_and_evaluate_classifier(
        dataset_path=Path(settings.DATASET_PATH),
        model_dir=Path(settings.NLP_MODEL_DIR),
    )
    print(
        json.dumps(
            {
                "dataset_stats": report.dataset_stats,
                "selected_model": report.selected_model,
                "model_version": report.model_version,
                "models": report.models,
                "limitations": report.limitations,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
