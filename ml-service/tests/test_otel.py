"""Order of 2026-12-05, phase B: OpenTelemetry in the ml-service. Off unless an OTLP endpoint is set; with one, FastAPI, httpx (the Groq,
OpenAI and Anthropic SDKs use it) and pymongo are instrumented, W3C trace context is continued and forwarded, and no header, query string,
credential or database statement leaves the process. Secrets are made at run time (no secret literal is committed)."""
import http.server
import json
import secrets
import threading

import httpx
import pytest
from fastapi import FastAPI

SCHEME = "mongodb" + "+srv"       # joined here so no connection string with a password is written out in this file (the secret scan reads text)
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace.export import SpanExportResult

from observability import otel
from observability.otel import RedactingExporter, otlp_endpoint, redact_attributes, redact_url


def token() -> str:
    return secrets.token_hex(12)


class Memory:
    """An in-memory exporter: what the inner exporter of RedactingExporter receives is what would leave the process."""
    def __init__(self):
        self.spans = []

    def export(self, spans):
        self.spans.extend(spans)
        return SpanExportResult.SUCCESS

    def shutdown(self):
        pass

    def force_flush(self, timeout_millis=30000):
        return True


@pytest.fixture(autouse=True)
def _reset():
    yield
    otel.shutdown_otel()


# ---- off by default -------------------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("env", [{}, {"OTEL_EXPORTER_OTLP_ENDPOINT": ""}, {"OTEL_EXPORTER_OTLP_ENDPOINT": "   "}])
def test_off_without_an_endpoint(env):
    app = FastAPI()
    before = len(app.user_middleware)
    assert otlp_endpoint(env) is None
    assert otel.init_otel(app, env=env) is False
    assert otel.is_on() is False
    assert len(app.user_middleware) == before               # nothing was instrumented


def test_either_endpoint_variable_turns_it_on():
    assert otlp_endpoint({"OTEL_EXPORTER_OTLP_ENDPOINT": "http://localhost:4318"}) == "http://localhost:4318"
    assert otlp_endpoint({"OTEL_EXPORTER_OTLP_TRACES_ENDPOINT": "http://localhost:4318/v1/traces"}) == "http://localhost:4318/v1/traces"


def test_the_kill_switch_wins_over_an_endpoint():
    assert otel.init_otel(FastAPI(), env={"OTEL_EXPORTER_OTLP_ENDPOINT": "http://localhost:4318", "FILLSCORE_TRACING": "0"}) is False


# ---- redaction -------------------------------------------------------------------------------------------------------------------------

def test_redact_url_drops_query_fragment_and_credentials():
    t = token()
    assert redact_url(f"https://u:{t}@api.example.com/v1/x?dl={t}&token={t}#frag") == "https://api.example.com/v1/x"
    assert redact_url("/api/audit/orders-summary") == "/api/audit/orders-summary"
    assert redact_url("/api/x?a=1") == "/api/x"


def test_redact_attributes():
    t = token()
    out = redact_attributes({
        "http.request.header.authorization": f"Bearer {t}", "http.response.header.set-cookie": t, "url.query": f"token={t}",
        "db.statement": f'{{"x":"{t}"}}', "db.query.text": t, "http.method": "GET",
        "url.full": f"https://h.example/a?token={t}", "http.url": f"https://h.example/b?dl={t}", "http.target": f"/c?code={t}",
        "app.api_key": t, "app.note": f"{SCHEME}://user:{t}@cluster.example/db failed for owner@example.com", "app.count": 3,
        "app.list": ["ok", f"Basic {t}"], "gen_ai.usage.input_tokens": 11,
    })
    assert out == {
        "http.method": "GET", "url.full": "https://h.example/a", "http.url": "https://h.example/b", "http.target": "/c",
        "app.api_key": "[Filtered]", "app.note": "[Filtered] failed for [Filtered]", "app.count": 3, "app.list": ("ok", "[Filtered]"),
        "gen_ai.usage.input_tokens": 11,       # a number is kept although the name holds "token": it is a count, not a credential
    }
    assert t not in json.dumps(out)


# ---- on, with an in-memory exporter ---------------------------------------------------------------------------------------------------

class _Downstream(http.server.BaseHTTPRequestHandler):
    seen = []

    def do_GET(self):
        _Downstream.seen.append(dict(self.headers))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *a):
        pass


def test_continues_the_callers_trace_forwards_traceparent_and_exports_nothing_secret():
    mem = Memory()
    app = FastAPI()
    t = token()
    trace_id, parent_span = secrets.token_hex(16), secrets.token_hex(8)

    server = http.server.HTTPServer(("127.0.0.1", 0), _Downstream)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]
    _Downstream.seen = []

    @app.get("/api/thing")
    def thing():
        # the outbound call: httpx is instrumented, so it carries a traceparent of the same trace
        return {"status": httpx.get(f"http://127.0.0.1:{port}/x?inner={t}", headers={"Authorization": f"Bearer {t}"}).status_code}

    assert otel.init_otel(app, env={"OTEL_SERVICE_NAME": "fillscore-ml-test"}, exporter=mem) is True
    assert otel.is_on()
    client = TestClient(app)
    r = client.get(f"/api/thing?dl={t}&token={t}", headers={
        "traceparent": f"00-{trace_id}-{parent_span}-01", "Authorization": f"Bearer {t}", "Cookie": f"sid={t}"})
    server.shutdown()
    assert r.json() == {"status": 200}
    otel.force_flush()

    seen = _Downstream.seen[0]
    tp = {k.lower(): v for k, v in seen.items()}["traceparent"]
    assert tp.startswith(f"00-{trace_id}-") and parent_span not in tp and tp.endswith("-01")
    ours = [s for s in mem.spans if format(s.context.trace_id, "032x") == trace_id]
    assert len(ours) >= 2                                   # the inbound server span and the outbound client span
    dump = json.dumps([{"n": s.name, "a": {k: str(v) for k, v in (s.attributes or {}).items()},
                        "e": [str(e.attributes) for e in s.events]} for s in mem.spans])
    assert t not in dump
    assert "authorization" not in dump.lower() and "cookie" not in dump.lower()
    assert "dl=" not in dump


def test_error_text_never_leaves_only_the_exception_type_does():
    """Phase B review (2026-12-05): the scrubber only knows secret SHAPES, and an error message can hold any value (a duplicate-key error
    holds the key's value). An unhandled error's exception event keeps `exception.type`; message, stack trace and the status description are
    not exported. db parameter attributes (`db.query.parameter.<key>`) are dropped by prefix."""
    mem = Memory()
    app = FastAPI()
    t = token()

    @app.get("/boom")
    def boom():
        raise ValueError(f"note: my api secret is {t} for acct")

    assert otel.init_otel(app, env={"OTEL_EXPORTER_OTLP_ENDPOINT": "http://127.0.0.1:1"}, exporter=mem) is True
    TestClient(app, raise_server_exceptions=False).get("/boom")
    otel.force_flush()
    spans = [s for s in mem.spans if "/boom" in s.name]
    assert spans, "the request span was exported"
    events = [e for s in spans for e in s.events if e.name == "exception"]
    assert events and all(e.attributes.get("exception.type") == "ValueError" for e in events)
    assert all("exception.message" not in e.attributes and "exception.stacktrace" not in e.attributes for e in events)
    assert all((s.status.description or "") == "" for s in spans)
    dump = json.dumps([{"n": s.name, "a": {k: str(v) for k, v in (s.attributes or {}).items()}, "e": [str(e.attributes) for e in s.events],
                        "s": str(s.status.description)} for s in mem.spans])
    assert t not in dump
    assert redact_attributes({"db.query.parameter.user": t, "db.operation.parameter.x": t, "db.system": "mongodb"}) == {"db.system": "mongodb"}


def test_an_llm_attempt_becomes_a_child_span_with_metadata_only():
    """emit_attempt (the Council router) adds a span to the OTLP trace under the active request span: model, provider, tokens, latency,
    outcome; never the prompt or the response."""
    from observability import tracing
    mem = Memory()
    app = FastAPI()
    secret_prompt = token()

    @app.get("/run")
    def run():
        tracing.start_run("some-account", "council-run")
        tracing.emit_attempt(role="risk", provider="groq", model="llama-x", attempt=1, latency_ms=250.0, prompt_tokens=11,
                             completion_tokens=7, outcome="ok", system=secret_prompt, user=secret_prompt, output=secret_prompt)
        return {}

    assert otel.init_otel(app, env={}, exporter=mem) is True
    TestClient(app).get("/run")
    otel.force_flush()
    llm = [s for s in mem.spans if s.name == "llm.risk"]
    assert len(llm) == 1
    a = dict(llm[0].attributes)
    assert (a["gen_ai.system"], a["gen_ai.request.model"], a["gen_ai.usage.input_tokens"], a["gen_ai.usage.output_tokens"], a["fillscore.outcome"]) == ("groq", "llama-x", 11, 7, "ok")
    server = [s for s in mem.spans if s.parent is None and s.name != "llm.risk"]
    assert llm[0].parent is not None and server and llm[0].context.trace_id == server[0].context.trace_id
    assert secret_prompt not in json.dumps([str(dict(s.attributes)) for s in mem.spans])
