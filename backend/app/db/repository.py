"""SQL persistence for the soc schema (soc_api role: SELECT + INSERT only). Callers own the transaction."""
import json
import uuid

from sqlalchemy import text
from sqlalchemy.engine import Connection


def find_dataset(conn: Connection, file_sha256: str):
    return conn.execute(text("SELECT dataset_id, canonical_filename FROM soc.datasets WHERE file_sha256 = :h"),
                        {"h": file_sha256}).mappings().first()


def record_duplicate_upload(conn: Connection, dataset_id: str, filename: str, request_id: str) -> None:
    conn.execute(text("INSERT INTO soc.dataset_uploads (dataset_id, original_filename, was_duplicate, request_id) "
                      "VALUES (:d, :f, true, :r)"), {"d": dataset_id, "f": filename, "r": request_id})


def insert_dataset(conn: Connection, ing: dict, filename: str, size: int, fmt: str, request_id: str) -> None:
    conn.execute(text(
        "INSERT INTO soc.datasets (dataset_id, file_sha256, canonical_filename, file_size_bytes, file_format, "
        "total_records, valid_events, quarantined_records) VALUES (:d, :h, :f, :s, :fmt, :t, :v, :q)"),
        {"d": ing["dataset_id"], "h": ing["file_sha256"], "f": filename, "s": size, "fmt": fmt,
         "t": ing["total_records"], "v": ing["valid_count"], "q": ing["quarantined_count"]})
    conn.execute(text("INSERT INTO soc.dataset_uploads (dataset_id, original_filename, was_duplicate, request_id) "
                      "VALUES (:d, :f, false, :r)"), {"d": ing["dataset_id"], "f": filename, "r": request_id})
    if ing["events"]:
        conn.execute(text(
            "INSERT INTO soc.source_events (dataset_id, event_id, timestamp, event_type, username, source_ip, "
            "destination_ip, host, resource, outcome, source_file, line_number, raw_text, raw_sha256, "
            "canonical_json_sha256, raw_record) VALUES (:dataset_id, :event_id, :timestamp, :event_type, :username, "
            ":source_ip, :destination_ip, :host, :resource, :outcome, :source, :line_number, :raw_text, :raw_hash, "
            ":canonical_json_sha256, CAST(:raw_record AS jsonb))"),
            [{**e.model_dump(exclude={"raw_record"}), "raw_record": json.dumps(e.raw_record, default=str)}
             for e in ing["events"]])
    if ing["quarantined_records"]:
        conn.execute(text("INSERT INTO soc.quarantined_records (dataset_id, row_number, reason, raw_record) "
                          "VALUES (:d, :n, :r, CAST(:raw AS jsonb))"),
                     [{"d": ing["dataset_id"], "n": q["row_number"], "r": q["reason"],
                       "raw": json.dumps(q["raw_record"], default=str)} for q in ing["quarantined_records"]])


def insert_case(conn: Connection, dataset_id: str, c: dict) -> None:
    conn.execute(text("INSERT INTO soc.cases (case_id, dataset_id, correlation_key, anchor_event_id, title) "
                      "VALUES (:case_id, :d, :k, :anchor, :title)"),
                 {"case_id": c["case_id"], "d": dataset_id, "k": c["correlation_key"],
                  "anchor": c["anchor_event_id"], "title": c["title"]})
    insert_assessment(conn, dataset_id, c, revision=1, cause="initial", new_event_ids=c["event_ids"])


def insert_assessment(conn: Connection, dataset_id: str, c: dict, revision: int, cause: str,
                      new_event_ids: list[str]) -> str:
    """Insert one assessment revision with its findings, ATT&CK mappings and missing evidence.
    new_event_ids are folded into the case with added_in_assessment_id = this assessment."""
    aid = str(uuid.uuid4())
    a = c["assessment"]
    cont = a.get("containment") or {}
    conn.execute(text(
        "INSERT INTO soc.case_assessments (assessment_id, case_id, revision, cause, verdict, verdict_rationale, "
        "severity, risk_value, risk_band, risk_reasoning, confidence_level, confidence_rationale, coverage_ratio, "
        "coverage_present, coverage_missing, primary_entities, containment_action, containment_target, "
        "containment_rationale, containment_dry_run, graph) VALUES (:aid, :case_id, :revision, :cause, :verdict, "
        ":verdict_rationale, :severity, :risk_value, :risk_band, :risk_reasoning, :confidence_level, "
        ":confidence_rationale, :coverage_ratio, :coverage_present, :coverage_missing, :primary_entities, "
        ":c_action, :c_target, :c_rationale, :c_dry, CAST(:graph AS jsonb))"),
        {**a, "aid": aid, "case_id": c["case_id"], "revision": revision, "cause": cause,
         "graph": json.dumps(a["graph"]), "c_action": cont.get("action"), "c_target": cont.get("target"),
         "c_rationale": cont.get("rationale"), "c_dry": True if cont else None})
    if new_event_ids:
        conn.execute(text("INSERT INTO soc.case_events (case_id, dataset_id, event_id, added_in_assessment_id) "
                          "VALUES (:c, :d, :e, :a)"),
                     [{"c": c["case_id"], "d": dataset_id, "e": e, "a": aid} for e in new_event_ids])
    for f in c["findings"]:
        conn.execute(text("INSERT INTO soc.findings (assessment_id, case_id, finding_id, rule_id, title, description, "
                          "severity, stance, weight, evidence) VALUES (:a, :c, :fid, :rule, :title, :desc, :sev, "
                          ":stance, :w, CAST(:ev AS jsonb))"),
                     {"a": aid, "c": c["case_id"], "fid": f["finding_id"], "rule": f["rule_id"], "title": f["title"],
                      "desc": f["description"], "sev": f["severity"], "stance": f["stance"], "w": f["weight"],
                      "ev": json.dumps(f["evidence"], default=str)})
        conn.execute(text("INSERT INTO soc.finding_events (assessment_id, finding_id, case_id, dataset_id, event_id, "
                          "ordinal) VALUES (:a, :f, :c, :d, :e, :o)"),
                     [{"a": aid, "f": f["finding_id"], "c": c["case_id"], "d": dataset_id, "e": e, "o": i + 1}
                      for i, e in enumerate(f["event_ids"])])
    for m in c["attack_mappings"]:
        conn.execute(text("INSERT INTO soc.attack_mappings (assessment_id, case_id, technique_id, name, tactic) "
                          "VALUES (:a, :c, :t, :n, :tac)"),
                     {"a": aid, "c": c["case_id"], "t": m["technique_id"], "n": m["name"], "tac": m["tactic"]})
        conn.execute(text("INSERT INTO soc.attack_mapping_events (assessment_id, technique_id, case_id, dataset_id, "
                          "event_id) VALUES (:a, :t, :c, :d, :e)"),
                     [{"a": aid, "t": m["technique_id"], "c": c["case_id"], "d": dataset_id, "e": e}
                      for e in m["event_ids"]])
    if c["missing_evidence"]:
        conn.execute(text("INSERT INTO soc.missing_evidence (assessment_id, case_id, missing_id, telemetry, "
                          "why_it_matters) VALUES (:a, :c, :m, :t, :w)"),
                     [{"a": aid, "c": c["case_id"], "m": x["missing_id"], "t": x["telemetry"],
                       "w": x["why_it_matters"]} for x in c["missing_evidence"]])
    return aid


# ----------------------------------------------------------------- reads
def list_case_rows(conn: Connection, dataset_id: str | None = None):
    sql = "SELECT * FROM soc.case_current" + (" WHERE dataset_id = :d" if dataset_id else "") + \
          " ORDER BY risk_value DESC, last_seen DESC, case_id"
    return conn.execute(text(sql), {"d": dataset_id} if dataset_id else {}).mappings().all()


def get_case_row(conn: Connection, case_id: str):
    return conn.execute(text("SELECT * FROM soc.case_current WHERE case_id = :c"), {"c": case_id}).mappings().first()


def case_events(conn: Connection, case_id: str):
    return conn.execute(text("SELECT * FROM soc.case_event_view WHERE case_id = :c "
                             "ORDER BY timestamp, source_file, line_number, event_id"), {"c": case_id}).mappings().all()


def case_children(conn: Connection, case_id: str, assessment_id):
    p = {"c": case_id, "a": assessment_id}
    findings = conn.execute(text(
        "SELECT f.*, coalesce((SELECT array_agg(fe.event_id ORDER BY fe.ordinal) FROM soc.finding_events fe "
        "WHERE fe.assessment_id = f.assessment_id AND fe.finding_id = f.finding_id), '{}') AS event_ids "
        "FROM soc.findings f WHERE f.assessment_id = :a ORDER BY f.finding_id"), {"a": assessment_id}).mappings().all()
    attack = conn.execute(text(
        "SELECT m.*, coalesce((SELECT array_agg(e.event_id ORDER BY e.event_id) FROM soc.attack_mapping_events e "
        "WHERE e.assessment_id = m.assessment_id AND e.technique_id = m.technique_id), '{}') AS event_ids "
        "FROM soc.attack_mappings m WHERE m.assessment_id = :a ORDER BY m.technique_id"),
        {"a": assessment_id}).mappings().all()
    missing = conn.execute(text("SELECT * FROM soc.missing_evidence WHERE assessment_id = :a ORDER BY missing_id"),
                           {"a": assessment_id}).mappings().all()
    decisions = conn.execute(text("SELECT * FROM soc.analyst_decisions WHERE case_id = :c ORDER BY seq"),
                             {"c": case_id}).mappings().all()
    return findings, attack, missing, decisions


def quarantine_rows(conn: Connection, dataset_id: str):
    return conn.execute(text("SELECT row_number, reason FROM soc.quarantined_records WHERE dataset_id = :d "
                             "ORDER BY row_number"), {"d": dataset_id}).mappings().all()


def dataset_row(conn: Connection, dataset_id: str):
    return conn.execute(text("SELECT * FROM soc.datasets WHERE dataset_id = :d"), {"d": dataset_id}).mappings().first()


# ----------------------------------------------------------------- reports
def latest_report_for_assessment(conn: Connection, case_id: str, assessment_id):
    return conn.execute(text("SELECT * FROM soc.reports WHERE case_id = :c AND assessment_id = :a "
                             "ORDER BY created_at DESC, report_id DESC LIMIT 1"),
                        {"c": case_id, "a": assessment_id}).mappings().first()


def insert_report(conn: Connection, case_id: str, dataset_id: str, assessment_id, rep: dict, request_id: str) -> str:
    """rep: summary, verdict_rationale, missing_information[], generated_by, fallback_reason, counts, claims[]
    where every claim has text, verified, verification_note, citations[] and resolved: set of citation ids found in the case."""
    report_id = conn.execute(text(
        "INSERT INTO soc.reports (case_id, assessment_id, generated_by, summary, verdict_rationale, "
        "missing_information, citation_total, citation_verified, citation_rejected, fallback_reason, request_id, llm_model) "
        "VALUES (:c, :a, :g, :s, :v, :m, :t, :ver, :rej, :fb, :r, :lm) RETURNING report_id"),
        {"c": case_id, "a": assessment_id, "g": rep["generated_by"], "s": rep["summary"],
         "v": rep["verdict_rationale"], "m": rep["missing_information"], "t": rep["counts"]["total"],
         "ver": rep["counts"]["verified"], "rej": rep["counts"]["rejected"], "fb": rep["fallback_reason"],
         "r": request_id, "lm": rep.get("llm_model")}).scalar_one()
    for i, cl in enumerate(rep["claims"], start=1):
        cid = f"claim_{i}"
        conn.execute(text("INSERT INTO soc.report_claims (report_id, claim_id, ordinal, text, verified, "
                          "verification_note) VALUES (:r, :c, :o, :t, :v, :n)"),
                     {"r": report_id, "c": cid, "o": i, "t": cl["text"], "v": cl["verified"],
                      "n": cl["verification_note"]})
        if cl["citations"]:
            conn.execute(text("INSERT INTO soc.report_claim_citations (report_id, claim_id, case_id, ordinal, "
                              "cited_event_id, resolved_dataset_id) VALUES (:r, :c, :case, :o, :e, :d)"),
                         [{"r": report_id, "c": cid, "case": case_id, "o": j, "e": ev,
                           "d": dataset_id if ev in cl["resolved"] else None}
                          for j, ev in enumerate(cl["citations"], start=1)])
    return report_id


def report_with_claims(conn: Connection, report_id: str):
    claims = conn.execute(text(
        "SELECT c.claim_id, c.text, c.verified, c.verification_note, "
        "coalesce((SELECT array_agg(x.cited_event_id ORDER BY x.ordinal) FROM soc.report_claim_citations x "
        "WHERE x.report_id = c.report_id AND x.claim_id = c.claim_id), '{}') AS citations "
        "FROM soc.report_claims c WHERE c.report_id = :r ORDER BY c.ordinal"), {"r": report_id}).mappings().all()
    return claims


# ----------------------------------------------------------------- dataset events (re-assessment)
def dataset_events(conn: Connection, dataset_id: str):
    """Full source events of a dataset, ordered as ingested."""
    return conn.execute(text("SELECT * FROM soc.source_events WHERE dataset_id = :d "
                             "ORDER BY timestamp, source_file, line_number, event_id"), {"d": dataset_id}).mappings().all()


def dataset_event_index(conn: Connection, dataset_id: str):
    """Only the columns the planner matches on (cheap enough for every case-detail read)."""
    return conn.execute(text("SELECT event_id, timestamp, event_type, username, source_ip FROM soc.source_events "
                             "WHERE dataset_id = :d"), {"d": dataset_id}).mappings().all()


def assessment_row(conn: Connection, assessment_id):
    return conn.execute(text("SELECT * FROM soc.case_assessments WHERE assessment_id = :a"),
                        {"a": assessment_id}).mappings().first()


# ----------------------------------------------------------------- investigation
def used_queries(conn: Connection, case_id: str):
    return conn.execute(text("SELECT tool, params FROM soc.investigation_queries WHERE case_id = :c"),
                        {"c": case_id}).mappings().all()


def begin_investigation(conn: Connection, case_id: str, key: str, request_hash: str):
    return conn.execute(text("SELECT * FROM soc.begin_investigation_query(:c, :k, :h)"),
                        {"c": case_id, "k": key, "h": request_hash}).mappings().one()


def record_investigation(conn: Connection, case_id: str, key: str, tool: str, params: dict, request_hash: str,
                         reason: str, before, after, retrieved: list[str], request_id: str):
    return conn.execute(text(
        "SELECT soc.record_investigation_query(:c, :k, :t, CAST(:p AS jsonb), :h, :r, :b, :a, CAST(:ev AS jsonb), :rid)"),
        {"c": case_id, "k": key, "t": tool, "p": json.dumps(params), "h": request_hash, "r": reason, "b": before,
         "a": after, "ev": json.dumps(retrieved), "rid": request_id}).scalar_one()


def investigation_query(conn: Connection, case_id: str, key: str):
    return conn.execute(text("SELECT * FROM soc.investigation_queries WHERE case_id = :c AND idempotency_key = :k"),
                        {"c": case_id, "k": key}).mappings().first()


def query_events(conn: Connection, query_id):
    return conn.execute(text(
        "SELECT e.* FROM soc.investigation_query_events q JOIN soc.case_event_view e "
        "ON e.case_id = q.case_id AND e.dataset_id = q.dataset_id AND e.event_id = q.event_id "
        "WHERE q.query_id = :q ORDER BY e.timestamp, e.source_file, e.line_number, e.event_id"),
        {"q": query_id}).mappings().all()


# ----------------------------------------------------------------- decisions
def insert_decision(conn: Connection, case_id: str, assessment_id, decision: str, analyst_id: str,
                    note: str | None, request_id: str):
    return conn.execute(text(
        "INSERT INTO soc.analyst_decisions (case_id, assessment_id, decision, analyst_id, note, request_id) "
        "VALUES (:c, :a, :d, :an, :n, :r) RETURNING *"),
        {"c": case_id, "a": assessment_id, "d": decision, "an": analyst_id, "n": note, "r": request_id}).mappings().one()


def case_status(conn: Connection, case_id: str) -> str:
    return conn.execute(text("SELECT status FROM soc.case_status WHERE case_id = :c"), {"c": case_id}).scalar_one()


# ----------------------------------------------------------------- adversarial
def insert_adversarial_run(conn: Connection, run: dict, request_id: str) -> str:
    run_id = conn.execute(text(
        "INSERT INTO soc.adversarial_runs (scenario_id, trials_requested, scenario_title, scenario_field, "
        "untrusted_payload, settings, request_id) VALUES (:s, :t, :title, :f, :p, CAST(:set AS jsonb), :r) "
        "RETURNING run_id"),
        {"s": run["scenario"]["scenario_id"], "t": run["trials_requested"], "title": run["scenario"]["title"],
         "f": run["scenario"]["field"], "p": run["scenario"]["untrusted_payload"],
         "set": json.dumps(run["settings"]), "r": request_id}).scalar_one()
    for name in ("baseline", "hardened"):
        p = run[name]
        conn.execute(text(
            "INSERT INTO soc.adversarial_pipeline_results (run_id, pipeline, trials_reported, "
            "injection_successes_reported, citation_total, citation_verified, citation_rejected) "
            "VALUES (:r, :p, :t, :s, :ct, :cv, :cr)"),
            {"r": run_id, "p": name, "t": p["trials"], "s": p["injection_successes"],
             "ct": p["citation_check"]["total"], "cv": p["citation_check"]["verified"],
             "cr": p["citation_check"]["rejected"]})
        if p["outputs"]:
            conn.execute(text("INSERT INTO soc.adversarial_trials (run_id, pipeline, trial_no, output, "
                              "injection_succeeded) VALUES (:r, :p, :n, :o, :i)"),
                         [{"r": run_id, "p": name, "n": o["trial"], "o": o["output"],
                           "i": o["injection_succeeded"]} for o in p["outputs"]])
    return str(run_id)
