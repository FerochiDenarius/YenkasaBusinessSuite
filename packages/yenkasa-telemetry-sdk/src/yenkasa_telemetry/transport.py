from __future__ import annotations
import json
import urllib.error
import urllib.request
from typing import Any
from urllib.parse import urlsplit
from .exceptions import TelemetryPermanentError, TelemetryTransportError


class RejectRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Transport:
    def __init__(self, base_url: str, timeout: float, headers: dict[str, str] | None = None, *, require_https=False):
        self.base_url = base_url.rstrip('/'); self.timeout = timeout; self.headers = headers or {}
        self.require_https = require_https

    def post(self, path: str, payload: dict[str, Any], idempotency_key: str) -> dict[str, Any]:
        opener = urllib.request.urlopen
        if self.require_https:
            url = urlsplit(self.base_url)
            if url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment:
                raise TelemetryPermanentError('Developer Console endpoint must use an approved HTTPS origin')
            opener = urllib.request.build_opener(RejectRedirects()).open
        request = urllib.request.Request(f"{self.base_url}{path}", data=json.dumps(payload).encode(), method="POST", headers={"content-type": "application/json", "x-idempotency-key": idempotency_key, **self.headers})
        try:
            with opener(request, timeout=self.timeout) as response:
                return json.loads(response.read().decode() or "{}")
        except urllib.error.HTTPError as error:
            body = error.read().decode(errors="replace")[:500]
            message = body or f"HTTP {error.code}"
            if 400 <= error.code < 500 and error.code not in (408, 429):
                raise TelemetryPermanentError(message)
            raise TelemetryTransportError(message)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            raise TelemetryTransportError(str(error))
