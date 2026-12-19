/*
  App.jsx - Reporip "PR Arcade" dashboard.

  Dev setup:  Backend on :8000, then `npm run dev` (http://localhost:3001).
  In dev, requests go to /api/... and the Vite proxy forwards them to the backend.
  To point at a deployed API instead, set VITE_API_URL (e.g. https://api.example.com).
*/
import { useEffect, useRef, useState } from "react";
import {
  Activity, Bot, Clock, Crown, FileDiff, Gamepad2, GitPullRequest, Info, Joystick, Link2, Play,
  Sparkles, Star, Trophy, TriangleAlert, Users,
} from "lucide-react";
import { CATEGORY, FALLBACK_ICON, RECORD } from "./info.js";

const API = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
const DAY_CHOICES = [7, 14, 30, 60, 90];
const IST_OFFSET_MS = 5.5 * 3600 * 1000;      // backend groups per-day stats in IST

/* ------------------------------ helpers ------------------------------ */
const fmt = (v) => (v == null ? "n/a" : Number.isInteger(v) ? v.toLocaleString() : Number(v).toFixed(1));
const stripEmoji = (s) => String(s).replace(/^[^\p{L}\p{N}]+/u, "");      // backend facts start with an emoji

function errorText(detail) {
  if (!detail) return "";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join(", ");   // FastAPI validation errors
  return String(detail);
}

/* every calendar day in the window (IST), so quiet days show as empty bars */
function windowDays(meta, perDay) {
  const generated = new Date(meta.generated_at).getTime();
  if (Number.isNaN(generated)) return Object.entries(perDay);
  const end = new Date(generated + IST_OFFSET_MS);
  const endUTC = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  const out = [];
  for (let i = meta.window_days - 1; i >= 0; i--) {
    const key = new Date(endUTC - i * 86400000).toISOString().slice(0, 10);
    out.push([key, perDay[key] || 0]);
  }
  return out;
}

const info = (key, fallback = {}) => CATEGORY[key] || { icon: FALLBACK_ICON, ...fallback };

/* a person: their GitHub photo, with a coloured initial tile underneath as the loading / fallback state */
const TILE_COLORS = ["tile-a", "tile-b", "tile-c", "tile-d", "tile-e"];
function Avatar({ user, size = 36 }) {
  const [brokenFor, setBrokenFor] = useState(null);       // remember WHICH user's photo failed
  const name = user || "?";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const showPhoto = !!user && brokenFor !== user;
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      <span className={`tile ${TILE_COLORS[h % TILE_COLORS.length]}`} style={{ fontSize: size * 0.42 }} aria-hidden="true">
        {name[0].toUpperCase()}
      </span>
      {showPhoto && (
        <img src={`https://github.com/${encodeURIComponent(user)}.png?size=${Math.max(64, size * 2)}`}
             alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBrokenFor(user)} />
      )}
    </span>
  );
}

function Section({ id, icon: Icon, title, what, children, className = "" }) {
  return (
    <section id={id} className={`card ${className}`}>
      <header className="card-head">
        <span className="chip-icon"><Icon size={20} strokeWidth={2.4} /></span>
        <div>
          <h2>{title}</h2>
          {what && <p className="what">{what}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

/* ------------------------------ sections ------------------------------ */
function Podium({ items, unit }) {
  if (!items?.length) return null;
  const order = [items[1], items[0], items[2]].filter(Boolean);            // 2nd, 1st, 3rd
  const height = { 1: 190, 2: 140, 3: 104 };
  return (
    <Section id="podium" icon={Trophy} title="High Scores" what="The top three by overall points. Merge PRs, review teammates, keep PRs small and reviews quick." className="podium-card">
      <div className="podium">
        {order.map((p) => {
          const tier = Math.min(p.rank, 3);
          return (
            <div key={p.user} className={`spot r${tier}`}>
              <div className="who">
                {p.rank === 1 ? <Crown className="crown" size={30} strokeWidth={2.4} /> : <span className="crown-gap" />}
                <Avatar user={p.user} size={p.rank === 1 ? 64 : 50} />
                <strong title={p.user}>{p.user}</strong>
                <span className="num">{fmt(p.value)} {unit}</span>
              </div>
              <div className="pillar" style={{ height: height[tier] }}>{p.rank}</div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function Awards({ awards }) {
  const list = Object.entries(awards || {});
  if (!list.length) return null;
  return (
    <Section id="awards" icon={Star} title="Achievements" what="One badge per category, held by whoever leads it right now. Ties share the badge.">
      <div className="awards">
        {list.map(([key, a]) => {
          const c = info(key, { title: a.title });
          const Icon = c.icon;
          return (
            <article className="award" key={key}>
              <span className="award-icon"><Icon size={22} strokeWidth={2.3} /></span>
              <h3>{c.title || a.title}</h3>
              <p className="what">{c.what}</p>
              <div className="holder">
                <b>{a.winners.join(", ")}</b>
                <span className="num">{fmt(a.value)} {a.unit}</span>
              </div>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

function Boards({ boards }) {
  const keys = Object.keys(boards);
  const [tab, setTab] = useState(keys[0]);
  const key = boards[tab] ? tab : keys[0];
  const board = boards[key];
  if (!board) return null;
  const c = info(key, { title: board.title });
  const Icon = c.icon;
  const ranking = board.ranking;
  const values = ranking.map((r) => r.value);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  // bar length: higher-is-better boards scale to the max; lower-is-better boards fill up for the best (smallest) value
  const pct = (v) => {
    if (max <= 0) return 4;
    const p = c.lowerBetter ? (min + 0.0001) / (v + 0.0001) : v / max;
    return Math.max(4, Math.min(100, p * 100));
  };
  return (
    <Section id="boards" icon={Activity} title="Leaderboards" what="Pick a category to see the full ranking.">
      <div className="tabs" role="tablist">
        {keys.map((k) => {
          const TabIcon = info(k).icon;
          return (
            <button key={k} role="tab" aria-selected={k === key} onClick={() => setTab(k)}>
              <TabIcon size={15} strokeWidth={2.4} /> {info(k, { title: boards[k].title }).title || boards[k].title}
            </button>
          );
        })}
      </div>

      <div className="explain">
        <Icon size={22} strokeWidth={2.3} />
        <div>
          <b>{c.title || board.title}</b>: {c.what}
          <small><Info size={12} strokeWidth={2.6} /> {c.how || `Measured in ${board.unit}.`}</small>
        </div>
      </div>

      {ranking.length === 0 ? <p className="empty">Nobody qualifies for this one yet.</p> : (
        <ol className="list">
          {ranking.map((r) => (
            <li key={r.user} className={`line ${r.rank === 1 ? "top" : ""}`}>
              <span className="rk num">{r.rank}</span>
              {r.pair
                ? <span className="pair"><Avatar user={r.pair[0]} size={30} /><Avatar user={r.pair[1]} size={30} /></span>
                : <Avatar user={r.user} size={30} />}
              <span className="nm">
                {r.user}
                {r.pair && <small>{r.pair[0]} gave {r.a_to_b}, {r.pair[1]} gave {r.b_to_a}</small>}
                <span className="bar"><i style={{ width: `${pct(r.value)}%` }} /></span>
              </span>
              <span className="val num">{fmt(r.value)}<small>{board.unit}</small></span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function Autopilot({ data }) {
  const CELLS = 20;
  const filled = Math.round((Math.min(data.percent, 100) / 100) * CELLS);
  return (
    <Section id="autopilot" icon={Bot} title="Autopilot" what="Share of merged PRs that only a bot approved and no human reviewed. Lower means more human eyes on the code.">
      <div className="meter-row">
        <div className="pct num">{fmt(data.percent)}%</div>
        <p>{data.count} of {data.total_merged} merged PRs could have shipped without a human review.</p>
      </div>
      <div className="meter" role="img" aria-label={`${fmt(data.percent)} percent autopilot`}>
        {Array.from({ length: CELLS }, (_, i) => <i key={i} className={i < filled ? "on" : ""} />)}
      </div>
      {data.prs.length > 0 && (
        <ul className="prs">
          {data.prs.slice(0, 6).map((p) => (
            <li key={p.number}><b>#{p.number}</b> by {p.author}, approved by {p.approved_by.join(", ")}</li>
          ))}
          {data.prs.length > 6 && <li>and {data.prs.length - 6} more</li>}
        </ul>
      )}
    </Section>
  );
}

function Team({ team, meta }) {
  const days = windowDays(meta, team.prs_per_day || {});
  const max = Math.max(1, ...days.map(([, n]) => n));
  const hrs = (v) => (v == null ? "n/a" : `${fmt(v)} h`);
  const stats = [
    [GitPullRequest, team.merged_prs, "PRs merged", "Total pull requests merged in this window."],
    [Clock, hrs(team.median_hrs_to_first_review), "to first review", "Typical wait between a PR opening and its first human review."],
    [Gamepad2, hrs(team.median_hrs_to_merge), "to merge", "Typical time from a PR opening to it being merged."],
    [FileDiff, fmt(team.lines.real), `real lines (${fmt(team.lines.raw)} raw)`, "Changed lines after ignoring lockfiles and generated code."],
  ];
  return (
    <Section id="team" icon={Users} title="Team Pace" what="How fast work moves from open to merged. Medians, so one slow PR doesn't skew it.">
      <div className="stats">
        {stats.map(([SIcon, value, label, tip]) => (
          <div className="stat" key={label} title={tip}>
            <SIcon size={16} strokeWidth={2.4} />
            <b className="num">{value}</b>
            <span>{label}</span>
            <small>{tip}</small>
          </div>
        ))}
      </div>
      <div className="goals">
        {Object.entries(team.goals).map(([k, ok]) => (
          <span key={k} className={`goal ${ok ? "met" : "miss"}`}>{ok ? "Goal met" : "Goal missed"}: {k.replace(/_/g, " ")}</span>
        ))}
      </div>
      {days.length > 0 && (
        <>
          <p className="chart-label">PRs merged per day</p>
          <div className="days-chart" role="img" aria-label="PRs merged per day">
            {days.map(([d, n]) => (
              <div key={d} className={n ? "" : "zero"} title={`${d}: ${n} merged`} style={{ height: n ? `${Math.max(8, (n / max) * 100)}%` : "4px" }} />
            ))}
          </div>
          <div className="axis"><span>{days[0][0]}</span><span>{days[days.length - 1][0]}</span></div>
        </>
      )}
      {team.warnings?.length > 0 && <p className="warn"><TriangleAlert size={15} /> {team.warnings.length} PR(s) have more than 100 files, so line counts are undercounted.</p>}
    </Section>
  );
}

function Extras({ data }) {
  const facts = data.fun_facts?.facts || [];
  const records = Object.entries(data.record_book?.records || {});
  const fans = data.biggest_fans?.fans || [];
  if (!facts.length && !records.length && !fans.length) return null;
  return (
    <Section id="extras" icon={Sparkles} title="Bonus Stage" what="Single-PR records, quick facts, and who cheers on whom.">
      {facts.length > 0 && (
        <ul className="facts">{facts.map((f) => <li key={f}><Sparkles size={14} strokeWidth={2.4} />{stripEmoji(f)}</li>)}</ul>
      )}
      {records.length > 0 && (
        <div className="records">
          {records.map(([key, r]) => {
            const meta = RECORD[key] || { icon: FALLBACK_ICON, what: "" };
            const RIcon = meta.icon;
            return (
              <div className="rec" key={key}>
                <span className="rec-title"><RIcon size={17} strokeWidth={2.4} />{r.title}</span>
                <p className="what">{meta.what}</p>
                <em className="num">{fmt(r.value)} {r.unit}</em>
                <span className="rec-who">PR #{r.pr} by {r.author}</span>
              </div>
            );
          })}
        </div>
      )}
      {fans.length > 0 && (
        <>
          <h3 className="mini-title">Biggest fans</h3>
          <p className="what">For each person, the teammate who reviews and comments on their PRs the most.</p>
          <ul className="fans">
            {fans.map((f) => (
              <li key={f.author}>
                <span className="pair"><Avatar user={f.fan} size={26} /><Avatar user={f.author} size={26} /></span>
                <span><b>{f.fan}</b> backs <b>{f.author}</b> ({f.feedback_given})</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

function Dashboard({ data }) {
  const points = data.leaderboards?.points;
  const rest = Object.fromEntries(Object.entries(data.leaderboards || {}).filter(([k]) => k !== "points"));
  const boards = points ? { points, ...rest } : rest;
  if (data.meta.merged_prs_analyzed === 0) {
    return <div className="card note"><b>No merged PRs in this window.</b> Try a longer range, or check the repo URL.</div>;
  }
  return (
    <div className="result">
      <Podium items={data.podium} unit={points?.unit || "pts"} />
      <Awards awards={data.awards} />
      <div className="row2">
        <Boards key={data.meta.generated_at} boards={boards} />
        <div className="stack">
          <Autopilot data={data.auto_approve} />
          <Team team={data.team} meta={data.meta} />
        </div>
      </div>
      <Extras data={data} />
    </div>
  );
}

/* ------------------------------ app ------------------------------ */
export default function App() {
  const [url, setUrl] = useState("https://github.com/flexprice/flexprice");
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => () => current.current?.abort(), []);                    // cancel in-flight request on unmount

  async function load(e) {
    e?.preventDefault();
    current.current?.abort();                                             // a newer search replaces an older one
    const ctrl = new AbortController();
    current.current = ctrl;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API}/leaderboard?${new URLSearchParams({ url: url.trim(), days })}`, { signal: ctrl.signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = errorText(body.detail);
        if (!msg && res.status >= 500) throw new Error("Can't reach the API. Start it with: uvicorn Backend.app:app --reload (from the repo root).");
        throw new Error(msg || `Request failed (${res.status}).`);
      }
      setData(body);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } catch (err) {
      if (err.name === "AbortError") return;
      setData(null);
      setError(err instanceof TypeError ? `Can't reach the API at ${API}. Start it with: uvicorn Backend.app:app --reload` : err.message);
    } finally {
      if (current.current === ctrl) setLoading(false);
    }
  }

  const go = (id) => (e) => {
    e.preventDefault();
    const el = id === "top" ? document.body : document.getElementById(id);
    (el || document.body).scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="app" id="top">
      <header className="nav">
        <a className="logo" href="#top" onClick={go("top")}><Gamepad2 size={22} strokeWidth={2.6} />REPORIP</a>
        <nav aria-label="Sections">
          <a href="#top" onClick={go("top")}>Home</a>
          <a href="#podium" onClick={go("podium")}>High scores</a>
          <a href="#awards" onClick={go("awards")}>Achievements</a>
          <a href="#boards" onClick={go("boards")}>Boards</a>
          <a href="#team" onClick={go("team")}>Team</a>
        </nav>
      </header>

      <section className={`hero ${data ? "compact" : ""}`}>
        <span className="sticker s1" aria-hidden="true"><Joystick size={30} strokeWidth={2.4} /></span>
        <span className="sticker s2" aria-hidden="true"><Trophy size={28} strokeWidth={2.4} /></span>
        <span className="sticker s3" aria-hidden="true"><Star size={24} strokeWidth={2.4} /></span>
        <span className="sticker s4" aria-hidden="true"><GitPullRequest size={26} strokeWidth={2.4} /></span>

        <div className="hero-inner">
          <p className="kicker">Pull request high scores</p>
          <h1 className="pixel-title" aria-label="PR Arcade"><span>PR</span><span>ARCADE</span></h1>
          <p className="lede">See who ships, who reviews, and who keeps your team moving. Paste a GitHub repo, pick a time range, and watch the scores roll in.</p>

          <form className="form" onSubmit={load}>
            <label className="field">
              <Link2 size={18} strokeWidth={2.4} aria-hidden="true" />
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo"
                     aria-label="GitHub repository URL" spellCheck={false} required />
            </label>
            <div className="days" role="group" aria-label="Days to look back">
              {DAY_CHOICES.map((d) => (
                <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)}>{d}d</button>
              ))}
            </div>
            <button className="start" disabled={loading}><Play size={15} strokeWidth={3} fill="currentColor" />{loading ? "LOADING..." : "PRESS START"}</button>
          </form>
        </div>
      </section>

      <main className="results" ref={resultsRef}>
        {error && <div className="card note err" role="alert"><TriangleAlert size={20} /><div><b>Game over.</b> Couldn't load this repo. {error}</div></div>}
        {loading && (
          <div className="loading" role="status" aria-live="polite">
            <div className="blocks" aria-hidden="true"><i /><i /><i /><i /><i /></div>
            <p>Reading pull requests... big repos take a few seconds.</p>
          </div>
        )}
        {!loading && !error && !data && (
          <div className="card note"><Info size={20} /><div><b>Insert coin.</b> Pick a repo and a time range, then press start. Longer ranges take a few seconds more.</div></div>
        )}
        {!loading && data && <Dashboard data={data} />}
        {!loading && data && (
          <p className="foot">
            {data.meta.merged_prs_analyzed} merged PRs from the last {data.meta.window_days} days. Updated {new Date(data.meta.generated_at).toLocaleString()}.
          </p>
        )}
      </main>
    </div>
  );
}