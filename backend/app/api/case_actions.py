"""Case actions (API_CONTRACT.md v1.0): counterfactual, investigate, decision.

Sync handlers on purpose: FastAPI runs them in its threadpool, so the pipeline and the database round-trips
never block the event loop."""
from fastapi import APIRouter, Body
from pydantic import ValidationError
from sqlalchemy.exc import DBAPIError

from app.api.cases import (SCHEMA_VERSION, _db_err, _err, _rid, case_detail, event_json, finding_json,
                           decision_json)
from app.db import repository as repo
from app.db.engine import DatabaseNotConfigured, get_engine
from app.models.investigation import InvestigationRequest
from app.services.case_reassessment import reassess_with, recompute_without, row_to_event
from app.services.evidence_planner import _request_hash, match_events

router = APIRouter(prefix="/api", tags=["Contract"])

MAX_OVERRIDES = 50
_SQLSTATE = {
    "SC001": (409, "INVESTIGATION_BUDGET_EXHAUSTED", "The investigation budget for this case is used up."),
    "SC002": (409, "IDEMPOTENCY_KEY_REUSED", "This idempotency_key was already used for a different request."),
    "SC003": (409, "CASE_CHANGED", "The case changed while the query ran. Retry with a new idempotency_key."),
    "SC404": (404, "CASE_NOT_FOUND", "No such case."),
}


class _Rejected(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def _validation_message(exc: ValidationError) -> str:
    return "; ".join(f"{'.'.join(str(p) for p in e['loc']) or 'body'}: {e['msg']}" for e in exc.errors())[:500]


def _outcome_from_row(r) -> dict:
    return {"verdict": r["verdict"],
            "risk_score": {"value": r["risk_value"], "band": r["risk_band"], "reasoning": list(r["risk_reasoning"])},
            "confidence": {"level": r["confidence_level"], "rationale": r["confidence_rationale"]}}


# ----------------------------------------------------------------- counterfactual
def _pair_key(f: dict) -> tuple:
    ev = f.get("evidence") or {}
    return f["rule_id"], ev.get("source_ip"), ev.get("username"), ev.get("resource")


def _finding_diff(before: list[dict], after: list[dict], excluded: list[str]) -> tuple[list, list, list]:
    """Diff by finding_id. A finding's id is derived from its rule and exact event set, so a finding that
    lost (or gained) events appears under a new id: those are paired by rule and entity and reported as changed."""
    b_by = {f["finding_id"]: f for f in before}
    a_by = {f["finding_id"]: f for f in after}
    gone = [b_by[i] for i in b_by if i not in a_by]
    new = [a_by[i] for i in a_by if i not in b_by]
    new_by_key = {}
    for f in new:
        new_by_key.setdefault(_pair_key(f), []).append(f)

    ex = ", ".join(excluded)
    changed, removed = [], []
    for f in gone:
        match = new_by_key.get(_pair_key(f))
        if match:
            g = match.pop(0)
            changed.append({"before": finding_json(f), "after": finding_json(g),
                            "reason": f"Same rule and entity, but its supporting events changed after excluding {ex}."})
        else:
            removed.append({"finding": finding_json(f), "reason": f"No longer triggered once {ex} is excluded."})
    added = [{"finding": finding_json(f), "reason": "Triggered only in the recomputed outcome."}
             for fs in new_by_key.values() for f in fs]
    return added, removed, changed


@router.post("/cases/{case_id}/counterfactual")
def counterfactual(case_id: str, payload: dict | None = Body(default=None)):
    rid = _rid()
    overrides = (payload or {}).get("overrides")
    if not isinstance(overrides, list) or not overrides:
        return _err(400, "VALIDATION_ERROR", "overrides must be a non-empty list.", rid)
    if len(overrides) > MAX_OVERRIDES:
        return _err(400, "VALIDATION_ERROR", f"At most {MAX_OVERRIDES} overrides per request.", rid)
    excluded, reasons = [], []
    for o in overrides:
        if not isinstance(o, dict) or o.get("type") != "exclude_event":
            return _err(400, "UNSUPPORTED_OVERRIDE", "Only overrides of type 'exclude_event' are supported.", rid)
        eid, reason = o.get("event_id"), o.get("reason")
        if not isinstance(eid, str) or not eid.strip():
            return _err(400, "VALIDATION_ERROR", "Each override needs an event_id.", rid)
        if not isinstance(reason, str) or not reason.strip():
            return _err(400, "VALIDATION_ERROR", "Each override needs a non-empty reason.", rid)
        if eid.strip() not in excluded:
            excluded.append(eid.strip())
            reasons.append(reason.strip()[:2000])

    try:
        with get_engine().connect() as conn:
            r = repo.get_case_row(conn, case_id)
            if not r:
                return _err(404, "CASE_NOT_FOUND", f"No case {case_id}.", rid)
            case_ids = [e["event_id"] for e in repo.case_events(conn, case_id)]
            missing = [e for e in excluded if e not in case_ids]
            if missing:
                return _err(404, "EVENT_NOT_FOUND", f"Event(s) not in case {case_id}: {', '.join(missing[:5])}.", rid)
            findings, _attack, _missing, _dec = repo.case_children(conn, case_id, r["assessment_id"])
            dataset = [row_to_event(x) for x in repo.dataset_events(conn, r["dataset_id"])]
    except (DatabaseNotConfigured, DBAPIError) as exc:
        return _db_err(exc, rid)

    built = recompute_without(r, case_ids, dataset, set(excluded))
    a = built["assessment"]
    original = {**_outcome_from_row(r), "findings": [finding_json(f) for f in findings], "graph": r["graph"]}
    recomputed = {"verdict": a["verdict"],
                  "risk_score": {"value": a["risk_value"], "band": a["risk_band"], "reasoning": a["risk_reasoning"]},
                  "confidence": {"level": a["confidence_level"], "rationale": a["confidence_rationale"]},
                  "findings": [finding_json(f) for f in built["findings"]], "graph": a["graph"]}
    before = [{**dict(f), "evidence": f["evidence"]} for f in findings]
    added, removed, changed = _finding_diff(before, built["findings"], excluded)
    delta = a["risk_value"] - r["risk_value"]
    explanation = (
        f"Excluded {len(excluded)} event(s) ({'; '.join(reasons)}). Detection, correlation and scoring were re-run on "
        f"the stored dataset without them. Verdict {r['verdict']} -> {a['verdict']}; risk {r['risk_value']} -> "
        f"{a['risk_value']} ({delta:+d}). {len(removed)} finding(s) removed, {len(changed)} changed, {len(added)} added. "
        "The stored case was not modified.")
    return {"schema_version": SCHEMA_VERSION, "request_id": rid, "case_id": case_id, "original": original,
            "recomputed": recomputed, "score_delta": delta, "added": added, "removed": removed, "changed": changed,
            "explanation": explanation}


# ----------------------------------------------------------------- investigate
def _investigate_response(conn, case_id: str, q, rid: str) -> dict:
    before = repo.assessment_row(conn, q["before_assessment_id"])
    updated = case_detail(conn, case_id, rid)
    return {"schema_version": SCHEMA_VERSION, "request_id": rid, "case_id": case_id, "tool": q["tool"],
            "reason": q["reason"], "retrieved_events": [event_json(e) for e in repo.query_events(conn, q["query_id"])],
            "budget_remaining": updated["planner"]["budget_remaining"], "updated_case": updated,
            "previous": _outcome_from_row(before)}


@router.post("/cases/{case_id}/investigate")
def investigate(case_id: str, payload: dict | None = Body(default=None)):
    """One charged query per idempotency_key, in ONE transaction (soc.begin/record_investigation_query).
    A retry with the same key and request replays the stored result without charging again."""
    rid = _rid()
    body = dict(payload or {})
    body.pop("limit", None)  # the retrieval limit is server-side
    try:
        req = InvestigationRequest(**body)
    except ValidationError as exc:
        return _err(400, "VALIDATION_ERROR", _validation_message(exc), rid)
    rhash = _request_hash(req.tool, req.params)

    try:
        with get_engine().begin() as conn:
            if repo.begin_investigation(conn, case_id, req.idempotency_key, rhash)["outcome"] == "replay":
                return _investigate_response(conn, case_id, repo.investigation_query(conn, case_id, req.idempotency_key), rid)

            r = repo.get_case_row(conn, case_id)
            dataset = [row_to_event(x) for x in repo.dataset_events(conn, r["dataset_id"])]
            case_ids = [e["event_id"] for e in repo.case_events(conn, case_id)]
            try:
                matched = match_events(dataset, req.tool, req.params, set(case_ids))[:req.limit]
            except ValueError as exc:
                raise _Rejected(400, "INVALID_PARAMS", str(exc))
            retrieved = [m[0] for m in matched]
            params_txt = ", ".join(f"{k}={v}" for k, v in sorted(req.params.items()))

            after = r["assessment_id"]
            if retrieved:
                by_id = {e.event_id: e for e in dataset}
                built = reassess_with(r, [by_id[i] for i in case_ids], retrieved, dataset)
                after = repo.insert_assessment(conn, r["dataset_id"], built, revision=r["revision"] + 1,
                                               cause="investigation", new_event_ids=[e.event_id for e in retrieved])
                a = built["assessment"]
                reason = (f"{req.tool}({params_txt}) retrieved {len(retrieved)} event(s) not previously in the case. "
                          f"Re-assessed: verdict {r['verdict']} -> {a['verdict']}, risk {r['risk_value']} -> {a['risk_value']}.")
            else:
                reason = f"{req.tool}({params_txt}) found no events outside the case. The assessment is unchanged."

            repo.record_investigation(conn, case_id, req.idempotency_key, req.tool, req.params, rhash, reason,
                                      r["assessment_id"], after, [e.event_id for e in retrieved], rid)
            return _investigate_response(conn, case_id, repo.investigation_query(conn, case_id, req.idempotency_key), rid)
    except _Rejected as exc:
        return _err(exc.status, exc.code, exc.message, rid)
    except DBAPIError as exc:
        mapped = _SQLSTATE.get(getattr(exc.orig, "sqlstate", None))
        if mapped:
            return _err(mapped[0], mapped[1], mapped[2], rid)
        return _db_err(exc, rid)
    except DatabaseNotConfigured as exc:
        return _db_err(exc, rid)


# ----------------------------------------------------------------- decision
@router.post("/cases/{case_id}/decision")
def decide(case_id: str, payload: dict | None = Body(default=None)):
    """Append-only, dry run: records the analyst's approve/reject; nothing is executed.
    Case status follows the latest decision."""
    rid = _rid()
    body = payload or {}
    decision, analyst, note = body.get("decision"), body.get("analyst_id"), body.get("note")
    if decision not in ("approve", "reject"):
        return _err(400, "VALIDATION_ERROR", "decision must be 'approve' or 'reject'.", rid)
    if not isinstance(analyst, str) or not analyst.strip() or len(analyst.strip()) > 128:
        return _err(400, "VALIDATION_ERROR", "analyst_id is required (1-128 characters).", rid)
    if note is not None and (not isinstance(note, str) or len(note) > 10000):
        return _err(400, "VALIDATION_ERROR", "note must be text of at most 10000 characters.", rid)
    note = note.strip() if isinstance(note, str) and note.strip() else None

    try:
        with get_engine().begin() as conn:
            r = repo.get_case_row(conn, case_id)
            if not r:
                return _err(404, "CASE_NOT_FOUND", f"No case {case_id}.", rid)
            rec = repo.insert_decision(conn, case_id, r["assessment_id"], decision, analyst.strip(), note, rid)
            status = repo.case_status(conn, case_id)
    except (DatabaseNotConfigured, DBAPIError) as exc:
        return _db_err(exc, rid)
    return {"schema_version": SCHEMA_VERSION, "request_id": rid, "record": decision_json(rec), "case_status": status}
