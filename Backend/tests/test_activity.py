import os
import unittest
from unittest.mock import AsyncMock, patch

from Backend import fetcher

def immediate(coroutine):
    try:
        coroutine.send(None)
    except StopIteration as done:
        return done.value
    raise RuntimeError("Expected a compute-only coroutine")


class ActivityTests(unittest.TestCase):
    def test_events_are_sorted_and_include_review_actor(self):
        result = {"nodes": [{
            "number": 42, "title": "Example", "url": "https://github.com/example/project/pull/42",
            "createdAt": "2026-12-01T10:00:00Z", "mergedAt": "2026-12-03T10:00:00Z",
            "author": {"login": "author"},
            "reviews": {"nodes": [{"submittedAt": "2026-12-02T10:00:00Z", "author": {"login": "reviewer"}}]},
        }]}
        with patch.dict(os.environ, {"GITHUB_TOKEN": "test"}), patch.object(fetcher, "_post", AsyncMock(return_value=result)):
            events = immediate(fetcher.fetch_activity("https://github.com/example/project", None))
        self.assertEqual([e["kind"] for e in events], ["merged", "reviewed", "opened"])
        self.assertEqual(events[1]["actor"], "reviewer")

    def test_missing_token(self):
        with patch.dict(os.environ, {"GITHUB_TOKEN": ""}):
            with self.assertRaises(fetcher.MissingTokenError):
                immediate(fetcher.fetch_activity("https://github.com/example/project", None))


if __name__ == "__main__":
    unittest.main()
