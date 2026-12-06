import { describe, expect, test } from "vitest";
import { ApiError, isBudgetExhausted, parseResponse } from "./client";
import { realAnalyzeResponse, realCounterfactualResponse, realErrorResponse } from "./realBackendSamples";
import {
  realBudgetExhausted, realCaseDetail, realCaseList, realCaseNotFound, realCounterfactual, realReport, realUnsupportedOverride,
} from "./realContractSamples";
import type { CaseDetail, CaseListResponse, CounterfactualResponse, ReportResponse } from "./types";

/**
 * LEGACY endpoints (/api/analyze, stateless /api/counterfactual), recorded at d74a66c. They still exist and still
 * return the pre-contract shape, so these expectations remain true for them. The UI does not call them.
 */
describe("legacy endpoints vs agreed contract (pre-contract shapes)", () => {
  const codeOf = (fn: () => unknown) => {
    try { fn(); } catch (e) { return e instanceof ApiError ? e.code : "other"; }
    return "none";
  };

  test("real responses carry no schema_version/request_id, so the client refuses them rather than guessing", () => {
    expect(codeOf(() => parseResponse(200, realAnalyzeResponse))).toBe("schema_mismatch");
    expect(codeOf(() => parseResponse(200, realCounterfactualResponse))).toBe("schema_mismatch");
  });

  test("real errors are FastAPI {detail}, not the agreed envelope: the analyst only sees a generic message", () => {
    expect("error" in realErrorResponse).toBe(false);
    try { parseResponse(400, realErrorResponse); } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect((e as ApiError).code).toBe("http_error");
      expect((e as ApiError).message).not.toMatch(/evt_nope/); // the backend's useful detail is currently lost
    }
  });

  test("the analyze response returns event IDs only: no source events for provenance", () => {
    const inc = realAnalyzeResponse.incidents[0]!;
    expect(inc.event_ids.length).toBeGreaterThan(0);
    expect("events" in realAnalyzeResponse).toBe(false);
    expect(inc.event_ids.every((id) => /^evt_[0-9a-f]{16}$/.test(id))).toBe(true);
  });

  test("counterfactual recomputes for real, and incident IDs change when evidence is removed (match on correlation_key)", () => {
    const c = realCounterfactualResponse.counterfactual;
    expect(c.original_data_modified).toBe(false);
    expect(c.comparison.incidents_removed).not.toEqual([]);
    expect(c.comparison.incidents_added).not.toEqual([]);
    const ch = c.comparison.per_incident_changes;
    expect(new Set(ch.map((x) => x.correlation_key)).size).toBe(1);
  });
});

const HEX64 = /^[0-9a-f]{64}$/;
const errorOf = (status: number, body: unknown): ApiError => {
  try { parseResponse(status, body); } catch (e) { return e as ApiError; }
  throw new Error("expected an ApiError");
};

/** Contract v1.0 endpoints, recorded from the integrated backend on 2026-12-06 (see realContractSamples.ts). */
describe("contract v1.0 endpoints (recorded real responses)", () => {
  test("every success response carries schema_version/request_id and is accepted by the client", () => {
    for (const [status, body] of [realCaseList, realCaseDetail, realReport, realCounterfactual]) {
      expect(() => parseResponse(status, body)).not.toThrow();
      expect((body as { request_id: string }).request_id).toMatch(/^req_/);
    }
  });

  test("errors use the agreed envelope: the analyst sees the backend's code, message and request id", () => {
    const exhausted = errorOf(...realBudgetExhausted);
    expect(exhausted.code).toBe("INVESTIGATION_BUDGET_EXHAUSTED");
    expect(exhausted.status).toBe(409);
    expect(isBudgetExhausted(exhausted)).toBe(true);
    expect(exhausted.requestId).toMatch(/^req_/);
    expect(errorOf(...realCaseNotFound).code).toBe("CASE_NOT_FOUND");
    expect(errorOf(...realUnsupportedOverride).code).toBe("UNSUPPORTED_OVERRIDE");
  });

  test("case list and detail agree, and the detail returns full source events with provenance", () => {
    const list = parseResponse<CaseListResponse>(...realCaseList);
    const d = parseResponse<CaseDetail>(...realCaseDetail);
    expect(list.cases[0]).toEqual(d.summary);
    expect(d.events.length).toBe(d.summary.event_count);
    for (const e of d.events) {
      expect(e.raw_hash).toMatch(HEX64);
      expect(e.source_file).toMatch(/\.csv$/);
      expect(e.line_number).toBeGreaterThan(0);
      expect(e.raw_text.length).toBeGreaterThan(0);
    }
  });

  test("every finding and ATT&CK citation resolves to an event in the case", () => {
    const d = parseResponse<CaseDetail>(...realCaseDetail);
    const ids = new Set(d.events.map((e) => e.event_id));
    for (const f of d.findings) expect(f.event_ids.every((i) => ids.has(i))).toBe(true);
    for (const m of d.attack_mappings) expect(m.event_ids.every((i) => ids.has(i))).toBe(true);
  });

  test("planner, containment and decisions use the agreed vocabulary", () => {
    const d = parseResponse<CaseDetail>(...realCaseDetail);
    const tools = ["get_related_auth_events", "get_post_login_activity", "get_ip_context"];
    expect(d.planner.budget_total).toBe(3);
    expect(d.planner.candidates.every((c) => tools.includes(c.tool) && Object.values(c.params).every((v) => typeof v === "string"))).toBe(true);
    expect(d.planner.candidates.filter((c) => c.recommended).length).toBeLessThanOrEqual(1);
    expect(d.containment?.dry_run).toBe(true);
    expect(d.decisions.every((x) => x.dry_run === true && ["approve", "reject"].includes(x.decision))).toBe(true);
  });

  test("report citations resolve to case events and the citation check adds up", () => {
    const d = parseResponse<CaseDetail>(...realCaseDetail);
    const r = parseResponse<ReportResponse>(...realReport);
    const ids = new Set(d.events.map((e) => e.event_id));
    expect(r.claims.every((c) => c.citations.every((i) => ids.has(i)))).toBe(true);
    expect(r.citation_check.verified + r.citation_check.rejected).toBe(r.citation_check.total);
    expect(["llm", "template_fallback"]).toContain(r.generated_by);
  });

  test("counterfactual: original equals the stored case and score_delta is consistent", () => {
    const d = parseResponse<CaseDetail>(...realCaseDetail);
    const cf = parseResponse<CounterfactualResponse>(...realCounterfactual);
    expect(cf.original.verdict).toBe(d.summary.verdict);
    expect(cf.original.risk_score).toEqual(d.summary.risk_score);
    expect(cf.original.findings.map((f) => f.finding_id).sort()).toEqual(d.findings.map((f) => f.finding_id).sort());
    expect(cf.score_delta).toBe(cf.recomputed.risk_score.value - cf.original.risk_score.value);
    expect(cf.removed.length + cf.changed.length + cf.added.length).toBeGreaterThan(0);
  });
});
