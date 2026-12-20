"""
app.py - FastAPI app with ONE endpoint:

    GET /leaderboard?url=https://github.com/flexprice/flexprice&days=30

Run (from the repo root OR from inside Backend/ - both work):
    pip install -r requirements.txt
    export GITHUB_TOKEN=your_token
    uvicorn Backend.app:app --reload      # from the repo root
    uvicorn app:app --reload              # from inside Backend/
    python Backend/app.py                 # or just run the file
Then open http://127.0.0.1:8000/docs to try it.
"""
import asyncio
import os
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware

from Backend import helpers as h
from Backend.fetcher import *

DEFAULT_DAYS = 30
MAX_DAYS = 90     # upper limit so one request can't burn the whole GitHub rate limit
MIN_PRS = 1       # minimum PRs to qualify for rate-based awards; use 3 or more on real data


@asynccontextmanager
async def lifespan(app):
    async with httpx.AsyncClient(timeout=60) as client:   # one shared client for all requests
        app.state.client = client
        yield


app = FastAPI(title="PR Leaderboard", lifespan=lifespan)

# lets your React dev server call this API from the browser; set CORS_ORIGINS to change.
# 3001 is the port in Frontend/vite.config.js; 5173 / 3000 are the Vite / CRA defaults.
_DEFAULT_ORIGINS = ",".join(f"http://{host}:{port}"
                            for host in ("localhost", "127.0.0.1") for port in (3001, 5173, 3000))
_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", _DEFAULT_ORIGINS).split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET"], allow_headers=["*"])


async def run(repo_url, days, client):
    """Fetch -> clean -> every helper (concurrently) -> combine_results -> return the result."""
    raw_prs = await fetch_merged_prs(repo_url, days, client)     # GitHub calls
    return await analyze(repo_url, days, raw_prs)


async def analyze(repo_url, days, raw_prs):
    """Analyze fetched PRs or a curated snapshot with the same rules."""
    prs = await h.normalize_prs(raw_prs)                         # clean once, share with all helpers

    tasks = analysis_tasks(prs)
    done = await asyncio.gather(*tasks.values())
    return await h.combine_results(repo_url, days, prs, dict(zip(tasks, done)))


def analysis_tasks(prs):
    return {                                                    # each helper returns its own result
        "points":              h.points_leaderboard(prs),
        "ship_it":             h.ship_it(prs),
        "review_ranger":       h.review_ranger(prs),
        "thoughtful_reviewer": h.thoughtful_reviewer(prs),
        "speed_demon":         h.speed_demon(prs, min_reviews=MIN_PRS),
        "commit_machine":      h.commit_machine(prs),
        "small_pr_champion":   h.small_pr_champion(prs, min_prs=MIN_PRS),
        "fast_lane":           h.fast_lane(prs, min_prs=MIN_PRS),
        "clean_code":          h.clean_code_award(prs, min_prs=MIN_PRS),
        "auto_approve":        h.auto_approve_report(prs),
        "team":                h.team_stats(prs),
        # the fun ones
        "dynamic_duo":         h.dynamic_duo(prs),
        "biggest_fans":        h.biggest_fans(prs),
        "night_owl":           h.night_owl(prs),
        "early_bird":          h.early_bird(prs),
        "friday_daredevil":    h.friday_daredevil(prs),
        "tiny_but_mighty":     h.tiny_but_mighty(prs),
        "ghostbuster":         h.ghostbuster(prs),
        "bot_whisperer":       h.bot_whisperer(prs),
        "streak_keeper":       h.streak_keeper(prs),
        "record_book":         h.record_book(prs),
        "fun_facts":           h.fun_facts(prs),
    }


@app.get("/health")
async def health():
    return {"ok": True, "token_configured": bool(os.environ.get("GITHUB_TOKEN"))}


@app.get("/activity")
async def activity(request: Request, url: str = Query(...)):
    try:
        return {"events": await fetch_activity(url, request.app.state.client)}
    except InvalidRepoURL as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except MissingTokenError as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    except GitHubError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@app.get("/leaderboard")
async def leaderboard(
    request: Request,
    url: str = Query(..., description="GitHub repo URL, e.g. https://github.com/flexprice/flexprice"),
    days: int = Query(DEFAULT_DAYS, ge=1, le=MAX_DAYS, description="How many days back to look"),
):
    try:
        return await run(url, days, request.app.state.client)
    except InvalidRepoURL as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except MissingTokenError as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    except GitHubError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
