import logging
import os
import uuid

from dotenv import load_dotenv

# Load .env before importing app modules: some read settings (e.g. GROQ_MODEL) at import time.
load_dotenv()

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402

from app.api.routes import router  # noqa: E402
from app.api.cases import router as cases_router, SCHEMA_VERSION  # noqa: E402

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
