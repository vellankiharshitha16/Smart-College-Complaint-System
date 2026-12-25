"""Tests for NLP classifier, low-confidence handling, severity rules, sentiment decoupling, and duplicates."""

from app.core.constants import CATEGORIES, DEFAULT_DEPARTMENT_MAPPINGS, SeverityLevel
from app.services.nlp.sentiment import get_sentiment_analyzer
from app.services.nlp.severity import assess_severity
from app.services.routing.router import resolve_department_for_category
from tests.conftest import login_headers


def test_severity_independent_of_sentiment_and_safety_escalation():
    # Negative complaint without safety or high keywords must NOT be High or Critical
    neg_minor = assess_severity("I have a minor cosmetic suggestion about paint in the corridor", category="Infrastructure")
    assert neg_minor.severity == SeverityLevel.LOW
    assert neg_minor.safety_indicator_triggered is False

    # Sentiment analyzer optional toggle
    disabled_sent = get_sentiment_analyzer(enabled=False).analyze("This is terrible and broken!")
    assert disabled_sent.enabled is False
    assert disabled_sent.label is None

    enabled_sent = get_sentiment_analyzer(enabled=True).analyze("This is terrible and broken!")
    assert enabled_sent.enabled is True
    assert enabled_sent.label == "Negative"

    # Safety indicator must trigger Critical + immediate escalation
    safety_result = assess_severity(
        "There is a short circuit with sparks and burning smell in the hostel corridor",
        category="Electrical",
    )
    assert safety_result.severity == SeverityLevel.CRITICAL
    assert safety_result.safety_indicator_triggered is True
    assert safety_result.needs_human_review is True
    assert "safety_indicator" in " ".join(safety_result.matched_rules)


def test_nlp_prediction_low_confidence_and_duplicate_detection(test_context):
    client = test_context["client"]
    client.post(
        "/api/auth/register",
        json={"full_name": "Student One", "email": "s1@student.edu", "password": "Password123!"},
    )
    headers = login_headers(client, "s1@student.edu", "Password123!")

    # Clear Internet complaint
    r1 = client.post(
        "/api/complaints",
        headers=headers,
        json={"complaint_text": "Hostel WiFi router is not working and internet speed is very slow"},
    )
    assert r1.status_code == 201, r1.text
    c1 = r1.json()
    assert c1["category"] == "Internet"
    assert c1["department_name"] == "IT Support"
    assert c1["analysis"]["model_name"] in {"tfidf_logistic_regression", "tfidf_linear_svm"}
    assert c1["recommendation"] is not None
    assert len(c1["recommendation"]["recommended_actions"]) >= 1

    # Near-identical duplicate complaint should flag possible_duplicate without deleting/merging c1
    r2 = client.post(
        "/api/complaints",
        headers=headers,
        json={"complaint_text": "Hostel WiFi router is not working and internet speed is very slow"},
    )
    assert r2.status_code == 201, r2.text
    c2 = r2.json()
    assert c2["id"] != c1["id"]
    assert c2["possible_duplicate"] is True
    assert c2["analysis"]["is_possible_duplicate"] is True
    assert c2["analysis"]["max_similarity_score"] >= 0.80
    assert c2["analysis"]["duplicate_matches"][0]["complaint_id"] == c1["id"]

    # Both complaints still exist
    my_list = client.get("/api/complaints/my", headers=headers).json()
    assert len(my_list) == 2

    # Out-of-vocabulary / gibberish text should trigger low-confidence human review fallback
    r3 = client.post(
        "/api/complaints",
        headers=headers,
        json={"complaint_text": "zxqvbnm plokijuhy qwertyuiop"},
    )
    assert r3.status_code == 201, r3.text
    c3 = r3.json()
    assert c3["analysis"]["is_low_confidence"] is True
    assert c3["needs_human_review"] is True
    assert c3["status"] == "Under Review"
    assert c3["category"] == "Administration"


def test_all_12_categories_routing_and_admin_rule_update(test_context):
    session_factory = test_context["session_factory"]
    client = test_context["client"]
    admin_headers = login_headers(client, "admin@test.edu", "AdminPass123!")

    with session_factory() as db:
        for category in CATEGORIES:
            dept = resolve_department_for_category(db, category)
            assert dept is not None
            assert dept.name == DEFAULT_DEPARTMENT_MAPPINGS[category]["name"]

    # Admin can inspect and customize severity rules
    rules_resp = client.get("/api/admin/rules", headers=admin_headers)
    assert rules_resp.status_code == 200
    sev_rule = next(r for r in rules_resp.json() if r["rule_key"] == "severity_rules")
    updated_payload = dict(sev_rule["payload"])
    updated_payload["escalation_thresholds_hours"]["Critical"] = 1

    put_resp = client.put(
        "/api/admin/rules/severity_rules",
        headers=admin_headers,
        json={"payload": updated_payload},
    )
    assert put_resp.status_code == 200
    assert put_resp.json()["payload"]["escalation_thresholds_hours"]["Critical"] == 1


def test_grouped_cv_has_zero_template_leakage():
    from pathlib import Path
    import numpy as np
    import pandas as pd
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.model_selection import StratifiedGroupKFold
    from app.services.nlp.classifier import _build_template_groups
    from app.services.nlp.preprocessor import normalize_complaint_text

    dataset_path = Path(__file__).resolve().parents[2] / "combined_college_complaints_dataset.csv"
    df = pd.read_csv(dataset_path)[["complaint", "category"]].dropna()
    df["normalized_text"] = df["complaint"].astype(str).apply(normalize_complaint_text)
    dedup = df.drop_duplicates(subset=["normalized_text"], keep="first").reset_index(drop=True)

    texts = dedup["normalized_text"].tolist()
    y = dedup["category"].to_numpy()
    groups = _build_template_groups(texts, similarity_threshold=0.65)

    cv = StratifiedGroupKFold(n_splits=5)
    vec = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
    X = vec.fit_transform(texts)

    for train_idx, val_idx in cv.split(texts, y, groups):
        assert set(groups[train_idx]).isdisjoint(set(groups[val_idx]))
        cross_sim = (X[train_idx] @ X[val_idx].T).toarray()
        assert float(np.max(cross_sim)) < 0.65


def test_safety_false_positive_mitigation_and_oov_duplicate(test_context):
    # Negated / drill context should not falsely escalate as Critical safety incident
    drill_res = assess_severity(
        "False alarm after scheduled fire drill and no smoke was observed",
        category="Security",
    )
    assert drill_res.safety_indicator_triggered is False
    assert drill_res.severity != SeverityLevel.CRITICAL

    # Real safety hazard still triggers Critical and human review
    hazard_res = assess_severity(
        "Active gas leak reported inside chemistry lab",
        category="Laboratory",
    )
    assert hazard_res.safety_indicator_triggered is True
    assert hazard_res.severity == SeverityLevel.CRITICAL
    assert hazard_res.needs_human_review is True

    # Identical OOV complaint should still be flagged via normalized exact match
    client = test_context["client"]
    client.post(
        "/api/auth/register",
        json={"full_name": "OOV Student", "email": "oov@student.edu", "password": "Password123!"},
    )
    headers = login_headers(client, "oov@student.edu", "Password123!")

    r1 = client.post("/api/complaints", headers=headers, json={"complaint_text": "xyloqwert zxcvbnm"})
    r2 = client.post("/api/complaints", headers=headers, json={"complaint_text": "xyloqwert zxcvbnm"})
    assert r1.status_code == 201 and r2.status_code == 201
    assert r2.json()["possible_duplicate"] is True
    assert r2.json()["analysis"]["max_similarity_score"] == 1.0
