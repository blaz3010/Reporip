/*
  App.jsx - PR Arena dashboard.
  Dev: backend on :8000, `npm run dev`. Requests go to /api/... (Vite proxy), or set VITE_API_URL.
  Pages: Rankings (top three, league table, best code, boards), Trophies, Team insights, Playbook.
  Styling lives only in Arena.css.
*/
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowUpRight, BarChart3, BookOpen, Check, Clock, Compass, Download, FileDiff, GitPullRequest, Link2, Maximize2, Minimize2, Moon, Play, RotateCcw, Search, SlidersHorizontal, Sparkles, Sun, TriangleAlert, Trophy, Users, X, Bot } from "lucide-react";
import "./Arena.css";
import "./Premium.css";
import Workspace, { ActivityFeed, FlowInsights, HistoryTrend, TeamPulse, WeeklyBrief } from "./Workspace";
import { Studio, Story } from "./Studio";
import { defaultConfig, readConfig, rescore, saveConfig, themes } from "./scoringConfig";
import { downloadReport } from "./report";

const API = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
const DAY_CHOICES = [7, 14, 30, 60, 90];
const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const BASE_RULES = ["merged_pr", "review_given"];          // volume, not habits: left out of strengths

const fmt = (v) => (v == null ? "n/a" : Number.isInteger(v) ? v.toLocaleString() : Number(v).toFixed(1));
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${Math.abs(n)}` : "0");
const photo = (u) => `https://github.com/${encodeURIComponent(u)}.png?size=128`;
const plural = (n, w) => `${n} ${n === 1 ? w : w === "person" ? "people" : `${w}s`}`;

function repoInfo(url) {
  const m = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(url || "");
  return m ? { slug: `${m[1]}/${m[2]}`, web: `https://github.com/${m[1]}/${m[2]}` } : { slug: url || "", web: "" };
}

/* award key -> [trophy group, what it means] */
const META = {
  ship_it: ["shipping", "Most PRs merged"], commit_machine: ["shipping", "Most commits shipped"],
  fast_lane: ["shipping", "Quickest median open-to-merge"], streak_keeper: ["shipping", "Longest run of working days with a merge"],
  tiny_but_mighty: ["code", "Most tiny PRs"], small_pr_champion: ["code", "Smallest average PR"],
  clean_code: ["code", "Fewest review comments per 100 lines"],
  review_ranger: ["reviews", "Most PRs reviewed"], thoughtful_reviewer: ["reviews", "Most inline comments written"],
  speed_demon: ["reviews", "Fastest median first review"], ghostbuster: ["reviews", "Reviewed PRs left waiting 24h+"],
  dynamic_duo: ["reviews", "Pair trading the most feedback"],
  night_owl: ["quirks", "Most late-night merges"], early_bird: ["quirks", "Most early-morning merges"],
  friday_daredevil: ["quirks", "Most Friday-afternoon merges"], bot_whisperer: ["quirks", "Most bot-approved PRs"],
};
const GROUPS = [["all", "All"], ["shipping", "Shipping"], ["reviews", "Reviews"], ["code", "Code quality"], ["quirks", "Quirks"], ["watch", "Focus areas"]];
const LOWER_BETTER = ["speed_demon", "small_pr_champion", "fast_lane", "clean_code"];

/* "who writes the best code": average rank percentile across the code-quality boards */
const CODE_BOARDS = [["clean_code", "comments per 100 lines"], ["small_pr_champion", "avg lines per PR"], ["tiny_but_mighty", "tiny PRs"]];
function bestCode(lb) {
  const s = {};
  CODE_BOARDS.forEach(([k]) => {
    const r = lb[k]?.ranking || [];
    r.forEach((x, i) => {
      s[x.user] ||= { pts: 0, det: {} };
      s[x.user].pts += 1 - i / r.length;
      s[x.user].det[k] = x.value;
    });
  });
  return Object.entries(s)
    .map(([user, v]) => ({ user, score: Math.round((100 * v.pts) / CODE_BOARDS.length), det: v.det }))
    .sort((a, b) => b.score - a.score || a.user.localeCompare(b.user));
}

function buildTrophies(data) {
  const by = {};
  const add = (u, t) => u && (by[u] ||= []).push(t);
  const mvp = data.podium?.[0];
  if (mvp) add(mvp.user, { emoji: "👑", title: "MVP", value: `${fmt(mvp.value)} pts`, what: "Most points this period", group: "fame" });
  Object.entries(data.awards || {}).forEach(([k, a]) =>
    a.winners.forEach((u) => add(u, { emoji: a.emoji, title: a.title, value: `${fmt(a.value)} ${a.unit}`,
      what: META[k]?.[1] || "", group: META[k]?.[0] || "quirks" })));
  Object.values(data.record_book?.records || {}).forEach((r) =>
    add(r.author, { emoji: r.emoji, title: r.title, value: `${fmt(r.value)} ${r.unit}`, what: `PR #${r.pr}: ${r.pr_title}`, group: "quirks" }));

  const bd = data.leaderboards?.points?.breakdown || {};
  const pro = Object.entries(bd).filter(([, v]) => v.pr_count >= 3)
    .sort((a, b) => b[1].clean_rate - a[1].clean_rate || b[1].pr_count - a[1].pr_count)[0];
  if (pro && pro[1].clean_rate > 0) add(pro[0], { emoji: "✅", title: "Practice Pro", value: `${pro[1].clean_rate}% clean PRs`, what: "Highest share of PRs with no bad habits", group: "code" });
  const grow = Object.entries(bd).map(([u, v]) => [u, v.lost]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0];
  if (grow) add(grow[0], { emoji: "🌱", title: "Most to improve", value: `${grow[1]} pts lost`, what: "Biggest gap between good and bad habits", group: "watch" });
  const auto = Object.entries(data.auto_approve?.by_author || {}).sort((a, b) => b[1] - a[1])[0];
  if (auto) add(auto[0], { emoji: "🤖", title: "Autopilot Rider", value: `${auto[1]} PRs`, what: "Most merges with no human review", group: "watch" });
  return Object.entries(by).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
}

/* team-wide totals per rule, used by the Team habits panel */
function habitTotals(breakdown) {
  const t = {};
  Object.entries(breakdown || {}).forEach(([user, v]) =>
    Object.entries(v.rules).forEach(([id, h]) => {
      const x = (t[id] ||= { id, count: 0, points: 0, people: new Set() });
      x.count += h.count; x.points += h.points; x.people.add(user);
    }));
  const all = Object.values(t);
  return {
    strengths: all.filter((x) => x.points > 0 && !BASE_RULES.includes(x.id)).sort((a, b) => b.points - a.points),
    focus: all.filter((x) => x.points < 0).sort((a, b) => a.points - b.points),
  };
}

function windowDays(meta, perDay) {
  const t = new Date(meta.generated_at).getTime();
  if (Number.isNaN(t)) return Object.entries(perDay);
  const e = new Date(t + IST_OFFSET_MS);
  const end = Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate());
  return Array.from({ length: meta.window_days }, (_, i) => {
    const k = new Date(end - (meta.window_days - 1 - i) * 86400000).toISOString().slice(0, 10);
    return [k, perDay[k] || 0];
  });
}

/* ------------------------------ small pieces ------------------------------ */
const TILES = ["a", "b", "c", "d", "e"];
function Avatar({ user, size = 40, ring = "" }) {
  const [broken, setBroken] = useState(null);
  const name = user || "?";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span className={`avatar ${ring}`} style={{ width: size, height: size }}>
      <span className={`tile t-${TILES[h % 5]}`} style={{ fontSize: size * 0.42 }}>{name[0].toUpperCase()}</span>
      {user && broken !== user && <img src={photo(user)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(user)} />}
    </span>
  );
}

/* waits for the podium photos so the pillars rise with faces already loaded */
function usePhotosReady(users) {
  const [readyKey, setReadyKey] = useState(null);
  const key = users.join("|");
  useEffect(() => {
    const names = key.split("|").filter(Boolean);
    let left = names.length, closed = false;
    const finish = () => !closed && setReadyKey(key);
    const timer = setTimeout(finish, 1000);
    names.forEach((u) => {
      const img = new Image();
      img.onload = img.onerror = () => --left <= 0 && finish();
      img.src = photo(u);
    });
    return () => { closed = true; clearTimeout(timer); };
  }, [key]);
  return !key || readyKey === key;
}

function PrLinks({ numbers, web }) {
  return (
    <span className="prs">
      {numbers.map((n) => web
        ? <a key={n} href={`${web}/pull/${n}`} target="_blank" rel="noreferrer">#{n}</a>
        : <span key={n}>#{n}</span>)}
    </span>
  );
}

/* ------------------------------ rankings ------------------------------ */
function Podium({ items, breakdown }) {
  const ready = usePhotosReady(items.map((i) => i.user));
  if (!items.length) return null;
  const heights = [170, 124, 92];
  const order = [1, 0, 2].filter((i) => items[i]);                 // 2nd, 1st, 3rd
  return (
    <section className="panel podium-panel">
      <h2>Top three</h2>
      <p className="sub">Ranked by overall points: shipping, reviewing and following good practices.</p>
      <div className={`podium ${ready ? "up" : ""}`}>
        {order.map((i) => {
          const p = items[i], e = breakdown?.[p.user];
          return (
            <div key={p.user} className={`spot place-${i + 1}`} style={{ "--h": `${heights[i]}px`, "--d": `${(2 - i) * 0.25}s` }}>
              <div className="who">
                <Avatar user={p.user} size={i === 0 ? 76 : 60} ring={`ring-${i + 1}`} />
                <strong>{p.user}</strong>
                <span className="pts">{fmt(p.value)} pts</span>
                {e?.clean_rate != null && <span className="pill good">{e.clean_rate}% clean PRs</span>}
              </div>
              <div className="pillar"><span>{p.rank}</span></div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function LeagueTable({ board, onPick }) {
  const rows = board.ranking, bd = board.breakdown || {};
  const maxTotal = Math.max(1, ...rows.map((r) => (bd[r.user]?.earned || 0) + (bd[r.user]?.lost || 0)));
  return (
    <section className="panel league">
      <div className="panel-head">
        <div>
          <h2>League table</h2>
          <p className="sub">Select a person to see which habits earned and cost them points.</p>
        </div>
        <div className="legend"><span><i className="g" />Earned</span><span><i className="l" />Lost</span></div>
      </div>
      <div className="lt-cols" aria-hidden="true"><span>Player</span><span>Earned and lost</span><span>Clean PRs</span><span>Score</span></div>
      <ol className="lt">
        {rows.map((r) => {
          const e = bd[r.user], total = e ? e.earned + e.lost : 0;
          return (
            <li key={r.user}>
              <button className={`lt-row ${r.rank === 1 ? "first" : ""}`} onClick={() => onPick(r.user)}
                aria-label={`${r.user}, rank ${r.rank}, ${r.value} points. Open details`}>
                <span className="lt-rank">{r.rank}</span>
                <Avatar user={r.user} size={34} />
                <span className="lt-name"><b>{r.user}</b><small>{e?.pr_count ? `${plural(e.pr_count, "PR")} merged` : "Reviewer"}</small></span>
                <span className="lt-mix" title={e ? `${e.earned} earned, ${e.lost} lost` : ""}>
                  <span className="lt-track" style={{ width: `${Math.max(8, (total / maxTotal) * 100)}%` }}>
                    <i className="g" style={{ flexGrow: e?.earned || 0 }} />
                    {e?.lost > 0 && <i className="l" style={{ flexGrow: e.lost }} />}
                  </span>
                </span>
                <span className="lt-clean">{e?.clean_rate != null ? `${e.clean_rate}%` : "\u2013"}</span>
                <span className={`lt-score ${r.value < 0 ? "neg" : ""}`}>{signed(r.value) === "0" ? "0" : fmt(r.value).replace("-", "\u2212")}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function PlayerCard({ user, entry, rank, rules, web, onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  const hits = Object.entries(entry.rules).map(([id, h]) => ({ id, ...h, rule: rules[id] }));
  const good = hits.filter((h) => h.points > 0).sort((a, b) => b.points - a.points);
  const fix = hits.filter((h) => h.points < 0).sort((a, b) => a.points - b.points);
  const rate = entry.clean_rate;
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${user} details`}>
        <button ref={closeRef} className="icon-btn close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        <header className="pc-head">
          <Avatar user={user} size={64} ring={rank === 1 ? "ring-1" : ""} />
          <div>
            <h3>{user}</h3>
            <p>Rank {rank} of this window</p>
          </div>
        </header>

        <div className="pc-stats">
          <div><b className={entry.score < 0 ? "neg" : ""}>{fmt(entry.score).replace("-", "\u2212")}</b><span>net points</span></div>
          <div><b className="good-text">{signed(entry.earned)}</b><span>earned</span></div>
          <div><b className="warn-text">{entry.lost ? `\u2212${entry.lost}` : "0"}</b><span>lost</span></div>
          {rate != null && (
            <div className="pc-ring" style={{ "--p": rate }} role="img" aria-label={`${rate}% of PRs followed every practice`}>
              <div><b>{rate}%</b><span>clean PRs</span></div>
            </div>
          )}
        </div>

        <section className="pc-sec">
          <h4>Worth fixing</h4>
          {fix.length === 0 ? <p className="clean-note">No bad habits flagged. Every PR followed the playbook.</p> : (
            <ul className="habits">
              {fix.map((h) => (
                <li key={h.id} className="fix">
                  <span className="mark" aria-hidden="true">!</span>
                  <div>
                    <b>{h.rule?.label || h.id}</b>
                    {h.rule?.why && <small>{h.rule.why}</small>}
                    <PrLinks numbers={h.prs || []} web={web} />
                  </div>
                  <span className="delta">{signed(h.points)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="pc-sec">
          <h4>Good habits</h4>
          {good.length === 0 ? <p className="empty">Nothing earned yet in this window.</p> : (
            <ul className="habits">
              {good.map((h) => (
                <li key={h.id} className="good">
                  <span className="mark"><Check size={14} /></span>
                  <div>
                    <b>{h.rule?.label || h.id}</b>
                    <small>{plural(h.count, "time")}</small>
                  </div>
                  <span className="delta">{signed(h.points)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

      </aside>
    </div>
  );
}

function BestCode({ rows }) {
  if (!rows.length) return null;
  return (
    <section className="panel">
      <h2>Who writes the best code</h2>
      <p className="sub">A blend of three signals: fewer review comments per 100 lines, smaller PRs, more tiny PRs. Only reviewed PRs count.</p>
      <ol className="code-list">
        {rows.slice(0, 8).map((r, i) => (
          <li key={r.user} className={i === 0 ? "first" : ""}>
            <span className="rk">{i + 1}</span>
            <Avatar user={r.user} size={34} ring={i === 0 ? "ring-1" : ""} />
            <div className="grow">
              <b>{r.user}</b>
              <small className="detail">
                {CODE_BOARDS.filter(([k]) => r.det[k] != null).map(([k, l]) => <span key={k}>{fmt(r.det[k])} {l}</span>)}
              </small>
              <span className="bar"><i style={{ width: `${Math.max(r.score, 3)}%` }} /></span>
            </div>
            <span className="score">{r.score}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Boards({ boards }) {
  const keys = Object.keys(boards);
  const [tab, setTab] = useState(keys[0]);
  const key = boards[tab] ? tab : keys[0];
  const board = boards[key];
  if (!board) return null;
  const lower = LOWER_BETTER.includes(key);
  const vals = board.ranking.map((r) => r.value), max = Math.max(...vals, 0), min = Math.min(...vals, 0);
  const pct = (v) => Math.max(4, Math.min(100, (max <= 0 ? 0.04 : lower ? (min + 1e-4) / (v + 1e-4) : v / max) * 100));
  return (
    <section className="panel">
      <h2>More leaderboards</h2>
      <div className="chips scroll" role="tablist">
        {keys.map((k) => (
          <button key={k} role="tab" aria-selected={k === key} onClick={() => setTab(k)}>{boards[k].emoji} {boards[k].title}</button>
        ))}
      </div>
      <p className="sub">Measured in {board.unit}{lower ? " (lower is better)" : ""}.</p>
      {board.ranking.length === 0 ? <p className="empty">Nobody qualifies for this one yet.</p> : (
        <ol className="rank-list">
          {board.ranking.map((r) => (
            <li key={r.user} className={r.rank === 1 ? "first" : ""}>
              <span className="rk">{r.rank}</span>
              {r.pair ? <span className="pair"><Avatar user={r.pair[0]} size={30} /><Avatar user={r.pair[1]} size={30} /></span> : <Avatar user={r.user} size={32} />}
              <div className="grow">
                <b>{r.user}</b>
                {r.pair && <small>{r.pair[0]} gave {r.a_to_b}, {r.pair[1]} gave {r.b_to_a}</small>}
                <span className="bar"><i style={{ width: `${pct(r.value)}%` }} /></span>
              </div>
              <span className="val">{fmt(r.value)}<small>{board.unit}</small></span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Rankings({ data }) {
  const lb = data.leaderboards || {};
  const points = lb.points;
  const rest = Object.fromEntries(Object.entries(lb).filter(([k]) => k !== "points"));
  const code = useMemo(() => bestCode(data.leaderboards || {}), [data]);
  const rules = useMemo(() => Object.fromEntries((data.scoring_rules || []).map((r) => [r.id, r])), [data]);
  const [picked, setPicked] = useState(null);
  const web = repoInfo(data.meta.repo).web;
  const entry = picked && points?.breakdown?.[picked];
  const rank = picked && points?.ranking.find((r) => r.user === picked)?.rank;
  return (
    <>
      <Podium items={data.podium || []} breakdown={points?.breakdown} />
      {points && <LeagueTable board={points} onPick={setPicked} />}
      <div className="grid2">
        <BestCode rows={code} />
        <Boards key={data.meta.generated_at} boards={rest} />
      </div>
      {entry && <PlayerCard user={picked} entry={entry} rank={rank} rules={rules} web={web} onClose={() => setPicked(null)} />}
    </>
  );
}

/* ------------------------------ trophies ------------------------------ */
function Trophies({ data }) {
  const all = useMemo(() => buildTrophies(data), [data]);
  const [group, setGroup] = useState("all");
  const count = (g) => all.reduce((n, [, ts]) => n + ts.filter((t) => g === "all" || t.group === g).length, 0);
  const cards = all.map(([u, ts]) => [u, ts.filter((t) => group === "all" || t.group === group)]).filter(([, ts]) => ts.length);
  return (
    <>
      <div className="cabinet-head">
        <div><h2>Trophy cabinet</h2><p className="sub">Who earned each award in this window.</p></div>
        <div className="chips filter" role="tablist">
          {GROUPS.map(([g, label]) => (
            <button key={g} role="tab" aria-selected={g === group} onClick={() => setGroup(g)}>{label} <em>{count(g)}</em></button>
          ))}
        </div>
      </div>
      {cards.length === 0 && <p className="empty">No trophies in this category yet.</p>}
      <div className="cabinet">
        {cards.map(([user, ts], i) => (
          <article key={user} className={`trophy-card ${i === 0 && group === "all" ? "big" : ""}`}>
            <header>
              <Avatar user={user} size={52} ring={i === 0 ? "ring-1" : ""} />
              <h3>{user}</h3>
              <span className="count"><Trophy size={15} /> {ts.length}</span>
            </header>
            <ul>
              {ts.map((t) => (
                <li key={t.title + t.what}>
                  <span className="em">{t.emoji}</span>
                  <div><b className={t.group}>{t.title}</b> <span className="v">{t.value}</span><small>{t.what}</small></div>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </>
  );
}

/* ------------------------------ team insights ------------------------------ */
function TeamHabits({ data }) {
  const rules = useMemo(() => Object.fromEntries((data.scoring_rules || []).map((r) => [r.id, r])), [data]);
  const { strengths, focus } = useMemo(() => habitTotals(data.leaderboards?.points?.breakdown), [data]);
  const maxG = Math.max(1, ...strengths.map((x) => x.points)), maxF = Math.max(1, ...focus.map((x) => -x.points));
  return (
    <section className="panel wide">
      <h2>Team habits</h2>
      <p className="sub">What the team does well, and the practices costing the most points. This is about habits, not people.</p>
      <div className="habit-cols">
        <div>
          <h4>Going well</h4>
          {strengths.length === 0 ? <p className="empty">No good habits recorded yet.</p> : (
            <ul className="hbars good">{strengths.slice(0, 6).map((x) => (
              <li key={x.id}><div><b>{rules[x.id]?.label || x.id}</b><small>{plural(x.people.size, "person")}, {plural(x.count, "PR")}</small></div>
                <span className="track"><i style={{ width: `${(x.points / maxG) * 100}%` }} /></span><em>{signed(x.points)}</em></li>))}
            </ul>
          )}
        </div>
        <div>
          <h4>Worth fixing</h4>
          {focus.length === 0 ? <p className="clean-note">Nothing flagged. Every merged PR followed the playbook.</p> : (
            <ul className="hbars fix">{focus.slice(0, 6).map((x) => (
              <li key={x.id}><div><b>{rules[x.id]?.label || x.id}</b><small>{plural(x.people.size, "person")}, {plural(x.count, "time")}</small></div>
                <span className="track"><i style={{ width: `${(-x.points / maxF) * 100}%` }} /></span><em>{signed(x.points)}</em></li>))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function Insights({ data }) {
  const [widgets, setWidgets] = useState(() => {
    try { return { habits: true, pulse: true, flow: true, feed: true, history: true, brief: true, pace: true, autopilot: true, records: true, ...JSON.parse(localStorage.getItem("pr-arena-widgets") || "{}") }; }
    catch { return { habits: true, pulse: true, flow: true, feed: true, history: true, brief: true, pace: true, autopilot: true, records: true }; }
  });
  function toggleWidget(id) {
    const next = { ...widgets, [id]: !widgets[id] };
    setWidgets(next);
    try { localStorage.setItem("pr-arena-widgets", JSON.stringify(next)); } catch { /* Storage is optional. */ }
  }
  const { team, meta, auto_approve: auto } = data;
  const days = windowDays(meta, team.prs_per_day || {});
  const max = Math.max(1, ...days.map(([, n]) => n));
  const hrs = (v) => (v == null ? "n/a" : `${fmt(v)} h`);
  const stats = [
    [GitPullRequest, team.merged_prs, "PRs merged"], [Clock, hrs(team.median_hrs_to_first_review), "median to first review"],
    [Activity, hrs(team.median_hrs_to_merge), "median to merge"], [FileDiff, fmt(team.lines.real), `real lines (${fmt(team.lines.raw)} raw)`],
  ];
  const records = Object.values(data.record_book?.records || {});
  const filled = Math.round((Math.min(auto.percent, 100) / 100) * 20);
  return (
    <>
      <details className="widget-settings"><summary>Customize dashboard</summary><div>
        {[["habits","Team habits"],["pulse","Activity pulse"],["flow","Review bottlenecks"],["feed","Activity feed"],["history","Historical trends"],["brief","Weekly brief"],["pace","Team pace"],["autopilot","Autopilot"],["records","Records"]].map(([id,label]) =>
          <label key={id}><input type="checkbox" checked={!!widgets[id]} onChange={() => toggleWidget(id)}/> {label}</label>)}
      </div></details>
      {widgets.habits && <TeamHabits data={data} />}
      {widgets.pulse && <TeamPulse data={data} />}
      {widgets.flow && <FlowInsights data={data} />}
      {widgets.feed && <ActivityFeed data={data} api={API} />}
      {widgets.history && <HistoryTrend data={data} />}
      {widgets.brief && <WeeklyBrief data={data} />}
      <div className="grid2">
        {widgets.pace && <section className="panel">
          <h2>Team pace</h2>
          <div className="stats">{stats.map(([I, v, l]) => <div key={l}><I size={16} /><b>{v}</b><span>{l}</span></div>)}</div>
          <div className="goals">{Object.entries(team.goals).map(([k, ok]) =>
            <span key={k} className={`goal ${ok ? "met" : "miss"}`}>{ok ? "Goal met" : "Goal missed"}: {k.replace(/_/g, " ")}</span>)}</div>
          <p className="sub">PRs merged per day</p>
          <div className="days-chart">{days.map(([d, n]) =>
            <div key={d} title={`${d}: ${n} merged`} className={n ? "" : "zero"} style={{ height: n ? `${Math.max(8, (n / max) * 100)}%` : 4 }} />)}</div>
          <div className="axis"><span>{days[0]?.[0]}</span><span>{days[days.length - 1]?.[0]}</span></div>
          {team.warnings?.length > 0 && <p className="warn"><TriangleAlert size={15} /> {team.warnings.length} PR(s) have 100+ files, so line counts are undercounted.</p>}
        </section>}
        {widgets.autopilot && <section className="panel">
          <h2><Bot size={20} /> Autopilot</h2>
          <p className="sub">Merged PRs that only a bot approved. Lower means more human eyes on the code.</p>
          <div className="meter-row"><b>{fmt(auto.percent)}%</b><span>{auto.count} of {auto.total_merged} merged PRs</span></div>
          <div className="meter">{Array.from({ length: 20 }, (_, i) => <i key={i} className={i < filled ? "on" : ""} />)}</div>
          <ul className="plain">{auto.prs.slice(0, 5).map((p) => <li key={p.number}><b>#{p.number}</b> by {p.author}, approved by {p.approved_by.join(", ")}</li>)}
            {auto.prs.length > 5 && <li>and {auto.prs.length - 5} more</li>}</ul>
        </section>}
        {widgets.records && <section className="panel wide-in">
          <h2>Records and facts</h2>
          <ul className="plain">{(data.fun_facts?.facts || []).map((f) => <li key={f}>{f}</li>)}</ul>
          <div className="records">{records.map((r) => (
            <div key={r.title}><span>{r.emoji} {r.title}</span><b>{fmt(r.value)} {r.unit}</b><small>PR #{r.pr} by {r.author}</small></div>))}</div>
          {(data.biggest_fans?.fans || []).length > 0 && <>
            <p className="sub">Biggest fans: who cheers on whom most.</p>
            <ul className="fans">{data.biggest_fans.fans.map((f) => (
              <li key={f.author}><Avatar user={f.fan} size={24} /><Avatar user={f.author} size={24} /><span><b>{f.fan}</b> backs <b>{f.author}</b> ({f.feedback_given})</span></li>))}</ul></>}
        </section>}
      </div>
    </>
  );
}

/* ------------------------------ playbook ------------------------------ */
function RuleList({ rules }) {
  return (
    <ul className="playbook-list">
      {rules.map((r) => (
        <li key={r.id} className={r.points > 0 ? "good" : "fix"}>
          <span className="delta">{signed(r.points)}</span>
          <div><b>{r.label}</b><small>{r.why}</small></div>
        </li>
      ))}
    </ul>
  );
}

function Playbook({ data }) {
  const rules = data.scoring_rules || [];
  const pick = (kind, side) => rules.filter((r) => r.kind === kind && r.side === side);
  return (
    <>
      <div className="cabinet-head">
        <div>
          <h2>Playbook</h2>
          <p className="sub">Every point on the league table comes from one of these habits. Check them before you ask for a review.</p>
        </div>
      </div>
      <div className="grid2">
        <section className="panel">
          <h2><span className="dot good" /> Habits that earn points</h2>
          <h4>When you open a PR</h4>
          <RuleList rules={pick("reward", "author")} />
          <h4>When you review</h4>
          <RuleList rules={pick("reward", "reviewer")} />
        </section>
        <section className="panel">
          <h2><span className="dot fix" /> Habits that cost points</h2>
          <h4>When you open a PR</h4>
          <RuleList rules={pick("penalty", "author")} />
          <h4>When you review</h4>
          <RuleList rules={pick("penalty", "reviewer")} />
        </section>
      </div>
    </>
  );
}

/* ------------------------------ app ------------------------------ */
const PAGES = [["rankings", "Rankings"], ["trophies", "Trophies"], ["insights", "Team insights"], ["explore", "Explore"], ["playbook", "Playbook"], ["studio", "Customize"]];
const PAGE_ICONS = { rankings: BarChart3, trophies: Trophy, insights: Users, explore: Compass, playbook: BookOpen, studio: SlidersHorizontal };

function CommandPalette({ data, onPage, onProfile, onClose }) {
  const [query, setQuery] = useState("");
  const input = useRef(null);
  useEffect(() => {
    input.current?.focus();
    const handle = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [onClose]);
  const commands = [...PAGES.map(([id,label]) => ({ label, action: () => onPage(id), icon: PAGE_ICONS[id] })),
    ...(data?.leaderboards?.points?.ranking || []).map(r => ({ label: `Profile: ${r.user}`, action: () => onProfile(r.user), icon: Users }))];
  const matches = commands.filter(c => c.label.toLowerCase().includes(query.toLowerCase())).slice(0, 12);
  return <div className="command-scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <section className="command-box" role="dialog" aria-modal="true" aria-label="Search workspace">
      <div className="command-input"><Search size={19}/><input ref={input} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search pages or contributors…" onKeyDown={e => { if (e.key === "Enter" && matches[0]) matches[0].action(); }}/><button onClick={onClose} aria-label="Close search"><X size={17}/></button></div>
      <div className="command-results">{matches.map(({label,action,icon: Icon}) => <button key={label} onClick={action}><Icon size={16}/>{label}</button>)}{!matches.length && <p>No matches.</p>}</div>
      <small>Enter to open · Esc to close</small>
    </section>
  </div>;
}

function ArenaArtwork() {
  return (
    <div className="arena-art" aria-hidden="true">
      <svg viewBox="0 0 360 200" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="art-bar" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#A9A3FF"/><stop offset="1" stopColor="#6960EA"/></linearGradient>
          <linearGradient id="art-mid" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#D0CCFF"/><stop offset="1" stopColor="#8C80FF"/></linearGradient>
        </defs>
        <g stroke="#A5A0FF" strokeOpacity=".25" strokeWidth="1">
          <ellipse cx="192" cy="106" rx="157" ry="63" transform="rotate(-12 192 106)"/>
          <ellipse cx="192" cy="106" rx="131" ry="49" transform="rotate(-12 192 106)"/>
          <path d="M32 159H339M48 173H326M62 187H308"/>
        </g>
        <g transform="translate(83 81)"><path d="M0 22L48 11L68 20L20 32Z" fill="#B9B3FF"/><path d="M20 32L68 20V76L20 88Z" fill="url(#art-bar)"/><path d="M0 22L20 32V88L0 77Z" fill="#554ABF"/></g>
        <g transform="translate(145 27)"><path d="M0 22L49 11L69 20L20 32Z" fill="#E0DDFF"/><path d="M20 32L69 20V128L20 140Z" fill="url(#art-mid)"/><path d="M0 22L20 32V140L0 129Z" fill="#6355D6"/></g>
        <g transform="translate(208 66)"><path d="M0 22L48 11L68 20L20 32Z" fill="#C7C2FF"/><path d="M20 32L68 20V89L20 101Z" fill="url(#art-bar)"/><path d="M0 22L20 32V101L0 90Z" fill="#554ABF"/></g>
        <g fill="#D8D4FF"><circle cx="66" cy="65" r="3"/><circle cx="296" cy="49" r="3"/><path d="M280 89h12m-6-6v12M106 39h10m-5-5v10" stroke="#D8D4FF" strokeWidth="2" strokeLinecap="round"/></g>
      </svg>
    </div>
  );
}

function ResultScene({ children }) {
  const scene = useRef(null);

  useLayoutEffect(() => {
    const root = scene.current;
    if (!root || !window.IntersectionObserver || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.dataset.motion = "enter";
        observer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -24px 0px", threshold: 0.05 });
    const panels = [...root.querySelectorAll(".panel, .trophy-card")];
    panels.forEach((panel, index) => {
      const rect = panel.getBoundingClientRect();
      if (rect.top < window.innerHeight - 24 && rect.bottom > 0) {
        panel.style.setProperty("--scene-delay", `${Math.min(index, 3) * 110}ms`);
        panel.dataset.motion = "enter";
      } else if (rect.top >= window.innerHeight - 24) {
        panel.dataset.motion = "waiting";
        observer.observe(panel);
      }
    });
    return () => {
      observer.disconnect();
      panels.forEach((panel) => {
        delete panel.dataset.motion;
        panel.style.removeProperty("--scene-delay");
      });
    };
  }, []);

  return <div ref={scene} className="result-scene">{children}</div>;
}

export default function App() {
  const [url, setUrl] = useState("");
  const [days, setDays] = useState(30);
  const [page, setPage] = useState("rankings");
  const [baseData, setData] = useState(null);
  const [config, setConfig] = useState(defaultConfig());
  const data = useMemo(() => rescore(baseData,config), [baseData,config]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [story, setStory] = useState(false);
  const closeStory = useCallback(() => setStory(false), []);
  const [sceneVersion, setSceneVersion] = useState(0);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("pr-arena-theme") || "light"; } catch { return "light"; } });
  const [presenting, setPresenting] = useState(false);
  const [palette, setPalette] = useState(false);
  const [workspaceTarget, setWorkspaceTarget] = useState({});
  const current = useRef(null);
  const resultsRef = useRef(null);
  const storyWasOpen = useRef(false);
  useEffect(() => () => current.current?.abort(), []);
  useLayoutEffect(() => {
    if (story) { storyWasOpen.current = true; return; }
    if (!storyWasOpen.current || !resultsRef.current) return;
    storyWasOpen.current = false;
    const target = resultsRef.current;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  }, [story]);
  useEffect(() => {
    try { localStorage.setItem("pr-arena-theme", theme); } catch { /* Storage may be unavailable. */ }
  }, [theme]);
  useEffect(() => {
    const handle = e => {
      if (story) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(v => !v); }
      if (e.key === "Escape") setPresenting(false);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [story]);
  function openPage(id) { setPage(id); setPalette(false); }
  function openProfile(user) { setWorkspaceTarget({ user, stamp: Date.now() }); openPage("explore"); }
  function changeConfig(next) {
    setConfig(next);
    if (baseData) saveConfig(baseData.meta.repo,next);
  }

  async function load(e) {
    e?.preventDefault();
    current.current?.abort();
    const ctrl = new AbortController();
    current.current = ctrl;
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API}/leaderboard?${new URLSearchParams({ url: url.trim(), days })}`, { signal: ctrl.signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const d = body.detail;
        const msg = Array.isArray(d) ? d.map((x) => x.msg).join(", ") : typeof d === "string" ? d : "";
        throw new Error(msg || (res.status >= 500 ? "Can't reach the API. Start it with: uvicorn Backend.app:app --reload" : `Request failed (${res.status}).`));
      }
      if (current.current !== ctrl) return;
      setData(body);
      setConfig(readConfig(body.meta.repo,defaultConfig()));
      setPage("rankings");
      setSceneVersion((v) => v + 1);
      if (body.meta.merged_prs_analyzed > 0) setStory(true);
    } catch (err) {
      if (err.name === "AbortError") return;
      setData(null);
      setError(err instanceof TypeError ? `Can't reach the API at ${API}. Start it with: uvicorn Backend.app:app --reload` : err.message);
    } finally {
      if (current.current === ctrl) setLoading(false);
    }
  }

  const empty = data?.meta.merged_prs_analyzed === 0;
  const repo = data ? repoInfo(data.meta.repo) : null;
  const people = data ? Object.keys(data.leaderboards?.points?.breakdown || {}).length : 0;
  return (
    <div className={`arena palette-${config.theme} ${theme === "dark" ? "theme-dark" : ""} ${presenting ? "presenting" : ""}`}
      style={{"--accent":themes[config.theme]?.accent || themes.violet.accent, "--theme-soft":themes[config.theme]?.soft || themes.violet.soft}}>
      <header className="nav">
        <span className="logo"><span className="logo-mark" aria-hidden="true"><GitPullRequest size={21} strokeWidth={2.2} /></span><span>PR Arena</span></span>
        <nav aria-label="Pages">
          {PAGES.map(([k, l]) => { const Icon = PAGE_ICONS[k]; return (
            <button key={k} aria-current={page === k} onClick={() => openPage(k)}><Icon size={16} />{l}</button>
          ); })}
        </nav>
        {data && <span className="sync"><i /> {plural(data.meta.merged_prs_analyzed, "PR")}, last {data.meta.window_days} days</span>}
        <div className="nav-tools">
          <button onClick={() => setPalette(true)} aria-label="Search workspace" title="Search (Ctrl+K)"><Search size={17}/></button>
          <button onClick={() => setTheme(t => t === "dark" ? "light" : "dark")} aria-label="Toggle color theme" title="Toggle color theme">{theme === "dark" ? <Sun size={17}/> : <Moon size={17}/>}</button>
          <button onClick={() => setPresenting(v => !v)} aria-label={presenting ? "Exit presentation mode" : "Presentation mode"} title={presenting ? "Exit presentation mode" : "Presentation mode"}>{presenting ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button>
        </div>
      </header>

      <div className="workspace-intro">
        <section className="intro-banner">
          <div className="intro-copy">
            <span className="intro-eyebrow"><Sparkles size={14} /> Engineering workspace</span>
            <h1>Pull request analytics</h1>
            <p>Explore team activity, review habits and achievements across your repositories.</p>
          </div>
          <ArenaArtwork />
        </section>
        <div className="form-heading"><div><h2>Repository workspace</h2><p>Choose a repository and time range to explore.</p></div><span><ArrowUpRight size={15} /> GitHub analytics</span></div>
      </div>
      <form className="toolbar" onSubmit={load}>
        <label className="field"><Link2 size={16} />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo" aria-label="GitHub repository URL" spellCheck={false} required />
        </label>
        <div className="chips days" role="group" aria-label="Days to look back">
          {DAY_CHOICES.map((d) => <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)}>{d}d</button>)}
        </div>
        <button className="go" disabled={loading}><Play size={14} fill="currentColor" /> {loading ? "Loading..." : "Load repo"}</button>
      </form>

      <main>
        {error && <div className="panel err" role="alert"><TriangleAlert size={20} /><div><b>Couldn't load this repo.</b> {error}</div></div>}
        {loading && (
          <div className="loading" role="status">
            <div className="skeleton-podium"><i /><i /><i /></div>
            <p>Reading pull requests. Big repos take a few seconds.</p>
          </div>
        )}
        {!loading && !error && !data && <div className="panel hint"><b>Paste a GitHub repo, pick a range and load it.</b> The top three, league table and trophy cabinet fill in once the data arrives.</div>}
        {!loading && empty && <div className="panel hint"><b>No merged PRs in this window.</b> Try a longer range or check the repo URL.</div>}
        {!loading && data && !empty && !story && (
          <div key={data.meta.generated_at} ref={resultsRef} tabIndex={-1} className="stats-results">
            <div className="page-head result-heading">
              <div>
                <h1>{repo.slug}</h1>
                <p>{plural(data.meta.merged_prs_analyzed, "merged PR")} from {plural(people, "person")} {data.meta.demo?.sample ? "in a curated public sample" : `in the last ${data.meta.window_days} days`}</p>
              </div>
              <div className="result-actions">
                <button className="replay-btn" onClick={() => setStory(true)}><Play size={15}/> Story mode</button>
                <button className="replay-btn" onClick={() => downloadReport(data,config,themes[config.theme]?.accent)}><Download size={15}/> PDF report</button>
                <button className="replay-btn" onClick={() => setSceneVersion((v) => v + 1)}><RotateCcw size={15} /> Replay</button>
              </div>
            </div>
            {data.meta.demo?.sample && <p className="sample-note">{data.meta.demo.note} Snapshot {data.meta.generated_at.slice(0,10)}.</p>}
            <ResultScene key={`${sceneVersion}-${page}`}>
              {page === "rankings" && <Rankings data={data} />}
              {page === "trophies" && <Trophies data={data} />}
              {page === "insights" && <Insights data={data} />}
              {page === "explore" && <Workspace key={workspaceTarget.stamp || "default"} data={data} web={repo.web} initialUser={workspaceTarget.user} />}
              {page === "playbook" && <Playbook data={data} />}
              {page === "studio" && <Studio base={baseData} config={config} onConfig={changeConfig} onReset={() => changeConfig(defaultConfig())} onStory={() => setStory(true)}
                onReport={() => downloadReport(data,config,themes[config.theme]?.accent)} />}
            </ResultScene>
          </div>
        )}
      </main>
      {palette && <CommandPalette data={data} onPage={openPage} onProfile={openProfile} onClose={() => setPalette(false)} />}
      {story && data && <Story data={data} config={config} onClose={closeStory}
        onReport={() => downloadReport(data,config,themes[config.theme]?.accent)} />}
    </div>
  );
}
