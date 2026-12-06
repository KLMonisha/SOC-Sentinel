"""Re-assess a persisted case: planner candidates, counterfactual recomputation, investigation re-assessment.

Everything here is computed from stored source events with the same pipeline the upload uses
(detection -> ATT&CK -> confidence -> correlation/risk -> build_case). Nothing here writes to the database."""
from collections import Counter
from types import SimpleNamespace

from app.models.events import SecurityEvent
from app.services.assessment import assess_telemetry_coverage, enrich_alerts_with_confidence
from app.services.case_builder import build_case, case_from_alerts
from app.services.correlation import correlate_alerts
from app.services.detection import run_detection
from app.services.evidence_planner import match_events
from app.services.mitre_mapping import enrich_alerts_with_attack

TOOLS = ("get_related_auth_events", "get_post_login_activity", "get_ip_context")
_AUTH_SUCCESS = "authentication_success"


def row_to_event(r) -> SecurityEvent:
    return SecurityEvent(event_id=r["event_id"], dataset_id=r["dataset_id"], timestamp=r["timestamp"],
                         event_type=r["event_type"], username=r["username"], source_ip=r["source_ip"],
                         destination_ip=r["destination_ip"], host=r["host"], resource=r["resource"],
                         outcome=r["outcome"], source=r["source_file"], line_number=r["line_number"],
                         raw_text=r["raw_text"], raw_hash=r["raw_sha256"],
                         canonical_json_sha256=r["canonical_json_sha256"], raw_record=r["raw_record"] or {})


def _alerts(events: list[SecurityEvent]) -> list[dict]:
    return enrich_alerts_with_confidence(enrich_alerts_with_attack(run_detection(events)), events)


def _iso(ts) -> str:
    return ts.isoformat().replace("+00:00", "Z")


# ----------------------------------------------------------------- planner
def planner_candidates(case_events, dataset_index, used, budget_remaining: int) -> list[dict]:
    """Proposals for the three agreed tools, built from the case's most frequent user and source IP.

    relevance: share of the case's events that involve the candidate's entity.
    expected_uncertainty_reduction: share of the resulting evidence that would be NEW, i.e.
        new / (new + case events), from a dry run of the exact retrieval (nothing is charged).
    At most one candidate is recommended: the unused one that would add the most new events."""
    if not case_events:
        return []
    n = len(case_events)
    case_ids = {e["event_id"] for e in case_events}
    users = Counter(e["username"] for e in case_events if e["username"])
    ips = Counter(e["source_ip"] for e in case_events if e["source_ip"])
    user = users.most_common(1)[0][0] if users else None
    ip = ips.most_common(1)[0][0] if ips else None
    used_set = {(u["tool"], tuple(sorted((u["params"] or {}).items()))) for u in used}

    proposals = []
    if user:
        proposals.append(("get_related_auth_events", {"username": user},
                          sum(1 for e in case_events if e["username"] == user)))
        successes = [e["timestamp"] for e in case_events if e["username"] == user and e["event_type"] == _AUTH_SUCCESS]
        if successes:
            proposals.append(("get_post_login_activity", {"username": user, "after": _iso(max(successes))},
                              sum(1 for e in case_events if e["username"] == user)))
    if ip:
        proposals.append(("get_ip_context", {"source_ip": ip}, sum(1 for e in case_events if e["source_ip"] == ip)))

    index = [r if isinstance(r, SimpleNamespace) else SimpleNamespace(**dict(r)) for r in dataset_index]
    out = []
    for tool, params, involved in proposals:
        new = len(match_events(index, tool, params, case_ids))
        is_used = (tool, tuple(sorted(params.items()))) in used_set
        entity = params.get("username") or params.get("source_ip")
        if is_used:
            reason = "Already run for this case."
        elif new:
            reason = f"A dry run finds {new} event(s) not yet in this case. '{entity}' appears in {involved} of {n} case events."
        else:
            reason = "A dry run finds no events outside this case; running it would spend budget without new evidence."
        out.append({"tool": tool, "params": params, "relevance": round(involved / n, 3),
                    "expected_uncertainty_reduction": round(new / (new + n), 3), "retrieval_cost": 1,
                    "recommended": False, "reason": reason, "used": is_used, "_new": new})

    pick = max((c for c in out if not c["used"] and c["_new"] > 0), key=lambda c: c["_new"], default=None)
    if pick and budget_remaining > 0:
        pick["recommended"] = True
        pick["reason"] = "Recommended: adds the most new evidence. " + pick["reason"]
    for c in out:
        del c["_new"]
    return out


# ----------------------------------------------------------------- counterfactual
def recompute_without(case_row, case_event_ids: list[str], dataset_events: list[SecurityEvent],
                      excluded: set[str]) -> dict:
    """Re-run the full upload pipeline on the dataset minus `excluded`, then keep the recomputed case(s)
    that continue this case: same correlation key (or an alert-keyed case) overlapping its remaining events.
    With nothing excluded this reproduces the stored assessment."""
    events = [e for e in dataset_events if e.event_id not in excluded]
    remaining = set(case_event_ids) - excluded
    by_id = {e.event_id: e for e in events}
    alerts = _alerts(events)
    a_by = {a["alert_id"]: a for a in alerts}
    coverage = assess_telemetry_coverage(events)

    kept_alerts: dict[str, dict] = {}
    for c in correlate_alerts(alerts, events):
        same_key = c["correlation_key"] == case_row["correlation_key"] or c["correlation_key"].startswith("alert_")
        if same_key and remaining.intersection(c["event_ids"]):
            for aid in c["alert_ids"]:
                kept_alerts[aid] = a_by[aid]
    alerts_kept = list(kept_alerts.values())
    cited = {e for a in alerts_kept for e in a["event_ids"]}
    case_events = sorted((remaining | cited) & set(by_id))
    pseudo = case_from_alerts(case_row["case_id"], case_row["correlation_key"], case_row["anchor_event_id"],
                              alerts_kept, case_events)
    return build_case(pseudo, a_by, by_id, coverage)


# ----------------------------------------------------------------- investigation
def reassess_with(case_row, case_events: list[SecurityEvent], retrieved: list[SecurityEvent],
                  dataset_events: list[SecurityEvent]) -> dict:
    """New assessment for the case's events plus newly retrieved ones (detection runs on that expanded set).
    Coverage stays dataset-wide, as at upload."""
    expanded = {e.event_id: e for e in [*case_events, *retrieved]}
    events = sorted(expanded.values(), key=lambda e: (e.timestamp, e.source, e.line_number, e.event_id))
    alerts = _alerts(events)
    pseudo = case_from_alerts(case_row["case_id"], case_row["correlation_key"], case_row["anchor_event_id"],
                              alerts, list(expanded))
    return build_case(pseudo, {a["alert_id"]: a for a in alerts}, expanded, assess_telemetry_coverage(dataset_events))
