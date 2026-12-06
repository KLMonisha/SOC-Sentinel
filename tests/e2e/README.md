# Browser end-to-end checks

Playwright scripts that drive the production frontend against the **real** FastAPI + Supabase backend
(`VITE_USE_MOCKS` unset/false). They live here, not in `frontend/`, so the app gains no dependencies.

Every check looks at what the browser actually renders. A 200 from the API is never treated as a pass on its own.
State-changing checks re-read the API or the database afterwards.

## Setup

```sh
cd tests/e2e
npm install                      # playwright 1.56.1
npx playwright install chromium  # or set CHROME_PATH to an existing Chromium/Chrome executable
```

Start the backend on :8000 and the frontend production preview on :5173:

```sh
cd backend && python -m uvicorn main:app --port 8000
cd frontend && npx vite build && npx vite preview --port 5173
```

## Scripts

| Script | Changes state? | What it does |
|---|---|---|
| `node demo_ready.js` | No (GET only) | Loads every demo page, fails on error banners, mock labels, console errors or non-2xx API calls. Saves screenshots to `shots/demo/`. |
| `node e2e.js <sections>` | Yes (see below) | Full UI checks. Sections: `cc,ev,rep,inv,cf,rt,dec,gen`. Screenshots and results JSON go to `shots/e2e/`. |
| `python db_verify_run.py <request_id>` | No (SELECT only) | Run from `backend/`. Prints the stored red-team run (counts, output hashes, summary view) for one request ID. `e2e.js` calls it after each red-team run. |

### Side effects of `e2e.js`
- `cc` uploads a uniquely named synthetic CSV (`zz_e2e_<stamp>.csv`), which creates a new case. All later
  state-changing sections act only on that case (`CASE=<id>` to reuse one).
- `inv` spends that case's whole 3-query investigation budget. `dec` records an approve decision on it.
- `rt` runs **one paid red-team run**: `RT_TRIALS` trials (default 1), each making 2 Groq calls. Requires
  `LLM_REPORTS_ENABLED=true` on the backend.
- The database is append-only for the app role, so these records cannot be removed by the app.
- Existing demo cases are only read.

### Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `BASE_URL` | `http://localhost:5173` | Frontend under test |
| `CHROME_PATH` | Playwright's Chromium | Browser executable |
| `CASE` | from `cc` | Synthetic case for `inv`, `cf`, `dec` |
| `LLM_CASE`, `EXHAUSTED_CASE` | demo IDs | Read-only cases for the report and exhausted-budget checks |
| `RT_SCENARIO`, `RT_TRIALS` | `user_agent_injection`, `1` | Red-team run |
| `BACKEND_PY`, `BACKEND_DIR` | `python`, `../../backend` | Used to run `db_verify_run.py` |
| `MAIN_CASE`, `INVESTIGATION_CASE` | demo IDs | Pages loaded by `demo_ready.js` |

### Red Team checks (`rt`)
For every returned trial, in both pipelines, the harness opens it in the trial inspector and checks:
- the full output text equals the API response
- the verdict and pip match `injection_succeeded`

It also checks that missing trials are labelled and that the partial-results note appears exactly when trials are missing.

It then verifies persistence:
- exactly one `soc.adversarial_runs` row for the request ID
- per-pipeline counts match the response
- every stored trial's SHA-256 and verdict match the response
- `soc.adversarial_run_summary` reports no disagreement

Keep `RT_TRIALS` at 1–2: the backend runs trials in parallel, and 5 trials (10 requests at once) hit the Groq
rate limit in testing. See `docs/RED_TEAM_EVALUATION.md`.
