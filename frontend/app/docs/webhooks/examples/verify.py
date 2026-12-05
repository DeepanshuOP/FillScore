import hashlib
import hmac
import re
import time


def verify_fillscore_webhook(secret: str, header: str, raw_body: str, now: int | None = None, tolerance: int = 300) -> bool:
    """Check a FillScore webhook request. Use the RAW request body (the exact bytes received), not a re-serialised copy.

    header:      the value of the `FillScore-Signature` header, "t=<unix seconds>,v1=<hex>"
    signed text: "<t>.<raw body>", key: the endpoint's signing secret, HMAC-SHA256, hex
    A request whose timestamp is more than 5 minutes from your clock is refused (replay protection).

    Flask: if not verify_fillscore_webhook(SECRET, request.headers.get("FillScore-Signature", ""), request.get_data(as_text=True)): abort(400)
    The body is {id, event, createdAt, data}; the same id can arrive twice, so keep the ids you have handled.
    """
    t = None
    signatures = []
    for part in header.split(","):
        key, _, value = part.partition("=")
        key, value = key.strip(), value.strip()
        if key == "t" and re.fullmatch(r"\d{1,12}", value) and t is None:
            t = int(value)
        elif key == "v1" and re.fullmatch(r"[0-9a-f]{64}", value):
            signatures.append(value)
    if t is None or not signatures:
        return False
    if abs((int(time.time()) if now is None else now) - t) > tolerance:
        return False
    expected = hmac.new(secret.encode(), f"{t}.{raw_body}".encode(), hashlib.sha256).hexdigest()
    return any(hmac.compare_digest(expected, s) for s in signatures)
