"""
scoring.py - the ONE place that decides who gains and who loses points.

Every reward and every penalty is a Rule: an id, a point value, a label, a one-line
reason, and a small test function that looks at one normalized PR.

    author rules   -> test(pr)            -> applied once per merged PR the person authored
    reviewer rules -> test(pr, reviewer)  -> applied once per PR the person reviewed

To add a practice: add a Rule to RULES. To change its weight: change `points`.
Nothing else in the project needs to change (the API and the UI read the catalog).
"""
import re
from collections import defaultdict
from dataclasses import dataclass
from typing import Callable

# ------------------------------- thresholds -------------------------------
SMALL_PR_LINES = 200            # at or below this, a reviewed PR is "small"
BIG_PR_LINES = 800              # above this, a PR is oversized
HEAVY_REWORK_MIN_COMMENTS = 5   # heavy rework needs at least this many inline comments...
HEAVY_REWORK_PER_100_LINES = 10  # ...and at least this many per 100 real lines
TEST_EXPECTED_LINES = 50        # PRs touching source code with this many real lines should ship tests
MIN_DESCRIPTION_CHARS = 30      # shorter than this is not a real description
CLEAN_REVIEW_MAX_COMMENTS = 2   # "clean review": at most this many inline comments, no changes requested
FAST_REVIEW_HOURS = 4
RUBBER_STAMP_HOURS = 0.1        # approved within ~6 minutes of the PR opening...
RUBBER_STAMP_MIN_LINES = 200    # ...on a PR this big, with zero inline comments = rubber stamp
JUNK_COMMITS_LIMIT = 2          # this many "wip" / "fix" / "asdf" commits in one PR is a penalty

CONVENTIONAL_TITLE = re.compile(
    r"^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w\-./]+\))?!?: \S.*", re.I)
VAGUE_TITLE = re.compile(r"^(wip|fix(es)?|update[sd]?|changes?|misc|stuff|temp|tmp|test|minor|patch)\b[\s.!]*$", re.I)
JUNK_COMMIT = re.compile(r"^(wip|fix(es)?|update[sd]?|changes?|asdf+|test|tmp|temp|misc|stuff|minor|oops|commit|\.+)\W*$", re.I)

CODE_EXTENSIONS = (".py", ".go", ".js", ".jsx", ".ts", ".tsx", ".java", ".kt", ".rb", ".rs",
                   ".c", ".cc", ".cpp", ".cs", ".php", ".swift", ".scala", ".vue", ".svelte")
TEST_MARKERS = ("/test/", "/tests/", "/__tests__/", "/spec/", "_test.", ".test.", ".spec.", "/test_", "tests.")


# ------------------------------- path / text helpers -------------------------------
def is_test_path(path):
    p = "/" + path.lower()
    return any(m in p for m in TEST_MARKERS) or p.rsplit("/", 1)[-1].startswith("test_")


def is_source_path(path):
    return path.lower().endswith(CODE_EXTENSIONS) and not is_test_path(path)


def is_vague_title(title):
    t = (title or "").strip()
    return len(t) < 12 or bool(VAGUE_TITLE.match(t)) or t.lower().startswith("wip")


def is_junk_commit(headline):
    h = (headline or "").strip()
    return len(h) < 4 or bool(JUNK_COMMIT.match(h))


# ------------------------------- the rules -------------------------------
@dataclass(frozen=True)
class Rule:
    id: str
    kind: str          # "reward" | "penalty"
    side: str          # "author" | "reviewer"
    points: int        # always positive; kind decides the sign
    label: str
    why: str
    test: Callable

    @property
    def delta(self):
        return self.points if self.kind == "reward" else -self.points


def _reviewed(p):
    return bool(p["human_reviewers"])


RULES = [
    # ---------------- author rewards: good practice ----------------
    Rule("merged_pr", "reward", "author", 5, "Merged a PR", "Shipping is the baseline.",
         lambda p: True),
    Rule("small_pr", "reward", "author", 2, "Small, reviewed PR",
         f"{SMALL_PR_LINES} real lines or fewer, reviewed by a human, not merged over objections.",
         lambda p: p["real_lines"] <= SMALL_PR_LINES and _reviewed(p) and not p["merged_over_objection"]),
    Rule("tests_included", "reward", "author", 2, "Shipped tests with the code",
         "The PR changes source code and also touches a test file.",
         lambda p: p["source_files"] > 0 and p["test_files"] > 0),
    Rule("ci_green", "reward", "author", 2, "CI was green at merge",
         "The last commit had passing checks.",
         lambda p: p["ci_state"] == "SUCCESS"),
    Rule("clean_review", "reward", "author", 2, "Clean review",
         f"Reviewed by a human, no changes requested, {CLEAN_REVIEW_MAX_COMMENTS} inline comments or fewer.",
         lambda p: _reviewed(p) and not p["had_changes_requested"]
         and p["comments_received"] <= CLEAN_REVIEW_MAX_COMMENTS),
    Rule("described", "reward", "author", 1, "Wrote a PR description",
         f"The description has at least {MIN_DESCRIPTION_CHARS} characters.",
         lambda p: p["body_chars"] >= MIN_DESCRIPTION_CHARS),
    Rule("linked_issue", "reward", "author", 1, "Linked an issue",
         "The PR closes or references an issue (Fixes #123).",
         lambda p: p["closes_issue"]),
    Rule("conventional_title", "reward", "author", 1, "Clear, conventional title",
         "Title looks like feat(scope): what changed.",
         lambda p: bool(CONVENTIONAL_TITLE.match(p["title"] or ""))),

    # ---------------- author penalties: bad practice ----------------
    Rule("unreviewed_merge", "penalty", "author", 3, "Merged with no review",
         "Nobody (human or bot) reviewed it.",
         lambda p: not _reviewed(p) and not p["bot_approvers"]),
    Rule("bot_only_merge", "penalty", "author", 1, "Merged on bot approval only",
         "A bot approved it, but no human looked at it.",
         lambda p: not _reviewed(p) and bool(p["bot_approvers"])),
    Rule("merged_over_objection", "penalty", "author", 4, "Merged over requested changes",
         "A reviewer was still asking for changes at merge time.",
         lambda p: bool(p["merged_over_objection"])),
    Rule("ci_failing_merge", "penalty", "author", 4, "Merged with failing CI",
         "The last commit had failing checks.",
         lambda p: p["ci_state"] in ("FAILURE", "ERROR")),
    Rule("oversized_pr", "penalty", "author", 3, "Oversized PR",
         f"More than {BIG_PR_LINES} real lines. Too big to review well.",
         lambda p: p["real_lines"] > BIG_PR_LINES),
    Rule("missing_tests", "penalty", "author", 2, "Source change with no tests",
         f"{TEST_EXPECTED_LINES}+ real lines of source code and no test file touched.",
         lambda p: p["source_files"] > 0 and p["test_files"] == 0 and p["real_lines"] >= TEST_EXPECTED_LINES),
    Rule("heavy_rework", "penalty", "author", 2, "Heavy rework",
         f"{HEAVY_REWORK_MIN_COMMENTS}+ review comments and {HEAVY_REWORK_PER_100_LINES}+ per 100 lines.",
         lambda p: p["comments_received"] >= HEAVY_REWORK_MIN_COMMENTS
         and 100 * p["comments_received"] / max(p["real_lines"], 1) >= HEAVY_REWORK_PER_100_LINES),
    Rule("no_description", "penalty", "author", 1, "Empty PR description",
         "Reviewers get no context.",
         lambda p: p["body_chars"] == 0),
    Rule("vague_title", "penalty", "author", 1, "Vague PR title",
         "Titles like 'fix', 'update' or 'wip' say nothing.",
         lambda p: is_vague_title(p["title"])),
    Rule("junk_commits", "penalty", "author", 1, "Junk commit messages",
         f"{JUNK_COMMITS_LIMIT}+ commits named 'wip', 'fix', 'asdf' and similar.",
         lambda p: p["junk_commits"] >= JUNK_COMMITS_LIMIT),

    # ---------------- reviewer rules ----------------
    Rule("review_given", "reward", "reviewer", 3, "Reviewed a teammate's PR",
         "Reviews keep the codebase healthy.",
         lambda p, r: True),
    Rule("fast_review", "reward", "reviewer", 1, "Fast first review",
         f"First review within {FAST_REVIEW_HOURS} hours of the PR opening.",
         lambda p, r: p["review_hours"].get(r, 1e9) <= FAST_REVIEW_HOURS),
    Rule("inline_feedback", "reward", "reviewer", 1, "Left inline feedback",
         "At least one line-level comment, not just a click on Approve.",
         lambda p, r: p["comments_by"].get(r, 0) > 0),
    Rule("rubber_stamp", "penalty", "reviewer", 2, "Rubber-stamp approval",
         f"Approved a {RUBBER_STAMP_MIN_LINES}+ line PR within minutes with zero comments.",
         lambda p, r: p["approval_hours"].get(r, 1e9) <= RUBBER_STAMP_HOURS
         and p["real_lines"] >= RUBBER_STAMP_MIN_LINES and p["comments_by"].get(r, 0) == 0),
]

RULES_BY_ID = {r.id: r for r in RULES}
AUTHOR_RULES = [r for r in RULES if r.side == "author"]
REVIEWER_RULES = [r for r in RULES if r.side == "reviewer"]


def catalog():
    """The rule list as plain dicts, so the UI can show 'how scoring works'."""
    return [{"id": r.id, "kind": r.kind, "side": r.side, "points": r.delta,
             "label": r.label, "why": r.why} for r in RULES]


# ------------------------------- scoring -------------------------------
def penalties_for(p):
    """{rule_id: points_lost} for one PR. Empty dict means a clean PR."""
    return {r.id: r.points for r in AUTHOR_RULES if r.kind == "penalty" and r.test(p)}


def score_prs(prs, evidence_limit=10):
    """Run every rule over every PR.

    Returns {user: {score, earned, lost, pr_count, clean_prs, clean_rate,
                    rules: {rule_id: {count, points, prs: [pr numbers]}}}}
    """
    people = defaultdict(lambda: {"earned": 0, "lost": 0, "pr_count": 0, "clean_prs": 0, "rules": {}})

    def apply(user, rule, number):
        entry = people[user]
        hit = entry["rules"].setdefault(rule.id, {"count": 0, "points": 0, "prs": []})
        hit["count"] += 1
        hit["points"] += rule.delta
        if len(hit["prs"]) < evidence_limit:
            hit["prs"].append(number)
        entry["earned" if rule.delta > 0 else "lost"] += abs(rule.delta)

    for p in prs:
        if p["author_is_human"]:
            author = p["author"]
            people[author]["pr_count"] += 1
            bad = False
            for rule in AUTHOR_RULES:
                if rule.test(p):
                    apply(author, rule, p["number"])
                    bad = bad or rule.kind == "penalty"
            if not bad:
                people[author]["clean_prs"] += 1
        for reviewer in p["review_hours"]:
            for rule in REVIEWER_RULES:
                if rule.test(p, reviewer):
                    apply(reviewer, rule, p["number"])

    for entry in people.values():
        entry["score"] = entry["earned"] - entry["lost"]
        entry["clean_rate"] = round(100 * entry["clean_prs"] / entry["pr_count"]) if entry["pr_count"] else None
    return dict(people)