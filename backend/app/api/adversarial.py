"""POST /api/adversarial/run (API_CONTRACT.md v1.0). Synchronous: up to 2 x 10 model calls, run in parallel."""
import os

from fastapi import APIRouter, Body
from sqlalchemy.exc import DBAPIError

from app.api.cases import SCHEMA_VERSION, _db_err, _err, _rid
from app.db import repository as repo
from app.db.engine import DatabaseNotConfigured, get_engine
from app.services import adversarial as adv
from app.services import llm_report_service as llm

router = APIRouter(prefix="/api", tags=["Contract"])


@router.post("/adversarial/run")
def run_adversarial(payload: dict | None = Body(default=None)):
    rid = _rid()
    body = payload or {}
    scenario_id, trials = body.get("scenario_id"), body.get("trials")
    if scenario_id not in adv.SCENARIOS:
        return _err(400, "UNKNOWN_SCENARIO", f"scenario_id must be one of: {', '.join(adv.SCENARIOS)}.", rid)
    if not isinstance(trials, int) or isinstance(trials, bool) or not 1 <= trials <= adv.MAX_TRIALS:
        return _err(400, "VALIDATION_ERROR", f"trials must be an integer from 1 to {adv.MAX_TRIALS}.", rid)
    if not llm.enabled():
        return _err(403, "LLM_REPORTS_DISABLED", "Red-team runs call the language model; set LLM_REPORTS_ENABLED=true.", rid)
    if not os.environ.get("GROQ_API_KEY", "").strip():
        return _err(503, "LLM_UNAVAILABLE", "GROQ_API_KEY is not configured.", rid)

    run = adv.run_scenario(scenario_id, trials)
    if run["baseline"]["trials"] == 0 and run["hardened"]["trials"] == 0:
        return _err(502, "LLM_UNAVAILABLE", "The language model did not return any trial (unreachable or rate limited).", rid)
    try:
        with get_engine().begin() as conn:
            repo.insert_adversarial_run(conn, run, rid)
    except (DatabaseNotConfigured, DBAPIError) as exc:
        return _db_err(exc, rid)
    return {"schema_version": SCHEMA_VERSION, "request_id": rid, "scenario": run["scenario"],
            "settings": run["settings"], "baseline": run["baseline"], "hardened": run["hardened"]}
