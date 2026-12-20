import re
from collections import Counter, defaultdict
from datetime import timedelta, timezone, datetime
from fnmatch import fnmatch
from statistics import median

try:                                   # works from the repo root and from inside Backend/
    from Backend import scoring
except ImportError:                    # pragma: no cover
    import scoring



GENERATED_PATTERNS = ["*.lock", "go.sum", "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
                      "*.pb.go", "dist/*", "*/generated/*", "*.min.js"]
EXTRA_BOT_LOGINS = {"devin-ai-integration", "coderabbitai", "copilot-pull-request-reviewer", "dependabot"}
LOCAL_TZ = timezone(timedelta(hours=5, minutes=30))      # IST, used for per-day / per-week grouping
LOCAL_TZ_NAME = "IST"
NIGHT_START, NIGHT_END, MORNING_END = 22, 5, 9   # Night Owl: 22:00-05:00, Early Bird: 05:00-09:00 (local time)
FRIDAY_AFTER = 16                                # Friday Daredevil: merged on Friday at or after 16:00 local
TINY_PR_LINES = 10                               # Tiny But Mighty: PRs with this many real lines or fewer
GHOST_HOURS = 24                                 # Ghostbuster: a PR waited this long for its first review
GOAL_REVIEW_HOURS = 4
GOAL_MERGE_HOURS = 24


# ======================= STEP 1: clean the raw GitHub data =======================
def parse_ts(ts):
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def is_generated(path):
    name = path.rsplit("/", 1)[-1]
    return any(fnmatch(path, p) or fnmatch(name, p) for p in GENERATED_PATTERNS)


def is_bot(author):
    login = author.get("login") or ""
    return author.get("__typename") == "Bot" or login.endswith("[bot]") or login in EXTRA_BOT_LOGINS


def normalize_pr(raw):
    author = raw.get("author") or {}
    login = author.get("login")
    created, merged = parse_ts(raw["createdAt"]), parse_ts(raw["mergedAt"])

    files = raw["files"]["nodes"]
    raw_lines = sum(f["additions"] + f["deletions"] for f in files)
    real_lines = sum(f["additions"] + f["deletions"] for f in files if not is_generated(f["path"]))
    first_review, bot_approvers = {}, set()
    first_approval, ever_changes_requested = {}, False
    latest_state = {}                                    # reviewer -> (time, state) for decisive states
    for review in raw["reviews"]["nodes"]:
        reviewer = review.get("author")
        if not reviewer or review["state"] == "PENDING" or not review.get("submittedAt"):
            continue
        if reviewer["login"] == login:                   # ignore self-reviews
            continue
        if is_bot(reviewer):
            if review["state"] == "APPROVED":
                bot_approvers.add(reviewer["login"])
            continue
        at = parse_ts(review["submittedAt"])
        name = reviewer["login"]
        if name not in first_review or at < first_review[name]:
            first_review[name] = at
        if review["state"] == "APPROVED" and (name not in first_approval or at < first_approval[name]):
            first_approval[name] = at
        if review["state"] == "CHANGES_REQUESTED":
            ever_changes_requested = True
        # a plain COMMENTED review does not clear an earlier CHANGES_REQUESTED
        if review["state"] in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            if name not in latest_state or at >= latest_state[name][0]:
                latest_state[name] = (at, review["state"])
    review_hours = {n: (t - created).total_seconds() / 3600 for n, t in first_review.items()}
    objectors = sorted(n for n, (_, s) in latest_state.items() if s == "CHANGES_REQUESTED")

    comments_by = Counter()                              # human inline comments, author's own replies excluded
    for thread in raw["reviewThreads"]["nodes"]:
        for comment in thread["comments"]["nodes"]:
            c = comment.get("author")
            if c and not is_bot(c) and c["login"] != login:
                comments_by[c["login"]] += 1

    body = (raw.get("body") or "").strip()
    commit_nodes = ((raw.get("commits") or {}).get("nodes")) or []
    junk_commits = sum(1 for n in commit_nodes
                       if scoring.is_junk_commit(((n or {}).get("commit") or {}).get("messageHeadline")))
    last_nodes = ((raw.get("lastCommit") or {}).get("nodes")) or []
    ci_state = (((last_nodes[0] or {}).get("commit") or {}).get("statusCheckRollup") or {}).get("state") if last_nodes else None
    closes_issue = bool((raw.get("closingIssuesReferences") or {}).get("totalCount")) or bool(
        re.search(r"\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s+#\d+", body, re.I))
    paths = [f["path"] for f in files if not is_generated(f["path"])]

    return {
        "number": raw["number"],
        "title": raw["title"],
        "author": login,
        "body_chars": len(body),
        "closes_issue": closes_issue,
        "ci_state": ci_state,                            # SUCCESS / FAILURE / ERROR / PENDING / None
        "source_files": sum(1 for x in paths if scoring.is_source_path(x)),
        "test_files": sum(1 for x in paths if scoring.is_test_path(x)),
        "junk_commits": junk_commits,
        "had_changes_requested": ever_changes_requested,
        "approval_hours": {n: (t - created).total_seconds() / 3600 for n, t in first_approval.items()},
        "merged_over_objection": objectors,              # reviewers still requesting changes at merge
        "author_is_human": bool(author) and not is_bot(author),
        "created": created,
        "merged": merged,
        "commits": raw["commits"]["totalCount"],
        "raw_lines": raw_lines,
        "real_lines": real_lines,
        "files_truncated": (raw["files"].get("pageInfo") or {}).get("hasNextPage", False),
        "review_hours": review_hours,                    # {human reviewer: hours until their first review}
        "human_reviewers": sorted(review_hours),
        "hrs_to_first_review": min(review_hours.values()) if review_hours else None,
        "hrs_to_merge": (merged - created).total_seconds() / 3600,
        "comments_by": comments_by,                      # {commenter: inline comments on this PR}
        "comments_received": sum(comments_by.values()),
        "bot_approvers": sorted(bot_approvers),
        "auto_approvable": bool(bot_approvers) and not review_hours,
    }


async def normalize_prs(raw_prs):
    return [normalize_pr(r) for r in raw_prs if r.get("mergedAt")]


# ======================= small shared utilities =======================
def _rank(values, highest_first=True):
    """{user: value} -> [{rank, user, value}], ties share a rank."""
    items = sorted(values.items(), key=lambda kv: (-kv[1] if highest_first else kv[1], kv[0]))
    ranking, last_value, last_rank = [], None, 0
    for position, (user, value) in enumerate(items, start=1):
        if value != last_value:
            last_rank, last_value = position, value
        ranking.append({"rank": last_rank, "user": user,
                        "value": round(value, 1) if isinstance(value, float) else value})
    return ranking


def _board(title, emoji, unit, values, highest_first=True):
    return {"title": title, "emoji": emoji, "unit": unit, "ranking": _rank(values, highest_first)}


def _human_authored(prs):
    return [p for p in prs if p["author_is_human"]]


def _group_by_author(prs):
    groups = defaultdict(list)
    for p in _human_authored(prs):
        groups[p["author"]].append(p)
    return groups


# ======================= STEP 2: one helper per stat / award =======================
def pr_penalties(p):
    """{rule_id: points_lost} for one merged PR. Empty dict means a clean PR."""
    return scoring.penalties_for(p)


async def points_leaderboard(prs):
    """Overall game score. Every point comes from a named rule in scoring.py:
    good practices add points, bad practices take them away."""
    people = scoring.score_prs(prs)
    board = _board("Overall points", "🏆", "pts", {u: v["score"] for u, v in people.items()})
    board["penalties"] = {u: {r: -h["points"] for r, h in v["rules"].items() if h["points"] < 0}
                          for u, v in people.items()}
    board["penalties"] = {u: p for u, p in board["penalties"].items() if p}      # same shape as before
    board["rewards"] = {u: {r: h["points"] for r, h in v["rules"].items() if h["points"] > 0}
                        for u, v in people.items()}
    board["breakdown"] = people                                   # earned, lost, per-rule counts and PR numbers
    return board


async def ship_it(prs):
    """Most merged PRs."""
    counts = Counter(p["author"] for p in _human_authored(prs))
    return _board("Ship It", "🚀", "PRs merged", counts)


async def review_ranger(prs):
    """Most PRs reviewed by a human (one count per PR, self-reviews and bots excluded)."""
    counts = Counter(r for p in prs for r in p["review_hours"])
    return _board("Review Ranger", "🔍", "PRs reviewed", counts)


async def thoughtful_reviewer(prs):
    """Most inline review comments written."""
    counts = Counter()
    for p in prs:
        counts.update(p["comments_by"])
    return _board("Thoughtful Reviewer", "💬", "inline comments", counts)


async def speed_demon(prs, min_reviews=1):
    """Fastest median time from PR opened to the reviewer's first review (lower is better)."""
    hours = defaultdict(list)
    for p in prs:
        for reviewer, h in p["review_hours"].items():
            hours[reviewer].append(h)
    values = {r: median(h) for r, h in hours.items() if len(h) >= min_reviews}
    return _board("Speed Demon", "⚡", "median hrs to first review", values, highest_first=False)


async def commit_machine(prs):
    """Most commits across merged PRs."""
    counts = Counter()
    for p in _human_authored(prs):
        counts[p["author"]] += p["commits"]
    return _board("Commit Machine", "🔨", "commits", counts)


async def small_pr_champion(prs, min_prs=1):
    """Smallest average PR, generated files excluded (lower is better)."""
    values = {a: sum(p["real_lines"] for p in ps) / len(ps)
              for a, ps in _group_by_author(prs).items() if len(ps) >= min_prs}
    return _board("Small PR Champion", "🐜", "avg real lines per PR", values, highest_first=False)


async def fast_lane(prs, min_prs=1):
    """Shortest median time from PR opened to merged (lower is better)."""
    values = {a: median(p["hrs_to_merge"] for p in ps)
              for a, ps in _group_by_author(prs).items() if len(ps) >= min_prs}
    return _board("Fast Lane", "🏎️", "median hrs to merge", values, highest_first=False)


async def clean_code_award(prs, min_prs=1):
    """Fewest human inline comments per 100 real lines. Only PRs that got a human review
    count, so a PR that was never reviewed can't win by having zero comments."""
    values = {}
    for author, ps in _group_by_author(prs).items():
        reviewed = [p for p in ps if p["human_reviewers"]]
        if len(reviewed) < min_prs:
            continue
        lines = max(sum(p["real_lines"] for p in reviewed), 1)
        values[author] = 100 * sum(p["comments_received"] for p in reviewed) / lines
    return _board("Clean Code Award", "🧹", "comments per 100 lines", values, highest_first=False)


async def auto_approve_report(prs):
    """PRs approved by a bot with zero human reviews: who wrote them, which bot approved."""
    auto = [p for p in prs if p["auto_approvable"]]
    return {
        "title": "Autopilot meter",
        "emoji": "🤖",
        "percent": round(100 * len(auto) / len(prs), 1) if prs else 0.0,
        "count": len(auto),
        "total_merged": len(prs),
        "prs": [{"number": p["number"], "title": p["title"], "author": p["author"] or "unknown",
                 "approved_by": p["bot_approvers"]} for p in auto],
        "by_author": dict(Counter(p["author"] or "unknown" for p in auto)),
        "by_bot": dict(Counter(b for p in auto for b in p["bot_approvers"])),
    }


async def team_stats(prs):
    """Team-level numbers: speed, size, PRs per day / week, and goal checks."""
    review_hrs = [p["hrs_to_first_review"] for p in prs if p["hrs_to_first_review"] is not None]
    merge_hrs = [p["hrs_to_merge"] for p in prs]
    per_day, per_week = Counter(), Counter()
    for p in prs:
        local = p["merged"].astimezone(LOCAL_TZ)
        per_day[local.date().isoformat()] += 1
        year, week, _ = local.isocalendar()
        per_week[f"{year}-W{week:02d}"] += 1

    med_review = round(median(review_hrs), 1) if review_hrs else None
    med_merge = round(median(merge_hrs), 1) if merge_hrs else None
    return {
        "title": "Team stats",
        "merged_prs": len(prs),
        "median_hrs_to_first_review": med_review,
        "median_hrs_to_merge": med_merge,
        "lines": {"raw": sum(p["raw_lines"] for p in prs), "real": sum(p["real_lines"] for p in prs)},
        "prs_per_day": dict(sorted(per_day.items())),
        "prs_per_week": dict(sorted(per_week.items())),
        "prs_never_human_reviewed": sum(1 for p in prs if not p["human_reviewers"]),
        "goals": {
            f"first_review_under_{GOAL_REVIEW_HOURS}h": med_review is not None and med_review <= GOAL_REVIEW_HOURS,
            f"merge_under_{GOAL_MERGE_HOURS}h": med_merge is not None and med_merge <= GOAL_MERGE_HOURS,
        },
        "warnings": [f"PR #{p['number']} has more than 100 files; real_lines is undercounted"
                     for p in prs if p["files_truncated"]],
    }


# ======================= STEP 2b: the fun helpers =======================
def _local(pr):
    return pr["merged"].astimezone(LOCAL_TZ)


def _feedback_given(prs):
    """{(giver, receiver): count}. One point per review on a PR plus one per inline comment.
    Only human authors receive feedback; bots and self-feedback are already excluded."""
    given = Counter()
    for p in _human_authored(prs):
        for reviewer in p["review_hours"]:
            given[(reviewer, p["author"])] += 1
        for commenter, n in p["comments_by"].items():
            given[(commenter, p["author"])] += n
    return given


async def dynamic_duo(prs, top=10):
    """The pairs who gave each other the most feedback. Both people must have reviewed or
    commented on the other's PRs. Ties are broken by balance (the smaller of the two directions)."""
    given = _feedback_given(prs)
    pairs = {}
    for a, b in {tuple(sorted(key)) for key in given}:
        a_to_b, b_to_a = given[(a, b)], given[(b, a)]
        if a_to_b and b_to_a:                                   # mutual pairs only
            pairs[(a, b)] = (a_to_b + b_to_a, min(a_to_b, b_to_a), a_to_b, b_to_a)

    ordered = sorted(pairs.items(), key=lambda kv: (-kv[1][0], -kv[1][1], kv[0]))
    ranking, last, last_rank = [], None, 0
    for position, ((a, b), (total, balance, a_to_b, b_to_a)) in enumerate(ordered, start=1):
        if (total, balance) != last:
            last, last_rank = (total, balance), position
        ranking.append({"rank": last_rank, "user": f"{a} & {b}", "value": total,
                        "pair": [a, b], "a_to_b": a_to_b, "b_to_a": b_to_a})
    return {"title": "Dynamic Duo", "emoji": "👯", "unit": "feedback exchanged", "ranking": ranking[:top]}


async def biggest_fans(prs):
    """For each author: the teammate who reviewed and commented on their PRs the most."""
    by_author = defaultdict(Counter)
    for (giver, receiver), n in _feedback_given(prs).items():
        by_author[receiver][giver] = n
    rows = []
    for author, fans in by_author.items():
        fan, n = min(fans.items(), key=lambda kv: (-kv[1], kv[0]))
        rows.append({"author": author, "fan": fan, "feedback_given": n})
    rows.sort(key=lambda r: (-r["feedback_given"], r["author"]))
    return {"title": "Biggest Fans", "emoji": "💘", "fans": rows}


async def night_owl(prs):
    """Most merges late at night (local time)."""
    counts = Counter(p["author"] for p in _human_authored(prs)
                     if _local(p).hour >= NIGHT_START or _local(p).hour < NIGHT_END)
    return _board("Night Owl", "🦉", "late-night merges", counts)


async def early_bird(prs):
    """Most merges early in the morning (local time)."""
    counts = Counter(p["author"] for p in _human_authored(prs)
                     if NIGHT_END <= _local(p).hour < MORNING_END)
    return _board("Early Bird", "🐦", "early-morning merges", counts)


async def friday_daredevil(prs):
    """Most merges on Friday afternoon, the classic risky deploy slot."""
    counts = Counter(p["author"] for p in _human_authored(prs)
                     if _local(p).weekday() == 4 and _local(p).hour >= FRIDAY_AFTER)
    return _board("Friday Daredevil", "🎲", "Friday-afternoon merges", counts)


async def tiny_but_mighty(prs):
    """Most tiny PRs (a handful of real lines): quick to review, quick to ship."""
    counts = Counter(p["author"] for p in _human_authored(prs) if p["real_lines"] <= TINY_PR_LINES)
    return _board("Tiny But Mighty", "🎯", f"PRs of {TINY_PR_LINES} lines or fewer", counts)


async def ghostbuster(prs):
    """Broke the silence: first human reviewer on PRs that waited a long time for review."""
    counts = Counter()
    for p in prs:
        waited = p["hrs_to_first_review"]
        if waited is not None and waited >= GHOST_HOURS:
            first = min(p["review_hours"], key=lambda r: (p["review_hours"][r], r))
            counts[first] += 1
    return _board("Ghostbuster", "👻", f"PRs rescued after {GHOST_HOURS}h of silence", counts)


async def bot_whisperer(prs):
    """Authors whose PRs won the most approvals from bots (Devin, CodeRabbit, ...)."""
    counts = Counter(p["author"] for p in _human_authored(prs) if p["bot_approvers"])
    return _board("Bot Whisperer", "🤖", "PRs the bots approved", counts)


def _longest_weekday_streak(dates):
    """Longest run of consecutive working days. Weekend dates are ignored, so they never break a streak."""
    days = sorted({d for d in dates if d.weekday() < 5})
    best = run = 0
    previous = None
    for day in days:
        following = (previous + timedelta(days=1)) if previous is not None else None
        while following is not None and following.weekday() >= 5:
            following += timedelta(days=1)
        run = run + 1 if following == day else 1
        best, previous = max(best, run), day
    return best


async def streak_keeper(prs):
    """Longest streak of working days in a row with at least one merged PR."""
    dates = defaultdict(list)
    for p in _human_authored(prs):
        dates[p["author"]].append(_local(p).date())
    values = {author: _longest_weekday_streak(ds) for author, ds in dates.items()}
    return _board("Streak Keeper", "🔥", "working days in a row", values)


async def record_book(prs):
    """Single-PR records: fastest merge, longest wait, biggest PR, most reviewed, most discussed."""
    mine = _human_authored(prs)
    if not mine:
        return {"title": "Record book", "emoji": "📜", "records": {}}

    def record(title, emoji, unit, key, highest=True):
        # ties go to the lowest PR number so the answer never flickers
        pick = max if highest else min
        sign = -1 if highest else 1
        p = pick(mine, key=lambda pr: (key(pr), sign * pr["number"]))
        value = key(p)
        return {"title": title, "emoji": emoji, "pr": p["number"], "pr_title": p["title"],
                "author": p["author"], "value": round(value, 1) if isinstance(value, float) else value,
                "unit": unit}

    return {"title": "Record book", "emoji": "📜", "records": {
        "lightning_merge": record("Lightning Merge", "⚡", "hrs open to merge", lambda p: p["hrs_to_merge"], highest=False),
        "the_fossil": record("The Fossil", "🦖", "hrs open to merge", lambda p: p["hrs_to_merge"]),
        "big_bang": record("Big Bang", "💣", "real lines", lambda p: p["real_lines"]),
        "crowd_favorite": record("Crowd Favorite", "🎉", "human reviewers", lambda p: len(p["review_hours"])),
        "hot_take": record("Hot Take", "🔥", "inline comments", lambda p: p["comments_received"]),
    }}


async def fun_facts(prs):
    """A few one-line facts the dashboard can show as a ticker."""
    facts = []
    if prs:
        per_day = Counter(_local(p).date().isoformat() for p in prs)
        day = min(per_day, key=lambda d: (-per_day[d], d))
        if per_day[day] > 1:
            facts.append(f"📅 Busiest day: {day} with {per_day[day]} merged PRs")

        per_hour = Counter(_local(p).hour for p in prs)
        hour = min(per_hour, key=lambda x: (-per_hour[x], x))
        if per_hour[hour] > 1:
            facts.append(f"⏰ Rush hour: {hour:02d}:00 to {(hour + 1) % 24:02d}:00 {LOCAL_TZ_NAME} ({per_hour[hour]} merges)")

        raw, real = sum(p["raw_lines"] for p in prs), sum(p["real_lines"] for p in prs)
        if raw > real:
            facts.append(f"🧹 {raw - real:,} lines of generated noise were ignored ({100 * (raw - real) / raw:.0f}% of all changed lines)")
        facts.append(f"📏 Typical PR size: {median(p['real_lines'] for p in prs):.0f} real lines")

        unreviewed = sum(1 for p in prs if not p["human_reviewers"])
        if unreviewed:
            facts.append(f"👻 {unreviewed} PR(s) merged without any human review")
        facts.append(f"💬 {sum(_feedback_given(prs).values())} reviews and comments were exchanged between teammates")
    return {"title": "Fun facts", "emoji": "🎈", "facts": facts}


# ======================= STEP 3: combine everything =======================
def workspace_analytics(prs):
    """Compact timeline and collaboration data for the interactive workspace."""
    edges = Counter()
    timeline = []
    for p in _human_authored(prs):
        for reviewer in p["human_reviewers"]:
            edges[(reviewer, p["author"])] += 1
        timeline.append({
            "number": p["number"], "title": p["title"], "author": p["author"],
            "created": p["created"].isoformat(), "merged": p["merged"].isoformat(),
            "first_review_hours": p["hrs_to_first_review"],
            "first_approval_hours": min(p["approval_hours"].values(), default=None),
            "merge_hours": round(p["hrs_to_merge"], 2), "lines": p["real_lines"],
            "reviewers": p["human_reviewers"],
        })
    timeline.sort(key=lambda p: p["merged"], reverse=True)
    return {"timeline": timeline[:100], "timeline_total": len(timeline),
            "collaboration": [{"reviewer": a, "author": b, "count": n}
                              for (a, b), n in sorted(edges.items(), key=lambda x: (-x[1], x[0]))]}


async def combine_results(repo_url, days, prs, results):
    """Merge the output of every helper into one response for the dashboard."""
    boards = {k: v for k, v in results.items() if "ranking" in v}
    others = {k: v for k, v in results.items() if "ranking" not in v}

    awards = {}
    for key, board in boards.items():
        if key == "points" or not board["ranking"]:
            continue
        winners = [r["user"] for r in board["ranking"] if r["rank"] == 1]
        awards[key] = {"title": board["title"], "emoji": board["emoji"], "winners": winners,
                       "value": board["ranking"][0]["value"], "unit": board["unit"]}

    return {
        "meta": {
            "repo": repo_url,
            "window_days": days,
            "merged_prs_analyzed": len(prs),
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        },
        "podium": boards.get("points", {}).get("ranking", [])[:3],
        "awards": awards,
        "scoring_rules": scoring.catalog(),
        "workspace": workspace_analytics(prs),
        "leaderboards": boards,
        **others,
    }
