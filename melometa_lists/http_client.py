"""Asks public services for JSON, slowly enough for their rules."""

import json
import os
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from email.message import Message
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

from melometa_lists import VERSION

CONTACT_SETTING = "MELOMETA_CONTACT"
DEFAULT_CONTACT = "https://example.com"

# ListenBrainz and MusicBrainz allow one request a second; the rest is a margin.
PAUSE_SECONDS = 1.1
TIMEOUT_SECONDS = 90
# Long enough in all for a short outage: the daily run is in no hurry.
RETRY_WAITS_SECONDS = (2, 10, 30, 90, 240)
LONGEST_WAIT_SECONDS = 600
RETRIED_STATUSES = {429, 500, 502, 503, 504}


class ServiceError(Exception):
    """A service gave no usable answer."""


class HttpClient:
    """Keeps a pause between two requests to the same host. Not made for several threads."""

    def __init__(
        self,
        user_agent: str,
        pause_seconds: float = PAUSE_SECONDS,
        open_url: Callable = urllib.request.urlopen,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._user_agent = user_agent
        self._pause_seconds = pause_seconds
        self._open_url = open_url
        self._sleep = sleep
        self._clock = clock
        self._next_request_at: dict[str, float] = {}

    def get_json(self, url: str):
        return self._request(url, None, {}, _parse_json)

    def post_json(self, url: str, body: object):
        headers = {"Content-Type": "application/json"}
        return self._request(url, json.dumps(body).encode(), headers, _parse_json)

    def post_form(self, url: str, form: bytes, accept: str):
        return self._request(url, form, {"Accept": accept}, _parse_json)

    def get_bytes(self, url: str) -> bytes:
        return self._request(url, None, {}, bytes)

    def _request(
        self, url: str, body: bytes | None, headers: Mapping[str, str], decode: Callable
    ):
        host = urlsplit(url).netloc
        headers = {"User-Agent": self._user_agent, **headers}
        request = urllib.request.Request(url, data=body, headers=headers)

        for retry_wait in (*RETRY_WAITS_SECONDS, None):
            self._wait_for_turn(host)
            try:
                with self._open_url(request, timeout=TIMEOUT_SECONDS) as answer:
                    content = decode(answer.read())
                    self._plan_next_request(host, _rate_limit_wait(answer.headers))
                    return content
            except urllib.error.HTTPError as error:
                if error.code not in RETRIED_STATUSES:
                    raise ServiceError(f"{host} answered {error.code} for {url[:200]}") from error
                problem, asked_wait = error, _retry_after(error.headers)
            except (OSError, ValueError) as error:
                problem, asked_wait = error, 0

            if retry_wait is None or asked_wait > LONGEST_WAIT_SECONDS:
                break
            print(f"{host}: {problem}; trying again", flush=True)
            self._plan_next_request(host, max(retry_wait, asked_wait))

        raise ServiceError(f"{host} gave no answer for {url[:200]}: {problem}")

    def _wait_for_turn(self, host: str) -> None:
        wait = self._next_request_at.get(host, 0) - self._clock()
        if wait > 0:
            self._sleep(wait)

    def _plan_next_request(self, host: str, wait_seconds: float) -> None:
        wait = max(self._pause_seconds, wait_seconds)
        self._next_request_at[host] = self._clock() + wait


def user_agent() -> str:
    contact = os.environ.get(CONTACT_SETTING) or DEFAULT_CONTACT
    return f"melometa-lists/{VERSION} ({contact})"


def _parse_json(content: bytes):
    """ListenBrainz sometimes answers with a browser check instead of data.

    The check is the service's to make: this client only waits, and gives up when it stays.
    """
    if content.lstrip().startswith(b"<"):
        raise ValueError("a web page came instead of data, perhaps a browser check")
    return json.loads(content)


def _rate_limit_wait(headers: Message) -> float:
    if _number(headers.get("X-RateLimit-Remaining"), default=1) > 0:
        return 0
    return _number(headers.get("X-RateLimit-Reset-In"), default=0)


def _retry_after(headers: Message) -> float:
    """The header holds either seconds or a date."""
    value = headers.get("Retry-After")
    if value is None:
        return _number(headers.get("X-RateLimit-Reset-In"), default=0)
    if value.strip().isdigit():
        return float(value)

    try:
        return (parsedate_to_datetime(value) - datetime.now(UTC)).total_seconds()
    except (TypeError, ValueError):
        return 0


def _number(text: str | None, default: float) -> float:
    try:
        return float(text)
    except (TypeError, ValueError):
        return default
