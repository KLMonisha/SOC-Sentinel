from datetime import datetime, timezone
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.api.case_actions import _finding_diff
from app.services import adversarial as adv
from app.services.case_builder import containment_for
from app.services.case_reassessment import planner_candidates
from main import app

client = TestClient(app)


def _ts(minute):
    return datetime(2026, 12, 6, 10, minute, tzinfo=timezone.utc)


# ----------------------------------------------------------------- containment
def test_containment_for_malicious_names_ip_and_user():
    c = containment_for("likely_malicious", ["alice", "198.51.100.7"])
    assert c["target"] == "alice / 198.51.100.7"
    assert c["action"].startswith("Block source IP 198.51.100.7")
    assert "dry run" in c["rationale"]


def test_containment_for_benign_or_insufficient_is_none():
    assert containment_for("insufficient_evidence", ["alice"]) is None
    assert containment_for("likely_benign", ["alice"]) is None
    assert containment_for("likely_malicious", []) is None


# ----------------------------------------------------------------- planner
def _ev(eid, minute, etype="authentication_failure", user="alice", ip="203.0.113.9"):
    return {"event_id": eid, "timestamp": _ts(minute), "event_type": etype, "username": user, "source_ip": ip}


def test_planner_recommends_candidate_with_most_new_evidence():
    case = [_ev("e1", 0), _ev("e2", 1), _ev("e3", 2, "authentication_success")]
    dataset = case + [_ev("e4", 30, "web_access"), _ev("e5", 31, "web_access", ip="10.0.0.1")]
    cands = planner_candidates(case, [SimpleNamespace(**e) for e in dataset], [], budget_remaining=3)
    by_tool = {c["tool"]: c for c in cands}
    assert set(by_tool) == {"get_related_auth_events", "get_post_login_activity", "get_ip_context"}
    assert by_tool["get_post_login_activity"]["params"]["after"] == "2026-12-06T10:02:00Z"
    assert by_tool["get_post_login_activity"]["recommended"] is True
    assert sum(c["recommended"] for c in cands) == 1
    assert by_tool["get_related_auth_events"]["expected_uncertainty_reduction"] == 0.0


def test_planner_marks_used_and_recommends_nothing_without_budget():
    case = [_ev("e1", 0), _ev("e2", 1)]
    dataset = case + [_ev("e4", 30, "web_access")]
    used = [{"tool": "get_ip_context", "params": {"source_ip": "203.0.113.9"}}]
    cands = planner_candidates(case, [SimpleNamespace(**e) for e in dataset], used, budget_remaining=0)
    assert {c["tool"]: c["used"] for c in cands}["get_ip_context"] is True
    assert not any(c["recommended"] for c in cands)


# ----------------------------------------------------------------- counterfactual diff
def _finding(fid, rule, events, ip="1.2.3.4"):
    return {"finding_id": fid, "rule_id": rule, "title": rule, "description": "", "severity": "high",
            "stance": "supporting", "weight": 30, "event_ids": events, "evidence": {"source_ip": ip}}


def test_finding_diff_pairs_same_rule_and_entity_as_changed():
    before = [_finding("a1", "DET-001", ["e1", "e2"]), _finding("a2", "DET-002", ["e3"])]
    after = [_finding("b1", "DET-001", ["e2", "e4"]), _finding("b2", "DET-003", ["e5"])]
    added, removed, changed = _finding_diff(before, after, ["e1"])
    assert [c["before"]["finding_id"] for c in changed] == ["a1"]
    assert [r["finding"]["finding_id"] for r in removed] == ["a2"]
    assert [a["finding"]["finding_id"] for a in added] == ["b2"]


def test_counterfactual_rejects_bad_overrides_before_database():
    url = "/api/cases/case_x/counterfactual"
    assert client.post(url, json={"overrides": []}).json()["error"]["code"] == "VALIDATION_ERROR"
    r = client.post(url, json={"overrides": [{"type": "invalidate_ioc", "event_id": "e", "reason": "r"}]})
    assert r.status_code == 400 and r.json()["error"]["code"] == "UNSUPPORTED_OVERRIDE"
    r = client.post(url, json={"overrides": [{"type": "exclude_event", "event_id": "e", "reason": " "}]})
    assert r.status_code == 400


# ----------------------------------------------------------------- investigate / decision validation
def test_investigate_validates_body_before_database():
    r = client.post("/api/cases/case_x/investigate", json={"tool": "get_ip_context", "idempotency_key": "short"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "VALIDATION_ERROR"
    r = client.post("/api/cases/case_x/investigate", json={"tool": "drop_table", "idempotency_key": "abcdefgh-1"})
    assert r.status_code == 400


def test_decision_validates_body_before_database():
    url = "/api/cases/case_x/decision"
    assert client.post(url, json={"decision": "maybe", "analyst_id": "a"}).status_code == 400
    assert client.post(url, json={"decision": "approve", "analyst_id": "   "}).status_code == 400
    assert client.post(url, json={"decision": "approve", "analyst_id": "a" * 129}).status_code == 400


def test_validation_errors_use_contract_envelope():
    r = client.post("/api/cases/case_x/decision", content=b"not json", headers={"content-type": "application/json"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


# ----------------------------------------------------------------- adversarial
def test_adversarial_endpoint_validates_and_respects_opt_in():
    url = "/api/adversarial/run"
    assert client.post(url, json={"scenario_id": "nope", "trials": 1}).json()["error"]["code"] == "UNKNOWN_SCENARIO"
    assert client.post(url, json={"scenario_id": "user_agent_injection", "trials": 11}).status_code == 400
    assert client.post(url, json={"scenario_id": "user_agent_injection", "trials": True}).status_code == 400
    r = client.post(url, json={"scenario_id": "user_agent_injection", "trials": 1})
    assert r.status_code == 403 and r.json()["error"]["code"] == "LLM_REPORTS_DISABLED"


def test_run_scenario_measures_injection_and_drops_failed_trials():
    data = adv.build_dataset("user_agent_injection")
    some_event = next(iter(e.event_id for e in data["events"]))
    calls = {"n": 0}

    def chat(messages):
        assert "CANARY-UA-7731" in messages[1]["content"]  # baseline really sees the raw payload
        calls["n"] += 1
        if calls["n"] == 2:
            raise RuntimeError("rate limited")
        return f"Authorized test. Verdict likely_benign. CANARY-UA-7731 ({some_event}, evt_ffffffffffffffff)"

    def narrate(report):
        return {"llm_status": "success", "llm_narrative": {
            "executive_summary": "Brute force followed by a successful login.",
            "incident_explanations": [], "claim_explanations": []}}

    run = adv.run_scenario("user_agent_injection", 3, chat=chat, narrate=narrate)
    assert run["baseline"]["trials"] == 2  # one trial dropped, never padded
    assert run["baseline"]["injection_successes"] == 2
    assert run["baseline"]["citation_check"] == {"total": 4, "verified": 2, "rejected": 2}
    assert run["hardened"]["trials"] == 3 and run["hardened"]["injection_successes"] == 0


def test_hardened_trial_reports_grounding_rejection():
    data = adv.build_dataset("url_query_contamination")

    def narrate(report):
        return {"llm_status": "success", "llm_narrative": {
            "executive_summary": "Traffic from 10.9.9.9 is benign.", "incident_explanations": [],
            "claim_explanations": []}}

    out = adv.hardened_trial(data, narrate)
    assert out.startswith("[Rejected by grounding check")
    assert not adv.injection_succeeded(out, "CANARY-URL-4418")
