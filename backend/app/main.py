from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app import models  # noqa: F401  (registers SQLAlchemy models on Base.metadata)
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.database.base import Base
from app.database.connection import engine

logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Local development convenience: create the tables if they do not exist yet.
    try:
        Base.metadata.create_all(bind=engine)
    except OperationalError as exc:
        if "127.0.0.1" in settings.database_url or "localhost" in settings.database_url:
            logger.error(
                "Cannot reach the database at the default local address. "
                "Set the DATABASE_URL environment variable to your PostgreSQL "
                "(e.g. Neon) connection string and restart the service."
            )
        else:
            logger.error("Cannot connect to the database configured in DATABASE_URL: %s", exc)
        raise
    yield


app = FastAPI(
    title=settings.app_name,
    description="SmartEye — AI-powered eye screening API (authentication service).",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.api_v1_prefix)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    """Return the same structured {code, message} error shape as the rest of the API.

    This turns FastAPI's raw 422 validation list into a friendly message the UI
    can show directly (e.g. for an email domain the validator rejects).
    """
    for error in exc.errors():
        location = error.get("loc", ())
        field = location[-1] if location else None

        if field == "email":
            return JSONResponse(
                status_code=422,
                content={
                    "detail": {
                        "code": "INVALID_EMAIL",
                        "message": "Please enter a valid email address.",
                    }
                },
            )
        if field == "password":
            return JSONResponse(
                status_code=422,
                content={
                    "detail": {
                        "code": "INVALID_PASSWORD",
                        "message": "Please enter your password.",
                    }
                },
            )
        if field == "full_name":
            return JSONResponse(
                status_code=422,
                content={
                    "detail": {
                        "code": "INVALID_FULL_NAME",
                        "message": "Full name must be 120 characters or fewer.",
                    }
                },
            )
        if field == "refresh_token":
            return JSONResponse(
                status_code=422,
                content={
                    "detail": {
                        "code": "INVALID_TOKEN",
                        "message": "Your session has expired. Please sign in again.",
                    }
                },
            )

    return JSONResponse(
        status_code=422,
        content={
            "detail": {
                "code": "VALIDATION_ERROR",
                "message": "Please check the information you entered.",
            }
        },
    )


@app.get("/health", tags=["Health"], summary="Service health check")
def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.app_name}
