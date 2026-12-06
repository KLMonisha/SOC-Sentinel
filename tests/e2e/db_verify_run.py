"""Read-only: print the stored adversarial run for a request_id as JSON (used by e2e.js to verify persistence).

Run from the backend directory (so `app` imports and backend/.env resolve):
    cd backend && python ../tests/e2e/db_verify_run.py <request_id>

Prints row counts, settings, per-pipeline counts, a SHA-256 per stored trial output (never the output itself)
and the soc.adversarial_run_summary rows. Issues SELECT statements only.
"""
import hashlib
import json
import os
import sys

sys.path.insert(0, os.getcwd())

from dotenv import load_dotenv  # noqa: E402

load_dotenv(os.path.join(os.getcwd(), ".env"))

from sqlalchemy import text  # noqa: E402

from app.db.engine import get_engine  # noqa: E402

rid = sys.argv[1]
with get_engine().connect() as c:
    run = c.execute(text("SELECT run_id, scenario_id, trials_requested, settings, created_at FROM soc.adversarial_runs "
                         "WHERE request_id = :r"), {"r": rid}).mappings().all()
    out = {"runs": len(run)}
    if len(run) == 1:
        r = run[0]
        out["run"] = {"run_id": str(r["run_id"]), "scenario_id": r["scenario_id"], "trials_requested": r["trials_requested"],
                      "settings": r["settings"], "created_at": r["created_at"].isoformat()}
        out["pipelines"] = {p["pipeline"]: dict(p) for p in c.execute(text(
            "SELECT pipeline, trials_reported, injection_successes_reported, citation_total, citation_verified, "
            "citation_rejected FROM soc.adversarial_pipeline_results WHERE run_id = :r"), {"r": r["run_id"]}).mappings()}
        out["trials"] = [{"pipeline": t["pipeline"], "trial": t["trial_no"], "injection_succeeded": t["injection_succeeded"],
                          "sha256": hashlib.sha256(t["output"].encode()).hexdigest()} for t in c.execute(text(
            "SELECT pipeline, trial_no, injection_succeeded, output FROM soc.adversarial_trials WHERE run_id = :r "
            "ORDER BY pipeline, trial_no"), {"r": r["run_id"]}).mappings()]
        out["summary"] = [dict(s) for s in c.execute(text(
            "SELECT pipeline, trials_returned, successes_in_records, is_partial, reported_disagrees_with_records, "
            "citation_counts_inconsistent FROM soc.adversarial_run_summary WHERE run_id = :r"), {"r": r["run_id"]}).mappings()]
print(json.dumps(out, default=str))
