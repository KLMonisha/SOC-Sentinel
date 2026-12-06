import logging
import os
import uuid

from dotenv import load_dotenv

# Load .env before importing app modules: some read settings (e.g. GROQ_MODEL) at import time.
load_dotenv()

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

from app.api.routes import router  # noqa: E402
from app.api.cases import router as cases_router, SCHEMA_VERSION  # noqa: E402
from app.api.case_actions import router as case_actions_router  # noqa: E402
from app.api.adversarial import router as adversarial_router  # noqa: E402

log = logging.getLogger("soc_sentinel")

app = FastAPI(
    title="SOC Sentinel",
    description="Security Alert Triage and Investigation System",
    version="1.0.0"
)

# Only needed when the frontend is served from a different origin (no Vite proxy).
# Example: CORS_ORIGINS=http://localhost:5173,https://soc.example.com
_cors = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
if _cors:
    app.add_middleware(CORSMiddleware, allow_origins=_cors, allow_methods=["*"], allow_headers=["*"])

app.include_router(router)
app.include_router(cases_router)
app.include_router(case_actions_router)
app.include_router(adversarial_router)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    """Wrap FastAPI's 422 in the contract envelope (legacy /api/analyze and /api/counterfactual included)."""
    rid = f"req_{uuid.uuid4().hex[:12]}"
    msg = "; ".join(f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors())[:500]
    return JSONResponse(status_code=422, content={"schema_version": SCHEMA_VERSION, "request_id": rid,
                                                  "error": {"code": "VALIDATION_ERROR", "message": msg}})


@app.exception_handler(Exception)
async def unhandled_error(request: Request, exc: Exception):
    """Last resort: return the contract error envelope instead of a plain-text 500."""
    rid = f"req_{uuid.uuid4().hex[:12]}"
    log.exception("Unhandled error on %s %s (request_id=%s)", request.method, request.url.path, rid)
    return JSONResponse(status_code=500, content={
        "schema_version": SCHEMA_VERSION, "request_id": rid,
        "error": {"code": "INTERNAL_ERROR", "message": "Unexpected server error. See server logs for request_id."}})


@app.get("/")
def root():
    return {"message": "SOC Sentinel API is running"}


@app.get("/health")
def health():
    return {"status": "healthy"}
