from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from . import account, admin, live, reports, sessions
from .core import db, env

app = FastAPI(title="AI Smart Interviewer")


def rate(ip):
    with db() as d:
        d.run("delete from rate_limits where until_at<now()")
        return d.val(
            "insert into rate_limits values(%s,1,now()+interval '1 minute') on conflict(bucket) do update set hits=rate_limits.hits+1 returning hits",
            ip,
        )


@app.middleware("http")
async def secure(request: Request, call_next):
    try:
        if int(request.headers.get("content-length", "0")) > 2200000:
            return JSONResponse({"detail": "Upload exceeds limit"}, 413)
        if (
            await run_in_threadpool(
                rate, request.client.host if request.client else "unknown"
            )
            > 240
        ):
            return JSONResponse({"detail": "Please slow down and try again."}, 429)
        response = await call_next(request)
        response.headers["Cache-Control"] = "private, no-store"
        return response
    except Exception:
        return JSONResponse(
            {"detail": "Service temporarily unavailable. Please try again."}, 503
        )


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": "Please check your form fields."}, 422)


app.add_middleware(
    CORSMiddleware,
    allow_origins=env(
        "ALLOWED_ORIGINS", env("FRONTEND_URL", "http://localhost:3000")
    ).split(","),
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition"],
)
for module in (account, sessions, reports, admin, live):
    app.include_router(module.router, prefix="/api")
