"""Order of 2026-12-05, phase B: one request id in every log line written while a request is handled, and in every error response.

The id is the one the caller sent in x-request-id (the backend forwards its own), or a fresh uuid."""
import json
import logging

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from observability.request_log import current_request_id, install_request_log, install_error_handlers, tag_line

ID = "req-12345678"


def make_app() -> FastAPI:
    app = FastAPI()
    install_error_handlers(app)
    install_request_log(app)

    @app.get("/ok")
    def ok():
        print("plain line from a handler")
        print(json.dumps({"msg": "structured"}))
        logging.getLogger("fillscore.test").warning("from the logging module")
        return {"id": current_request_id()}

    @app.get("/http-error")
    def http_error():
        raise HTTPException(status_code=403, detail="nope")

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret-ish detail that must not reach the client")

    @app.get("/needs-int/{n}")
    def needs_int(n: int):
        return {"n": n}

    return app


def test_tag_line_rules():
    assert tag_line("hello", ID) == f"[requestId={ID}] hello"
    assert json.loads(tag_line('{"a": 1}', ID)) == {"a": 1, "requestId": ID}
    assert tag_line(f"already {ID} here", ID) == f"already {ID} here"
    assert tag_line("{not json", ID) == f"[requestId={ID}] {{not json"
    assert tag_line("x", ID, "ab12") == f"[requestId={ID} traceId=ab12] x"


def test_handler_sees_the_incoming_id_and_the_response_echoes_it():
    client = TestClient(make_app())
    r = client.get("/ok", headers={"x-request-id": ID})
    assert r.json() == {"id": ID}
    assert r.headers["x-request-id"] == ID


def test_a_fresh_id_is_made_for_a_missing_or_unsafe_one():
    client = TestClient(make_app())
    for headers in ({}, {"x-request-id": "bad id with spaces"}):
        r = client.get("/ok", headers=headers)
        assert r.json()["id"] == r.headers["x-request-id"]
        assert len(r.headers["x-request-id"]) == 36


def test_print_and_logging_lines_inside_a_request_carry_the_id(capsys, caplog):
    client = TestClient(make_app())
    with caplog.at_level(logging.WARNING, logger="fillscore.test"):
        client.get("/ok", headers={"x-request-id": ID})
    out = capsys.readouterr().out.splitlines()
    assert f"[requestId={ID}] plain line from a handler" in out
    assert {"msg": "structured", "requestId": ID} in [json.loads(l) for l in out if l.startswith("{")]
    rec = [r for r in caplog.records if r.name == "fillscore.test"][0]
    assert rec.request_id == ID


def test_a_line_printed_outside_a_request_is_untouched(capsys):
    make_app()
    print("outside any request")
    assert capsys.readouterr().out == "outside any request\n"


def test_error_bodies_carry_the_request_id_and_no_error_text():
    client = TestClient(make_app(), raise_server_exceptions=False)
    h = {"x-request-id": ID}
    r = client.get("/http-error", headers=h)
    assert (r.status_code, r.json()) == (403, {"detail": "nope", "requestId": ID})
    r = client.get("/missing", headers=h)
    assert r.status_code == 404 and r.json()["requestId"] == ID
    r = client.get("/needs-int/abc", headers=h)
    assert r.status_code == 422 and r.json()["requestId"] == ID
    assert "abc" not in json.dumps(r.json())               # the rule of the existing handler: the field and the rule, never the value
    r = client.get("/boom", headers=h)
    assert r.status_code == 500
    assert r.json() == {"detail": "Internal server error", "requestId": ID}
    assert r.headers["x-request-id"] == ID
    assert "secret-ish" not in r.text


def test_a_204_or_304_keeps_an_empty_body(monkeypatch):
    """Phase B review: a status that must have no body (204, 304) is not given a JSON one (it would be a Content-Length error)."""
    app = FastAPI()
    install_error_handlers(app)
    install_request_log(app)

    @app.get("/gone")
    def gone():
        raise HTTPException(status_code=304, headers={"x-extra": "1"})

    @app.get("/none")
    def none():
        raise HTTPException(status_code=204)

    client = TestClient(app, raise_server_exceptions=False)
    for path, code in (("/gone", 304), ("/none", 204)):
        r = client.get(path, headers={"x-request-id": ID})
        assert r.status_code == code and r.content == b"" and r.headers["x-request-id"] == ID


def test_the_real_app_answers_errors_with_the_id():
    import main
    client = TestClient(main.app, raise_server_exceptions=False)
    r = client.get("/no-such-route", headers={"x-request-id": ID})
    assert r.status_code == 404 and r.json()["requestId"] == ID
