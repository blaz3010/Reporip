"""
fetcher.py - the ONLY file that talks to GitHub (async).

fetch_merged_prs(repo_url, days, client) -> list of raw PR dicts (GitHub GraphQL shape)

The token is read from the GITHUB_TOKEN environment variable, never from code.
Long ranges are split into 7-day windows that are fetched in parallel (3 at a time),
which makes 30 days much faster and also stays under GitHub's 1000-results search cap.
"""
import asyncio
import os
import re
import warnings
from datetime import datetime, timedelta, timezone

import httpx

GRAPHQL_URL = "https://api.github.com/graphql"
WINDOW_DAYS = 7        # size of each date window
MAX_PARALLEL = 3       # windows fetched at the same time (keep low to avoid GitHub secondary limits)

QUERY = """
query($q: String!, $cursor: String) {
  rateLimit { cost remaining resetAt }
  search(query: $q, type: ISSUE, first: 25, after: $cursor) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on PullRequest {
        number
        title
        body
        createdAt
        mergedAt
        author { __typename login }
        closingIssuesReferences(first: 1) { totalCount }
        commits(first: 30) { totalCount nodes { commit { messageHeadline } } }
        lastCommit: commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
        files(first: 100) {
          pageInfo { hasNextPage }
          nodes { path additions deletions }
        }
        reviews(first: 100) {
          nodes { state submittedAt author { __typename login } }
        }
        reviewThreads(first: 50) {
          nodes { comments(first: 30) { nodes { author { __typename login } } } }
        }
      }
    }
  }
}
"""

_URL_RE = re.compile(
    r"^(?:https?://)?(?:www\.)?github\.com/"
    r"([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?(?:/.*)?$"
)


class InvalidRepoURL(ValueError):
    """The pasted URL is not a github.com/owner/repo URL."""


class MissingTokenError(RuntimeError):
    """GITHUB_TOKEN is not set on the server."""


class GitHubError(RuntimeError):
    """GitHub refused or failed a request. status_code is what our API should answer with."""

    def __init__(self, message, status_code=502):
        super().__init__(message)
        self.status_code = status_code


def parse_repo_url(repo_url):
    """'https://github.com/flexprice/flexprice' -> 'flexprice/flexprice'"""
    match = _URL_RE.match(repo_url.strip())
    if not match:
        raise InvalidRepoURL(f"Not a valid GitHub repo URL: {repo_url!r}")
    return f"{match.group(1)}/{match.group(2)}"


def date_windows(days, today=None):
    """Split the last `days` days (today included) into windows of at most WINDOW_DAYS days."""
    end = today or datetime.now(timezone.utc).date()
    current = end - timedelta(days=days - 1)
    windows = []
    while current <= end:
        window_end = min(current + timedelta(days=WINDOW_DAYS - 1), end)
        windows.append((current, window_end))
        current = window_end + timedelta(days=1)
    return windows


async def _post(client, headers, variables, query=QUERY):
    """One GraphQL request with errors turned into GitHubError."""
    try:
        response = await client.post(GRAPHQL_URL, headers=headers,
                                     json={"query": query, "variables": variables})
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        code = exc.response.status_code
        if code == 401:
            raise GitHubError("GitHub rejected the server's token (401). Check GITHUB_TOKEN.") from exc
        if code in (403, 429):
            raise GitHubError("GitHub rate limit or permission problem. Try again later.", 429) from exc
        raise GitHubError(f"GitHub returned HTTP {code}.") from exc
    except httpx.RequestError as exc:
        raise GitHubError(f"Could not reach GitHub ({type(exc).__name__}).", 504) from exc

    body = response.json()
    if body.get("errors"):                                   # GraphQL errors arrive with HTTP 200
        if any(e.get("type") == "RATE_LIMITED" for e in body["errors"]):
            raise GitHubError("GitHub rate limit reached. Try again later.", 429)
        raise GitHubError(f"GitHub GraphQL error: {body['errors']}")
    return body["data"]["search"]


async def _fetch_window(client, headers, repo, start, end):
    """All merged PRs for one date window, following pagination cursors."""
    search_text = f"repo:{repo} is:pr is:merged merged:{start}..{end}"
    prs, cursor, warned = [], None, False
    while True:
        search = await _post(client, headers, {"q": search_text, "cursor": cursor})
        if search["issueCount"] > 1000 and not warned:
            warned = True
            warnings.warn(f"{start}..{end} matched more than 1000 PRs; GitHub search returns only 1000.")
        prs += [n for n in search["nodes"] if n and "number" in n]     # skip empty nodes
        if not search["pageInfo"]["hasNextPage"]:
            return prs
        cursor = search["pageInfo"]["endCursor"]


async def fetch_merged_prs(repo_url, days, client):
    """Every PR merged in the last `days` days, with files, reviews and comments."""
    repo = parse_repo_url(repo_url)                          # bad URL fails before anything else
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        raise MissingTokenError("GITHUB_TOKEN is not set on the server. Run: export GITHUB_TOKEN=your_token")
    headers = {"Authorization": f"Bearer {token}"}

    gate = asyncio.Semaphore(MAX_PARALLEL)

    async def limited(start, end):
        async with gate:
            return await _fetch_window(client, headers, repo, start, end)

    tasks = [asyncio.ensure_future(limited(s, e)) for s, e in date_windows(days)]
    try:
        batches = await asyncio.gather(*tasks)
    except BaseException:
        for task in tasks:                                    # one window failed: stop the rest
            task.cancel()
        raise

    unique = {pr["number"]: pr for batch in batches for pr in batch}
    return sorted(unique.values(), key=lambda pr: pr["number"])


ACTIVITY_QUERY = """
query($q: String!) {
  search(query: $q, type: ISSUE, first: 15) {
    nodes {
      ... on PullRequest {
        number title url createdAt mergedAt
        author { login }
        reviews(last: 5) { nodes { submittedAt state author { login } } }
      }
    }
  }
}
"""


async def fetch_activity(repo_url, client):
    """Recent events from the 15 most recently updated PRs."""
    repo = parse_repo_url(repo_url)
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        raise MissingTokenError("GITHUB_TOKEN is not set on the server.")
    result = await _post(client, {"Authorization": f"Bearer {token}"},
                         {"q": f"repo:{repo} is:pr sort:updated-desc"}, ACTIVITY_QUERY)
    events = []
    for pr in result["nodes"]:
        if not pr or "number" not in pr:
            continue
        common = {"number": pr["number"], "title": pr["title"], "url": pr["url"]}
        author = (pr.get("author") or {}).get("login") or "unknown"
        events.append({**common, "kind": "opened", "at": pr["createdAt"], "actor": author})
        if pr.get("mergedAt"):
            events.append({**common, "kind": "merged", "at": pr["mergedAt"], "actor": author})
        for review in (pr.get("reviews") or {}).get("nodes", []):
            if review and review.get("submittedAt"):
                events.append({**common, "kind": "reviewed", "at": review["submittedAt"],
                               "actor": (review.get("author") or {}).get("login") or "unknown"})
    return sorted(events, key=lambda e: e["at"], reverse=True)[:30]
