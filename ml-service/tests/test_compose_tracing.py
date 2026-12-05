"""Order of 2026-12-05, phase B: the Jaeger service of docker-compose.yml is opt-in (profile `tracing`), pinned, and exposes only the UI and
the OTLP/HTTP port, so `docker compose up` starts exactly what it started before."""
import os

import yaml

COMPOSE = os.path.join(os.path.dirname(__file__), "..", "..", "docker-compose.yml")


def _services():
    with open(COMPOSE) as f:
        return yaml.safe_load(f)["services"]


def test_jaeger_is_opt_in_pinned_and_exposes_only_ui_and_otlp_http():
    j = _services()["jaeger"]
    assert j["profiles"] == ["tracing"]
    image, _, tag = j["image"].rpartition(":")
    assert image == "cr.jaegertracing.io/jaegertracing/jaeger"
    assert tag not in ("", "latest") and tag[0].isdigit()          # a pinned version, never latest
    assert sorted(j["ports"]) == ["16686:16686", "4318:4318"]


def test_the_other_services_have_no_profile_so_a_plain_up_is_unchanged():
    services = _services()
    assert set(services) == {"backend", "ml-service", "jaeger"}
    assert "profiles" not in services["backend"] and "profiles" not in services["ml-service"]
