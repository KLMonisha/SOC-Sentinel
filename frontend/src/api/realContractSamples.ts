/**
 * REAL responses recorded from the integrated backend (feat/integration, contract v1.0) on 2026-12-06,
 * through FastAPI + PostgreSQL, for a synthetic end-to-end test case (zz_e2e_*.csv, no real user data).
 * Each entry is [httpStatus, body] exactly as returned. Not development fixtures.
 */
export const realCaseList = [200, {
  "schema_version": "1.0",
  "request_id": "req_7e2b356c09e2",
  "cases": [
    {
      "case_id": "case_375d4e8971fd196c",
      "dataset_id": "ds_1d5d9421ba91448d",
      "title": "Successful Login After Repeated Failures (198.51.100.201)",
      "status": "approved",
      "verdict": "likely_malicious",
      "severity": "critical",
      "primary_entities": [
        "e2e_mxbqkpm7",
        "198.51.100.201"
      ],
      "event_count": 9,
      "first_seen": "2026-12-06T14:00:00Z",
      "last_seen": "2026-12-06T16:05:00Z",
      "risk_score": {
        "value": 100,
        "band": "high",
        "reasoning": [
          "Highest contributing alert severity: critical.",
          "2 distinct detection rule(s) contributed.",
          "7 distinct event(s) support the case.",
          "Risk score: 80 base + 8 rule bonus + 12 evidence bonus."
        ]
      }
    }
  ]
}] as const;

export const realCaseDetail = [200, {
  "schema_version": "1.0",
  "request_id": "req_4181f3c0ad5f",
  "summary": {
    "case_id": "case_375d4e8971fd196c",
    "dataset_id": "ds_1d5d9421ba91448d",
    "title": "Successful Login After Repeated Failures (198.51.100.201)",
    "status": "approved",
    "verdict": "likely_malicious",
    "severity": "critical",
    "primary_entities": [
      "e2e_mxbqkpm7",
      "198.51.100.201"
    ],
    "event_count": 9,
    "first_seen": "2026-12-06T14:00:00Z",
    "last_seen": "2026-12-06T16:05:00Z",
    "risk_score": {
      "value": 100,
      "band": "high",
      "reasoning": [
        "Highest contributing alert severity: critical.",
        "2 distinct detection rule(s) contributed.",
        "7 distinct event(s) support the case.",
        "Risk score: 80 base + 8 rule bonus + 12 evidence bonus."
      ]
    }
  },
  "verdict_rationale": "Derived from the backend risk band 'high' (score 100/100) and the lowest alert confidence 'high'. This is a rule-based mapping; no analyst or language-model judgment was applied.",
  "confidence": {
    "level": "high",
    "rationale": "All cited event IDs resolve to available normalized events. 4 supporting events meet the minimum requirement of 4. Required rule evidence is present and supporting event types are consistent with the detection. Confidence reflects evidence completeness and consistency; it is not a probability that an attack occurred. 5 supporting events meet the minimum requirement of 5."
  },
  "coverage": {
    "ratio": 1.0,
    "present": [
      "authentication",
      "web_access",
      "source_attribution",
      "host_context"
    ],
    "missing": []
  },
  "findings": [
    {
      "finding_id": "alert_6f46e5d5d87282c9",
      "rule_id": "DET-002",
      "title": "Successful Login After Repeated Failures",
      "description": "A successful login for e2e_mxbqkpm7 from 198.51.100.201 followed at least 3 failed login attempts within 15 minutes.",
      "severity": "critical",
      "stance": "supporting",
      "weight": 40.0,
      "event_ids": [
        "evt_7d608e1c4e53e1ec",
        "evt_ae230f924a2fe860",
        "evt_bf499310946f3135",
        "evt_d2ecd1dd3e591aa0"
      ]
    },
    {
      "finding_id": "alert_f770dbefeb987722",
      "rule_id": "DET-001",
      "title": "Possible Brute-Force Attack",
      "description": "5 failed login attempts were detected from 198.51.100.201 against user e2e_mxbqkpm7 within 10 minutes.",
      "severity": "high",
      "stance": "supporting",
      "weight": 30.0,
      "event_ids": [
        "evt_021f51c047a0ff95",
        "evt_46fec5b19337aaef",
        "evt_ae230f924a2fe860",
        "evt_d2ecd1dd3e591aa0",
        "evt_e1e578c0b70774b4"
      ]
    }
  ],
  "missing_evidence": [],
  "attack_mappings": [
    {
      "technique_id": "T1110",
      "name": "Brute Force",
      "tactic": "Credential Access",
      "event_ids": [
        "evt_021f51c047a0ff95",
        "evt_46fec5b19337aaef",
        "evt_7d608e1c4e53e1ec",
        "evt_ae230f924a2fe860",
        "evt_bf499310946f3135",
        "evt_d2ecd1dd3e591aa0",
        "evt_e1e578c0b70774b4"
      ]
    }
  ],
  "graph": {
    "edges": [
      {
        "id": "edge_1",
        "state": "observed",
        "source": "ip:198.51.100.201",
        "target": "user:e2e_mxbqkpm7",
        "relation": "authentication_failure",
        "event_ids": [
          "evt_021f51c047a0ff95",
          "evt_46fec5b19337aaef",
          "evt_ae230f924a2fe860",
          "evt_bf499310946f3135",
          "evt_d2ecd1dd3e591aa0",
          "evt_e1e578c0b70774b4"
        ]
      },
      {
        "id": "edge_2",
        "state": "observed",
        "source": "user:e2e_mxbqkpm7",
        "target": "host:web-02",
        "relation": "activity_on",
        "event_ids": [
          "evt_021f51c047a0ff95",
          "evt_11036ab8480ee512",
          "evt_46fec5b19337aaef",
          "evt_55a125908183036b",
          "evt_7d608e1c4e53e1ec",
          "evt_ae230f924a2fe860",
          "evt_bf499310946f3135",
          "evt_d2ecd1dd3e591aa0",
          "evt_e1e578c0b70774b4"
        ]
      },
      {
        "id": "edge_3",
        "state": "observed",
        "source": "ip:198.51.100.201",
        "target": "user:e2e_mxbqkpm7",
        "relation": "web_access",
        "event_ids": [
          "evt_11036ab8480ee512",
          "evt_55a125908183036b"
        ]
      },
      {
        "id": "edge_4",
        "state": "observed",
        "source": "ip:198.51.100.201",
        "target": "user:e2e_mxbqkpm7",
        "relation": "authentication_success",
        "event_ids": [
          "evt_7d608e1c4e53e1ec"
        ]
      }
    ],
    "nodes": [
      {
        "id": "ip:198.51.100.201",
        "kind": "ip",
        "label": "198.51.100.201",
        "state": "observed"
      },
      {
        "id": "user:e2e_mxbqkpm7",
        "kind": "user",
        "label": "e2e_mxbqkpm7",
        "state": "observed"
      },
      {
        "id": "host:web-02",
        "kind": "host",
        "label": "web-02",
        "state": "observed"
      }
    ]
  },
  "events": [
    {
      "event_id": "evt_e1e578c0b70774b4",
      "timestamp": "2026-12-06T14:00:00Z",
      "event_type": "authentication_failure",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "failure",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 2,
      "raw_text": "2026-12-06T14:00:00Z,authentication_failure,e2e_mxbqkpm7,198.51.100.201,web-02,/login,failure",
      "raw_hash": "b0458fcc8c318d1720ba348765dce8f2ee608a95d3a66d4ab9807bd1beb861b5"
    },
    {
      "event_id": "evt_46fec5b19337aaef",
      "timestamp": "2026-12-06T14:01:00Z",
      "event_type": "authentication_failure",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "failure",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 3,
      "raw_text": "2026-12-06T14:01:00Z,authentication_failure,e2e_mxbqkpm7,198.51.100.201,web-02,/login,failure",
      "raw_hash": "df6b7ad60b755447528e59579241db0379fc05a1f7a37baae91d812dae46dad0"
    },
    {
      "event_id": "evt_021f51c047a0ff95",
      "timestamp": "2026-12-06T14:02:00Z",
      "event_type": "authentication_failure",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "failure",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 4,
      "raw_text": "2026-12-06T14:02:00Z,authentication_failure,e2e_mxbqkpm7,198.51.100.201,web-02,/login,failure",
      "raw_hash": "ef9a7892fb1b47a9f81ba26119903d35703e426a3a2a6b7f0049229b3fcfa5b0"
    },
    {
      "event_id": "evt_d2ecd1dd3e591aa0",
      "timestamp": "2026-12-06T14:03:00Z",
      "event_type": "authentication_failure",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "failure",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 5,
      "raw_text": "2026-12-06T14:03:00Z,authentication_failure,e2e_mxbqkpm7,198.51.100.201,web-02,/login,failure",
      "raw_hash": "c7369c5a94f459c42f6e74e1943839e02bc4efdbc168a17484bf831a80c1fe12"
    },
    {
      "event_id": "evt_ae230f924a2fe860",
      "timestamp": "2026-12-06T14:04:00Z",
      "event_type": "authentication_failure",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "failure",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 6,
      "raw_text": "2026-12-06T14:04:00Z,authentication_failure,e2e_mxbqkpm7,198.51.100.201,web-02,/login,failure",
      "raw_hash": "268a6d4170bf5ea8007f4d6445db3fbc2f802ec190e55fe3a41f0482e1bfc255"
    },
    {
      "event_id": "evt_bf499310946f3135",
      "timestamp": "2026-12-06T14:05:00Z",
      "event_type": "authentication_failure",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "failure",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 7,
      "raw_text": "2026-12-06T14:05:00Z,authentication_failure,e2e_mxbqkpm7,198.51.100.201,web-02,/login,failure",
      "raw_hash": "75e5ce05f3cfbfa21d09231a7e5f4621564edb5958802f95b0c28f07121a93c7"
    },
    {
      "event_id": "evt_7d608e1c4e53e1ec",
      "timestamp": "2026-12-06T14:06:00Z",
      "event_type": "authentication_success",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/login",
      "outcome": "success",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 8,
      "raw_text": "2026-12-06T14:06:00Z,authentication_success,e2e_mxbqkpm7,198.51.100.201,web-02,/login,success",
      "raw_hash": "6381b1db47ee8771f8e9a76b4484a285a20eabfa28eb15785d3ce05850a55943"
    },
    {
      "event_id": "evt_11036ab8480ee512",
      "timestamp": "2026-12-06T16:00:00Z",
      "event_type": "web_access",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/admin/export",
      "outcome": "success",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 9,
      "raw_text": "2026-12-06T16:00:00Z,web_access,e2e_mxbqkpm7,198.51.100.201,web-02,/admin/export,success",
      "raw_hash": "74767a0c5cc8ef87f10a32531c467af9322db24faf2d0fc94cc8b122dae23301"
    },
    {
      "event_id": "evt_55a125908183036b",
      "timestamp": "2026-12-06T16:05:00Z",
      "event_type": "web_access",
      "username": "e2e_mxbqkpm7",
      "source_ip": "198.51.100.201",
      "host": "web-02",
      "resource": "/admin/users",
      "outcome": "success",
      "source_file": "zz_e2e_mxbqkpm7.csv",
      "line_number": 10,
      "raw_text": "2026-12-06T16:05:00Z,web_access,e2e_mxbqkpm7,198.51.100.201,web-02,/admin/users,success",
      "raw_hash": "0a1ea8cd1cee421e253f8da3d8e69c80d1b678674ad8f2671f81723f329a4725"
    }
  ],
  "timeline": [
    {
      "event_id": "evt_e1e578c0b70774b4",
      "timestamp": "2026-12-06T14:00:00Z",
      "label": "authentication_failure"
    },
    {
      "event_id": "evt_46fec5b19337aaef",
      "timestamp": "2026-12-06T14:01:00Z",
      "label": "authentication_failure"
    },
    {
      "event_id": "evt_021f51c047a0ff95",
      "timestamp": "2026-12-06T14:02:00Z",
      "label": "authentication_failure"
    },
    {
      "event_id": "evt_d2ecd1dd3e591aa0",
      "timestamp": "2026-12-06T14:03:00Z",
      "label": "authentication_failure"
    },
    {
      "event_id": "evt_ae230f924a2fe860",
      "timestamp": "2026-12-06T14:04:00Z",
      "label": "authentication_failure"
    },
    {
      "event_id": "evt_bf499310946f3135",
      "timestamp": "2026-12-06T14:05:00Z",
      "label": "authentication_failure"
    },
    {
      "event_id": "evt_7d608e1c4e53e1ec",
      "timestamp": "2026-12-06T14:06:00Z",
      "label": "authentication_success"
    },
    {
      "event_id": "evt_11036ab8480ee512",
      "timestamp": "2026-12-06T16:00:00Z",
      "label": "web_access"
    },
    {
      "event_id": "evt_55a125908183036b",
      "timestamp": "2026-12-06T16:05:00Z",
      "label": "web_access"
    }
  ],
  "planner": {
    "budget_total": 3,
    "budget_remaining": 0,
    "candidates": [
      {
        "tool": "get_related_auth_events",
        "params": {
          "username": "e2e_mxbqkpm7"
        },
        "relevance": 1.0,
        "expected_uncertainty_reduction": 0.0,
        "retrieval_cost": 1,
        "recommended": false,
        "reason": "Already run for this case.",
        "used": true
      },
      {
        "tool": "get_post_login_activity",
        "params": {
          "username": "e2e_mxbqkpm7",
          "after": "2026-12-06T14:06:00Z"
        },
        "relevance": 1.0,
        "expected_uncertainty_reduction": 0.0,
        "retrieval_cost": 1,
        "recommended": false,
        "reason": "Already run for this case.",
        "used": true
      },
      {
        "tool": "get_ip_context",
        "params": {
          "source_ip": "198.51.100.201"
        },
        "relevance": 1.0,
        "expected_uncertainty_reduction": 0.0,
        "retrieval_cost": 1,
        "recommended": false,
        "reason": "Already run for this case.",
        "used": true
      }
    ]
  },
  "containment": {
    "action": "Block source IP 198.51.100.201 at the perimeter and force a password reset and revoke active sessions for e2e_mxbqkpm7",
    "target": "e2e_mxbqkpm7 / 198.51.100.201",
    "rationale": "Verdict is likely_malicious (high risk band with at least medium confidence). Rule-based recommendation; dry run only, nothing is executed.",
    "dry_run": true
  },
  "decisions": [
    {
      "decision_id": "dec_e16167da577e",
      "case_id": "case_375d4e8971fd196c",
      "decision": "approve",
      "analyst_id": "e2e-analyst",
      "note": "E2E decision test",
      "decided_at": "2026-12-06T11:13:36.598087Z",
      "dry_run": true
    }
  ]
}] as const;

export const realReport = [200, {
  "schema_version": "1.0",
  "request_id": "req_fcc11a46f5e1",
  "case_id": "case_375d4e8971fd196c",
  "generated_by": "template_fallback",
  "summary": "Analysis identified 2 alert(s) across 1 case(s). The highest case risk score was 100/100, classified as critical. The investigation used 9 normalized events.",
  "verdict_rationale": "Derived from the backend risk band 'high' (score 100/100) and the lowest alert confidence 'high'. This is a rule-based mapping; no analyst or language-model judgment was applied.",
  "claims": [
    {
      "claim_id": "claim_1",
      "text": "Successful Login After Repeated Failures: A successful login for e2e_mxbqkpm7 from 198.51.100.201 followed at least 3 failed login attempts within 15 minutes.",
      "citations": [
        "evt_7d608e1c4e53e1ec",
        "evt_ae230f924a2fe860",
        "evt_bf499310946f3135",
        "evt_d2ecd1dd3e591aa0"
      ],
      "verified": true,
      "verification_note": "All cited event IDs resolve to events in this case."
    },
    {
      "claim_id": "claim_2",
      "text": "Possible Brute-Force Attack: 5 failed login attempts were detected from 198.51.100.201 against user e2e_mxbqkpm7 within 10 minutes.",
      "citations": [
        "evt_021f51c047a0ff95",
        "evt_46fec5b19337aaef",
        "evt_ae230f924a2fe860",
        "evt_d2ecd1dd3e591aa0",
        "evt_e1e578c0b70774b4"
      ],
      "verified": true,
      "verification_note": "All cited event IDs resolve to events in this case."
    },
    {
      "claim_id": "claim_3",
      "text": "Case contains 2 alert(s), with a heuristic risk score of 100/100 and severity critical.",
      "citations": [
        "evt_e1e578c0b70774b4",
        "evt_46fec5b19337aaef",
        "evt_021f51c047a0ff95",
        "evt_d2ecd1dd3e591aa0",
        "evt_ae230f924a2fe860",
        "evt_bf499310946f3135",
        "evt_7d608e1c4e53e1ec",
        "evt_11036ab8480ee512",
        "evt_55a125908183036b"
      ],
      "verified": true,
      "verification_note": "All cited event IDs resolve to events in this case."
    }
  ],
  "missing_information": [],
  "citation_check": {
    "total": 3,
    "verified": 3,
    "rejected": 0
  }
}] as const;

export const realCounterfactual = [200, {
  "schema_version": "1.0",
  "request_id": "req_213398475d1d",
  "case_id": "case_375d4e8971fd196c",
  "original": {
    "verdict": "likely_malicious",
    "risk_score": {
      "value": 100,
      "band": "high",
      "reasoning": [
        "Highest contributing alert severity: critical.",
        "2 distinct detection rule(s) contributed.",
        "7 distinct event(s) support the case.",
        "Risk score: 80 base + 8 rule bonus + 12 evidence bonus."
      ]
    },
    "confidence": {
      "level": "high",
      "rationale": "All cited event IDs resolve to available normalized events. 4 supporting events meet the minimum requirement of 4. Required rule evidence is present and supporting event types are consistent with the detection. Confidence reflects evidence completeness and consistency; it is not a probability that an attack occurred. 5 supporting events meet the minimum requirement of 5."
    },
    "findings": [
      {
        "finding_id": "alert_6f46e5d5d87282c9",
        "rule_id": "DET-002",
        "title": "Successful Login After Repeated Failures",
        "description": "A successful login for e2e_mxbqkpm7 from 198.51.100.201 followed at least 3 failed login attempts within 15 minutes.",
        "severity": "critical",
        "stance": "supporting",
        "weight": 40.0,
        "event_ids": [
          "evt_7d608e1c4e53e1ec",
          "evt_ae230f924a2fe860",
          "evt_bf499310946f3135",
          "evt_d2ecd1dd3e591aa0"
        ]
      },
      {
        "finding_id": "alert_f770dbefeb987722",
        "rule_id": "DET-001",
        "title": "Possible Brute-Force Attack",
        "description": "5 failed login attempts were detected from 198.51.100.201 against user e2e_mxbqkpm7 within 10 minutes.",
        "severity": "high",
        "stance": "supporting",
        "weight": 30.0,
        "event_ids": [
          "evt_021f51c047a0ff95",
          "evt_46fec5b19337aaef",
          "evt_ae230f924a2fe860",
          "evt_d2ecd1dd3e591aa0",
          "evt_e1e578c0b70774b4"
        ]
      }
    ],
    "graph": {
      "edges": [
        {
          "id": "edge_1",
          "state": "observed",
          "source": "ip:198.51.100.201",
          "target": "user:e2e_mxbqkpm7",
          "relation": "authentication_failure",
          "event_ids": [
            "evt_021f51c047a0ff95",
            "evt_46fec5b19337aaef",
            "evt_ae230f924a2fe860",
            "evt_bf499310946f3135",
            "evt_d2ecd1dd3e591aa0",
            "evt_e1e578c0b70774b4"
          ]
        },
        {
          "id": "edge_2",
          "state": "observed",
          "source": "user:e2e_mxbqkpm7",
          "target": "host:web-02",
          "relation": "activity_on",
          "event_ids": [
            "evt_021f51c047a0ff95",
            "evt_11036ab8480ee512",
            "evt_46fec5b19337aaef",
            "evt_55a125908183036b",
            "evt_7d608e1c4e53e1ec",
            "evt_ae230f924a2fe860",
            "evt_bf499310946f3135",
            "evt_d2ecd1dd3e591aa0",
            "evt_e1e578c0b70774b4"
          ]
        },
        {
          "id": "edge_3",
          "state": "observed",
          "source": "ip:198.51.100.201",
          "target": "user:e2e_mxbqkpm7",
          "relation": "web_access",
          "event_ids": [
            "evt_11036ab8480ee512",
            "evt_55a125908183036b"
          ]
        },
        {
          "id": "edge_4",
          "state": "observed",
          "source": "ip:198.51.100.201",
          "target": "user:e2e_mxbqkpm7",
          "relation": "authentication_success",
          "event_ids": [
            "evt_7d608e1c4e53e1ec"
          ]
        }
      ],
      "nodes": [
        {
          "id": "ip:198.51.100.201",
          "kind": "ip",
          "label": "198.51.100.201",
          "state": "observed"
        },
        {
          "id": "user:e2e_mxbqkpm7",
          "kind": "user",
          "label": "e2e_mxbqkpm7",
          "state": "observed"
        },
        {
          "id": "host:web-02",
          "kind": "host",
          "label": "web-02",
          "state": "observed"
        }
      ]
    }
  },
  "recomputed": {
    "verdict": "likely_malicious",
    "risk_score": {
      "value": 70,
      "band": "high",
      "reasoning": [
        "Highest contributing alert severity: high.",
        "1 distinct detection rule(s) contributed.",
        "5 distinct event(s) support the case.",
        "Risk score: 60 base + 0 rule bonus + 10 evidence bonus."
      ]
    },
    "confidence": {
      "level": "high",
      "rationale": "All cited event IDs resolve to available normalized events. 5 supporting events meet the minimum requirement of 5. Required rule evidence is present and supporting event types are consistent with the detection. Confidence reflects evidence completeness and consistency; it is not a probability that an attack occurred."
    },
    "findings": [
      {
        "finding_id": "alert_f770dbefeb987722",
        "rule_id": "DET-001",
        "title": "Possible Brute-Force Attack",
        "description": "5 failed login attempts were detected from 198.51.100.201 against user e2e_mxbqkpm7 within 10 minutes.",
        "severity": "high",
        "stance": "supporting",
        "weight": 30,
        "event_ids": [
          "evt_021f51c047a0ff95",
          "evt_46fec5b19337aaef",
          "evt_ae230f924a2fe860",
          "evt_d2ecd1dd3e591aa0",
          "evt_e1e578c0b70774b4"
        ]
      }
    ],
    "graph": {
      "nodes": [
        {
          "id": "ip:198.51.100.201",
          "kind": "ip",
          "label": "198.51.100.201",
          "state": "observed"
        },
        {
          "id": "user:e2e_mxbqkpm7",
          "kind": "user",
          "label": "e2e_mxbqkpm7",
          "state": "observed"
        },
        {
          "id": "host:web-02",
          "kind": "host",
          "label": "web-02",
          "state": "observed"
        }
      ],
      "edges": [
        {
          "id": "edge_1",
          "source": "ip:198.51.100.201",
          "target": "user:e2e_mxbqkpm7",
          "relation": "authentication_failure",
          "state": "observed",
          "event_ids": [
            "evt_021f51c047a0ff95",
            "evt_46fec5b19337aaef",
            "evt_ae230f924a2fe860",
            "evt_bf499310946f3135",
            "evt_d2ecd1dd3e591aa0",
            "evt_e1e578c0b70774b4"
          ]
        },
        {
          "id": "edge_2",
          "source": "user:e2e_mxbqkpm7",
          "target": "host:web-02",
          "relation": "activity_on",
          "state": "observed",
          "event_ids": [
            "evt_021f51c047a0ff95",
            "evt_11036ab8480ee512",
            "evt_46fec5b19337aaef",
            "evt_55a125908183036b",
            "evt_ae230f924a2fe860",
            "evt_bf499310946f3135",
            "evt_d2ecd1dd3e591aa0",
            "evt_e1e578c0b70774b4"
          ]
        },
        {
          "id": "edge_3",
          "source": "ip:198.51.100.201",
          "target": "user:e2e_mxbqkpm7",
          "relation": "web_access",
          "state": "observed",
          "event_ids": [
            "evt_11036ab8480ee512",
            "evt_55a125908183036b"
          ]
        }
      ]
    }
  },
  "score_delta": -30,
  "added": [],
  "removed": [
    {
      "finding": {
        "finding_id": "alert_6f46e5d5d87282c9",
        "rule_id": "DET-002",
        "title": "Successful Login After Repeated Failures",
        "description": "A successful login for e2e_mxbqkpm7 from 198.51.100.201 followed at least 3 failed login attempts within 15 minutes.",
        "severity": "critical",
        "stance": "supporting",
        "weight": 40.0,
        "event_ids": [
          "evt_7d608e1c4e53e1ec",
          "evt_ae230f924a2fe860",
          "evt_bf499310946f3135",
          "evt_d2ecd1dd3e591aa0"
        ]
      },
      "reason": "No longer triggered once evt_7d608e1c4e53e1ec is excluded."
    }
  ],
  "changed": [],
  "explanation": "Excluded 1 event(s) (Owner confirmed this login (recorded sample)). Detection, correlation and scoring were re-run on the stored dataset without them. Verdict likely_malicious -> likely_malicious; risk 100 -> 70 (-30). 1 finding(s) removed, 0 changed, 0 added. The stored case was not modified."
}] as const;

export const realBudgetExhausted = [409, {
  "schema_version": "1.0",
  "request_id": "req_44ac99bc8b6b",
  "error": {
    "code": "INVESTIGATION_BUDGET_EXHAUSTED",
    "message": "The investigation budget for this case is used up."
  }
}] as const;

export const realCaseNotFound = [404, {
  "schema_version": "1.0",
  "request_id": "req_6cb29fa97ec7",
  "error": {
    "code": "CASE_NOT_FOUND",
    "message": "No case case_doesnotexist."
  }
}] as const;

export const realUnsupportedOverride = [400, {
  "schema_version": "1.0",
  "request_id": "req_6d0d06c9303f",
  "error": {
    "code": "UNSUPPORTED_OVERRIDE",
    "message": "Only overrides of type 'exclude_event' are supported."
  }
}] as const;

