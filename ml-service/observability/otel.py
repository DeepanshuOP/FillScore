"""OpenTelemetry tracing for the ml-service (order of 2026-12-05, phase B).

OFF unless an OTLP endpoint is configured (`OTEL_EXPORTER_OTLP_ENDPOINT` or `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, non-empty) and the test
kill switch `FILLSCORE_TRACING=0` is not set. With neither endpoint, `init_otel` does nothing: no provider, no instrumentation.

With one: FastAPI (inbound requests; continues the caller's W3C `traceparent`), httpx (every outbound call: the Groq, OpenAI and Anthropic
SDKs use httpx, so a Council LLM call carries `traceparent` too) and pymongo (statements are NOT recorded) are instrumented against ONE
tracer provider of our own, and spans leave through `RedactingExporter`: no header attribute, query string, credential or database
statement is exported, and every string goes through the Sentry scrubber (`observability/scrub.py`).

This provider is separate from the Langfuse one in `tracing.py` (which receives LLM spans only, as before): turning on OTLP tracing does not
send HTTP or database spans to Langfuse. Each Council LLM attempt is ALSO written here as a child of the active request span
(`emit_llm_attempt`), with metadata only (never the prompt or the response), so one trace shows request -> Council -> model calls.
"""
from __future__ import annotations

import os
import re
import time

from observability.scrub import SENSITIVE_KEY, scrub_value

_HEADER_KEY = re.compile(r"(^|\.)(request|response)\.headers?(\.|$)|^http\.(request|response)\.header\.", re.I)
_DROPPED_KEYS = {"url.query", "http.query", "db.query.text", "db.statement", "exception.message", "exception.stacktrace"}
# db.query.parameter.<key> and db.operation.parameter.<key>: the convention names each parameter, and its value is data
_DROPPED_PREFIX = re.compile(r"^db\.(query|operation)\.parameter")
_URL_KEYS = {"url.full", "url.original", "http.url", "http.target", "http.request.target"}
_CREDS = re.compile(r"^([a-z][a-z0-9+.-]*://)[^/@\s]*@", re.I)

_provider = None
_tracer = None
_app = None
_instrumentors: list = []


def otlp_endpoint(env=None) -> str | None:
    env = os.environ if env is None else env
    v = (env.get("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT") or env.get("OTEL_EXPORTER_OTLP_ENDPOINT") or "").strip()
    return v or None


def is_on() -> bool:
    return _provider is not None


def redact_url(value: str) -> str:
    """A URL without its query string, fragment and user:password part; a path or template loses only `?...` and `#...`."""
    cut = re.search(r"[?#]", value)
    base = value[:cut.start()] if cut else value
    return _CREDS.sub(r"\1", base)


def redact_attributes(attrs) -> dict:
    out: dict = {}
    for k, v in (attrs or {}).items():
        if _HEADER_KEY.search(k) or k in _DROPPED_KEYS or _DROPPED_PREFIX.search(k):
            continue
        if k in _URL_KEYS and isinstance(v, str):
            out[k] = redact_url(v)
        elif SENSITIVE_KEY.search(k) and not isinstance(v, (bool, int, float)):
            out[k] = "[Filtered]"      # by name; a number is kept (a token COUNT, `gen_ai.usage.input_tokens`, is not a credential)
        elif isinstance(v, (list, tuple)):
            out[k] = tuple(scrub_value(x) for x in v)
        else:
            out[k] = scrub_value(v)
    return out


def _redact_span(span):
    """A redacted copy: name, attributes, event attributes, link attributes and status. Error text is never exported (exception.message,
    exception.stacktrace, the status description): it can hold any value and the scrubber only knows secret shapes. exception.type stays."""
    from opentelemetry.trace import Link, Status
    from opentelemetry.sdk.trace import Event, ReadableSpan
    status = Status(span.status.status_code) if span.status is not None else None
    return ReadableSpan(
        name=str(scrub_value(redact_url(span.name))), context=span.context, parent=span.parent, resource=span.resource,
        attributes=redact_attributes(span.attributes), events=[Event(e.name, redact_attributes(e.attributes), e.timestamp) for e in span.events],
        links=[Link(l.context, redact_attributes(l.attributes)) for l in (span.links or ())], kind=span.kind, status=status,
        start_time=span.start_time, end_time=span.end_time, instrumentation_scope=span.instrumentation_scope)


class RedactingExporter:
    """Wraps a SpanExporter: every span is redacted before the inner exporter sees it."""

    def __init__(self, inner):
        self._inner = inner

    def export(self, spans):
        return self._inner.export([_redact_span(s) for s in spans])

    def shutdown(self):
        return self._inner.shutdown()

    def force_flush(self, timeout_millis: int = 30000):
        flush = getattr(self._inner, "force_flush", None)
        return flush(timeout_millis) if flush else True


def init_otel(app=None, env=None, exporter=None) -> bool:
    """Start tracing when configured; True when spans will be exported. `exporter` is for tests (it replaces the OTLP one, and is still
    wrapped by the redaction). Idempotent."""
    global _provider, _tracer, _app
    if _provider is not None:
        return True
    env = os.environ if env is None else env
    if (env.get("FILLSCORE_TRACING") or "").strip() == "0":
        return False
    if exporter is None and not otlp_endpoint(env):
        return False
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor
    if exporter is None:
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        exporter = OTLPSpanExporter()          # reads OTEL_EXPORTER_OTLP_ENDPOINT / _HEADERS itself and appends /v1/traces
    _provider = TracerProvider(resource=Resource.create({"service.name": (env.get("OTEL_SERVICE_NAME") or "fillscore-ml").strip()}),
                               shutdown_on_exit=False)
    _provider.add_span_processor(BatchSpanProcessor(RedactingExporter(exporter)))
    _tracer = _provider.get_tracer("fillscore.ml")
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
    from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
    from opentelemetry.instrumentation.pymongo import PymongoInstrumentor
    if app is not None:
        FastAPIInstrumentor.instrument_app(app, tracer_provider=_provider, excluded_urls="/health,/ready")
        _app = app
    httpx_i, mongo_i = HTTPXClientInstrumentor(), PymongoInstrumentor()
    httpx_i.instrument(tracer_provider=_provider)
    mongo_i.instrument(tracer_provider=_provider, capture_statement=False)     # never a statement: it can hold values
    _instrumentors[:] = [httpx_i, mongo_i]
    import atexit
    atexit.register(shutdown_otel)
    return True


def force_flush(timeout_ms: int = 10000) -> bool:
    return bool(_provider.force_flush(timeout_ms)) if _provider is not None else True


def shutdown_otel() -> None:
    """Flush, undo the instrumentation, and drop the provider. Safe to call when off."""
    global _provider, _tracer, _app
    prov = _provider
    if prov is None:
        return
    try:
        prov.force_flush(5000)
        for i in _instrumentors:
            try:
                i.uninstrument()
            except Exception:
                pass
        if _app is not None:
            try:
                from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
                FastAPIInstrumentor.uninstrument_app(_app)
            except Exception:
                pass
        prov.shutdown()
    except Exception as exc:
        print(f"[otel] shutdown failed: {type(exc).__name__}")
    finally:
        _instrumentors.clear()
        _provider = _tracer = _app = None


def emit_llm_attempt(*, role: str, provider: str, model: str, attempt: int, latency_ms: float, prompt_tokens: int,
                     completion_tokens: int, outcome: str, paced_wait_s: float = 0.0) -> None:
    """One Council LLM attempt as a child of the active span (the request), back-dated by its latency. Metadata only. Never raises."""
    if _tracer is None:
        return
    try:
        from opentelemetry import context as otel_context
        from opentelemetry.trace import Status, StatusCode
        end = time.time_ns()
        span = _tracer.start_span(f"llm.{role}", context=otel_context.get_current(), start_time=end - int(latency_ms * 1e6))
        span.set_attributes({
            "gen_ai.system": provider, "gen_ai.request.model": model,
            "gen_ai.usage.input_tokens": int(prompt_tokens), "gen_ai.usage.output_tokens": int(completion_tokens),
            "fillscore.role": role, "fillscore.attempt": int(attempt), "fillscore.latency_ms": float(latency_ms),
            "fillscore.paced_wait_s": float(paced_wait_s), "fillscore.outcome": outcome,
        })
        if outcome != "ok":
            span.set_status(Status(StatusCode.ERROR, outcome))
        span.end(end_time=end)
    except Exception as exc:   # tracing must never break a Council run
        print(f"[otel] llm span failed: {type(exc).__name__}")
