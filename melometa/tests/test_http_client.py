import io
import unittest
from email.message import Message
from urllib.error import HTTPError

from melometa_lists.http_client import HttpClient, ServiceError

URL = "https://service.example/list"


class FakeAnswer(io.BytesIO):
    def __init__(self, content: bytes, headers: dict[str, str]):
        super().__init__(content)
        self.headers = make_headers(headers)


class FakeService:
    """Gives prepared answers and keeps the time, which only sleeping moves on."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.request_times = []
        self.agents = []
        self.now = 0.0

    def open_url(self, request, timeout):
        self.request_times.append(self.now)
        self.agents.append(request.get_header("User-agent"))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    def sleep(self, seconds: float) -> None:
        self.now += seconds

    def make_client(self) -> HttpClient:
        return HttpClient("lists/1 (test)", 1.1, self.open_url, self.sleep, lambda: self.now)


class HttpClientTest(unittest.TestCase):
    def test_waits_between_requests(self):
        service = FakeService(good(), good())
        client = service.make_client()
        client.get_json(URL)
        client.get_json(URL)
        self.assertEqual(service.request_times, [0, 1.1])
        self.assertEqual(service.agents, ["lists/1 (test)"] * 2)

    def test_waits_for_a_used_up_limit(self):
        limit = {"X-RateLimit-Remaining": "0", "X-RateLimit-Reset-In": "9"}
        service = FakeService(good(limit), good())
        client = service.make_client()
        client.get_json(URL)
        client.get_json(URL)
        self.assertEqual(service.request_times, [0, 9])

    def test_waits_as_long_as_the_service_asks(self):
        service = FakeService(failure(429, {"Retry-After": "70"}), good())
        self.assertEqual(service.make_client().get_json(URL), {})
        self.assertEqual(service.request_times, [0, 70])

    def test_gives_up_when_asked_to_wait_very_long(self):
        service = FakeService(failure(503, {"Retry-After": "86400"}))
        with self.assertRaises(ServiceError):
            service.make_client().get_json(URL)

    def test_does_not_repeat_a_wrong_question(self):
        service = FakeService(failure(404, {}))
        with self.assertRaises(ServiceError):
            service.make_client().get_json(URL)

    def test_waits_longer_each_time_and_then_gives_up(self):
        service = FakeService(*[OSError("no network")] * 6)
        with self.assertRaises(ServiceError):
            service.make_client().get_json(URL)
        self.assertEqual(service.request_times, [0, 2, 12, 42, 132, 372])

    def test_a_browser_check_is_not_data(self):
        page = FakeAnswer(b"<!DOCTYPE html><title>Verifying your browser</title>", {})
        service = FakeService(page, good())
        self.assertEqual(service.make_client().get_json(URL), {})
        self.assertEqual(service.request_times, [0, 2])


def good(headers: dict[str, str] | None = None) -> FakeAnswer:
    return FakeAnswer(b"{}", headers or {})


def failure(status: int, headers: dict[str, str]) -> HTTPError:
    return HTTPError(URL, status, "failure", make_headers(headers), io.BytesIO())


def make_headers(values: dict[str, str]) -> Message:
    headers = Message()
    for name, value in values.items():
        headers[name] = value
    return headers
