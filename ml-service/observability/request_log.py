"""B3: request id + hashed account id on one JSON log line per request, and as Sentry tags, so a Sentry
error links to its log line. Never logs an email or the raw account id.

Order of 2026-12-05, phase B: the id is also (a) kept in a ContextVar so every line a handler prints or logs carries it (`print` is wrapped
once; `logging` records get `request_id`), and (b) put in every error body (`install_error_handlers`). The id is the caller's x-request-id
(the backend forwards its own) or a fresh uuid."""
from __future__ import annotations

import builtins
import contextvars
import hashlib
import json
import logging
import re
import time
import uuid

_SAFE_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

request_id_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("fillscore_request_id", default=None)


def current_request_id() -> str | None:
    return request_id_var.get()


def hash_account_id(account_id: str | None) -> str | None:
    if not account_id:
        return None
    return hashlib.sha256(str(account_id).encode()).hexdigest()[:12]


def _trace_id() -> str | None:
    """The active OpenTelemetry trace id, when tracing is on and a span is active."""
    try:
        from opentelemetry import trace
        ctx = trace.get_current_span().get_span_context()
        return format(ctx.trace_id, "032x") if ctx.is_valid else None
    except Exception:
        return None


def tag_line(line: str, request_id: str, trace_id: str | None = None) -> str:
    """Add the request id to one log line: a JSON object line gets a `requestId` key, any other line a `[requestId=...]` prefix.
    A line that already holds the id is left alone."""
    if request_id in line:
        return line
    if line.startswith("{"):
        try:
            obj = json.loads(line)
            if isinstance(obj, dict):
                obj["requestId"] = request_id
                if trace_id and "traceId" not in obj:
                    obj["traceId"] = trace_id
                return json.dumps(obj)
        except ValueError:
            pass
    tag = f"requestId={request_id}" + (f" traceId={trace_id}" if trace_id else "")
    return f"[{tag}] {line}"


_installed = False
_orig_print = builtins.print


def _install_logging_once() -> None:
    """Wrap `print` (the service logs with it) and give every `logging` record a `request_id`. Idempotent."""
    global _installed
    if _installed:
        return
    _installed = True

    def tagged_print(*args, **kwargs):
        rid = request_id_var.get()
        if rid and args and isinstance(args[0], str):
            args = (tag_line(args[0], rid, _trace_id()),) + args[1:]
        return _orig_print(*args, **kwargs)

    builtins.print = tagged_print
    old_factory = logging.getLogRecordFactory()

    def factory(*a, **k):
        record = old_factory(*a, **k)
        record.request_id = request_id_var.get()
        return record

    logging.setLogRecordFactory(factory)


def _request_id_of(request) -> str:
    rid = getattr(request.state, "request_id", None) or request_id_var.get()
    return rid or str(uuid.uuid4())


def install_error_handlers(app) -> None:
    """Every error response carries `requestId` (the same id as the x-request-id header and the log line) and never the error text of an
    unhandled exception. `detail` keeps its old meaning. A 422 still names the field and the rule, never the value."""
    from fastapi.exceptions import RequestValidationError
    from fastapi.responses import JSONResponse
    from starlette.exceptions import HTTPException as StarletteHTTPException

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(request, exc):
        rid = _request_id_of(request)
        headers = dict(getattr(exc, "headers", None) or {})
        headers["x-request-id"] = rid
        if exc.status_code in (204, 304):                       # these statuses carry no body
            from fastapi.responses import Response
            return Response(status_code=exc.status_code, headers=headers)
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail, "requestId": rid}, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def _validation_error(request, exc):
        rid = _request_id_of(request)
        return JSONResponse(status_code=422, headers={"x-request-id": rid}, content={
            "detail": [{"loc": list(e.get("loc", ())), "msg": e.get("msg", ""), "type": e.get("type", "")} for e in exc.errors()],
            "requestId": rid})

    @app.exception_handler(Exception)
    async def _unhandled(request, exc):
        rid = _request_id_of(request)
        print(f"Unhandled Error: {type(exc).__name__}", flush=True)   # the name only: the message may carry request data
        try:
            import sentry_sdk
            sentry_sdk.set_tag("request_id", rid)
            sentry_sdk.capture_exception(exc)
        except Exception:
            pass
        return JSONResponse(status_code=500, headers={"x-request-id": rid}, content={"detail": "Internal server error", "requestId": rid})


def install_request_log(app) -> None:
    _install_logging_once()

    @app.middleware("http")
    async def _request_log(request, call_next):
        incoming = request.headers.get("x-request-id", "")
        request_id = incoming if _SAFE_ID.match(incoming) else str(uuid.uuid4())
        request.state.request_id = request_id
        token = request_id_var.set(request_id)
        start = time.perf_counter()
        status = 500
        try:
            response = await call_next(request)
            status = response.status_code
            response.headers["x-request-id"] = request_id
            return response
        finally:
            account = hash_account_id(getattr(request.state, "account_id", None))
            try:
                import sentry_sdk
                sentry_sdk.set_tag("request_id", request_id)
                if account:
                    sentry_sdk.set_tag("account_hash", account)
            except Exception:
                pass
            print(json.dumps({"msg": "request", "requestId": request_id, "method": request.method,
                              "path": request.url.path, "status": status,
                              "ms": round((time.perf_counter() - start) * 1000, 2), "account": account}),
                  flush=True)
            request_id_var.reset(token)
