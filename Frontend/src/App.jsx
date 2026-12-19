/*
  App.jsx - the whole frontend in one file. Only dependency: React.

  Setup:
    npm create vite@latest leaderboard-ui -- --template react
    cd leaderboard-ui && npm install
    replace src/App.jsx with this file, then:  npm run dev

  The API address comes from VITE_API_URL (default http://127.0.0.1:8000).
  Start the backend first:  uvicorn app:app --reload
*/
import { useEffect, useRef, useState } from "react";

const API = import.meta.env?.VITE_API_URL || "http://127.0.0.1:8000";
const DAY_CHOICES = [7, 14, 30, 60, 90];

/* ------------------------------ styles ------------------------------ */
const CSS = `
:root{
  --paper:#F4F6FB; --ink:#0E1A33; --muted:#5B6A86; --faint:#8A97AE;
  --blue:#2F6BFF; --blue-deep:#1B4FD8; --sky:#9DBBFF; --mist:#E6EEFF;
  --glass:rgba(255,255,255,.58); --glass-strong:rgba(255,255,255,.78);
  --edge:rgba(255,255,255,.85); --line:rgba(14,26,51,.08);
  --shadow:0 1px 0 rgba(255,255,255,.9) inset, 0 12px 36px rgba(47,107,255,.10);
}
*{box-sizing:border-box}
html,body{margin:0}
body{font-family:"Manrope",system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--paper);-webkit-font-smoothing:antialiased}
button,input{font:inherit;color:inherit}
:focus-visible{outline:3px solid rgba(47,107,255,.45);outline-offset:2px}
.num{font-variant-numeric:tabular-nums}

.app{min-height:100vh;position:relative;overflow-x:hidden;
  background:
    radial-gradient(900px 520px at 8% -8%, rgba(47,107,255,.20), transparent 60%),
    radial-gradient(760px 480px at 100% 0%, rgba(157,187,255,.38), transparent 60%),
    radial-gradient(700px 520px at 50% 110%, rgba(47,107,255,.10), transparent 60%),
    var(--paper)}
.wrap{max-width:1120px;margin:0 auto;padding:44px 24px 72px;position:relative}

.glass{background:var(--glass);border:1px solid var(--edge);box-shadow:var(--shadow);
  -webkit-backdrop-filter:blur(22px) saturate(170%);backdrop-filter:blur(22px) saturate(170%)}

/* header + form */
.top h1{font-size:clamp(34px,5vw,54px);line-height:1.02;letter-spacing:-.035em;font-weight:800;margin:0 0 10px}
.top p{margin:0;color:var(--muted);font-size:17px;max-width:46ch;line-height:1.5}
.form{margin-top:28px;border-radius:26px;padding:10px;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.field{flex:1 1 320px;display:flex;align-items:center;gap:10px;background:var(--glass-strong);border:1px solid var(--line);border-radius:18px;padding:0 16px;height:52px}
.field input{flex:1;border:0;background:transparent;outline:0;font-size:15px;min-width:0}
.field:focus-within{border-color:var(--blue);box-shadow:0 0 0 4px rgba(47,107,255,.14)}
.days{display:flex;gap:4px;background:rgba(14,26,51,.05);border-radius:16px;padding:4px}
.days button{border:0;background:transparent;border-radius:12px;padding:10px 13px;font-weight:600;font-size:14px;color:var(--muted);cursor:pointer;transition:background .2s,color .2s}
.days button[aria-pressed=true]{background:#fff;color:var(--blue-deep);box-shadow:0 2px 10px rgba(47,107,255,.18)}
.go{height:52px;padding:0 26px;border:0;border-radius:18px;font-weight:700;font-size:15px;color:#fff;cursor:pointer;
  background:linear-gradient(180deg,#4F85FF,var(--blue-deep));box-shadow:0 8px 22px rgba(47,107,255,.35),0 1px 0 rgba(255,255,255,.35) inset;transition:transform .15s,box-shadow .15s}
.go:hover{transform:translateY(-1px)}
.go:disabled{opacity:.6;cursor:progress;transform:none}

/* states */
.note{margin-top:26px;border-radius:22px;padding:22px 26px;color:var(--muted);line-height:1.55}
.note b{color:var(--ink)}
.note.err{border-color:rgba(220,60,60,.35);color:#8F2A2A;background:rgba(255,240,240,.7)}
.skel{margin-top:26px;display:grid;gap:16px}
.skel div{height:150px;border-radius:24px;background:linear-gradient(100deg,rgba(255,255,255,.35) 30%,rgba(255,255,255,.85) 50%,rgba(255,255,255,.35) 70%);background-size:220% 100%;animation:shimmer 1.4s linear infinite;border:1px solid var(--edge)}
@keyframes shimmer{from{background-position:120% 0}to{background-position:-120% 0}}

/* layout */
.result{margin-top:30px;display:grid;gap:22px}
.row2{display:grid;grid-template-columns:1.35fr 1fr;gap:22px}
h2{font-size:21px;letter-spacing:-.02em;margin:0 0 4px;font-weight:800}
.sub{color:var(--muted);font-size:14px;margin:0 0 18px}
.card{border-radius:24px;padding:26px}

/* podium: the one memorable thing */
.hero{border-radius:32px;padding:30px 30px 0;overflow:hidden;position:relative}
.hero::before{content:"";position:absolute;left:50%;top:-30%;width:520px;height:520px;transform:translateX(-50%);
  background:radial-gradient(circle,rgba(47,107,255,.28),transparent 65%);pointer-events:none}
.podium{display:flex;align-items:flex-end;justify-content:center;gap:16px;margin-top:8px;position:relative}
.spot{flex:0 1 190px;display:flex;flex-direction:column;align-items:center;min-width:0}
.who{text-align:center;margin-bottom:12px;max-width:100%}
.who strong{display:block;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:170px}
.who span{color:var(--muted);font-size:14px}
.crown{font-size:26px;height:30px;line-height:30px}
.pillar{width:100%;border-radius:22px 22px 0 0;display:flex;justify-content:center;padding-top:16px;
  font-size:44px;font-weight:800;letter-spacing:-.04em;color:var(--blue-deep);
  background:linear-gradient(180deg,rgba(255,255,255,.9),rgba(230,238,255,.55));border:1px solid var(--edge);border-bottom:0;
  transform-origin:bottom;animation:rise .9s cubic-bezier(.2,.9,.25,1) both}
.spot.r1 .pillar{color:#fff;background:linear-gradient(180deg,#5B90FF,var(--blue-deep));box-shadow:0 -10px 50px rgba(47,107,255,.35)}
.spot.r2 .pillar{animation-delay:.12s} .spot.r1 .pillar{animation-delay:.24s} .spot.r3 .pillar{animation-delay:0s}
@keyframes rise{from{transform:scaleY(.05);opacity:0}}

.avatar{border-radius:50%;object-fit:cover;background:var(--mist);border:2px solid #fff;box-shadow:0 4px 14px rgba(14,26,51,.14);flex:none;display:inline-grid;place-items:center;font-weight:700;color:var(--blue-deep)}
.pair{display:inline-flex}.pair .avatar+.avatar{margin-left:-10px}

/* awards */
.awards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}
.award{border-radius:18px;padding:16px 18px;background:var(--glass-strong);border:1px solid var(--edge);display:grid;gap:3px}
.award .e{font-size:24px}
.award .t{font-weight:700;font-size:15px;margin-top:4px}
.award .w{color:var(--blue-deep);font-weight:700;font-size:15px;overflow-wrap:anywhere}
.award .v{color:var(--muted);font-size:13px}

/* boards */
.tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:12px;margin-bottom:6px;scrollbar-width:thin}
.tabs button{flex:none;border:1px solid var(--line);background:rgba(255,255,255,.5);border-radius:999px;padding:8px 14px;font-weight:600;font-size:14px;color:var(--muted);cursor:pointer;transition:all .2s}
.tabs button[aria-selected=true]{background:var(--blue);border-color:var(--blue);color:#fff;box-shadow:0 6px 16px rgba(47,107,255,.32)}
.list{list-style:none;margin:0;padding:0}
.line{display:grid;grid-template-columns:34px auto 1fr auto;align-items:center;gap:12px;padding:11px 4px;border-top:1px solid var(--line)}
.line:first-child{border-top:0}
.rk{font-weight:800;color:var(--faint);font-size:15px}
.line.top .rk{color:var(--blue)}
.nm{font-weight:600;overflow-wrap:anywhere}
.nm small{display:block;color:var(--faint);font-weight:500;font-size:12px}
.bar{height:8px;border-radius:99px;background:rgba(47,107,255,.10);overflow:hidden;align-self:center}
.bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--sky),var(--blue))}
.val{font-weight:700;text-align:right}
.val small{display:block;font-weight:500;color:var(--faint);font-size:12px}
.line{grid-template-columns:34px auto minmax(0,1fr) auto}

/* autopilot */
.ring{display:flex;align-items:center;gap:22px;flex-wrap:wrap}
.ring svg{width:132px;height:132px;flex:none}
.ring .pct{font-size:38px;font-weight:800;letter-spacing:-.03em}
.ring p{margin:2px 0 0;color:var(--muted);font-size:14px;line-height:1.5;max-width:30ch}
.prs{list-style:none;margin:18px 0 0;padding:0;display:grid;gap:8px}
.prs li{background:var(--glass-strong);border:1px solid var(--edge);border-radius:14px;padding:10px 14px;font-size:14px;color:var(--muted)}
.prs b{color:var(--ink)}
@keyframes ring{from{stroke-dasharray:0 327}}

/* team */
.stats{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.stat{border-radius:16px;padding:14px 16px;background:var(--glass-strong);border:1px solid var(--edge)}
.stat b{display:block;font-size:26px;letter-spacing:-.03em}
.stat span{color:var(--muted);font-size:13px}
.goals{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0}
.chip{border-radius:999px;padding:7px 13px;font-size:13px;font-weight:600;background:var(--mist);color:var(--blue-deep)}
.chip.miss{background:rgba(14,26,51,.06);color:var(--muted)}
.days-chart{display:flex;align-items:flex-end;gap:6px;height:84px;margin-top:6px}
.days-chart div{flex:1;min-width:6px;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,var(--sky),var(--blue))}
.axis{display:flex;justify-content:space-between;color:var(--faint);font-size:12px;margin-top:6px}

/* extras */
.facts{display:flex;gap:10px;flex-wrap:wrap}
.facts span{background:var(--glass-strong);border:1px solid var(--edge);border-radius:14px;padding:10px 14px;font-size:14px}
.records{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin-top:6px}
.rec{border-radius:16px;padding:14px 16px;background:var(--glass-strong);border:1px solid var(--edge);font-size:14px;color:var(--muted);display:grid;gap:2px}
.rec b{color:var(--ink);font-size:15px}
.rec em{font-style:normal;color:var(--blue-deep);font-weight:700}
.fans{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.fans li{display:flex;align-items:center;gap:10px;font-size:14px;color:var(--muted)}
.fans b{color:var(--ink)}
.foot{color:var(--faint);font-size:13px;margin-top:6px}

@media (max-width:820px){
  .row2{grid-template-columns:1fr}
  .wrap{padding:30px 16px 56px}
  .hero{padding:22px 14px 0}
  .podium{gap:8px}.pillar{font-size:34px}
  .who strong{max-width:96px;font-size:15px}
  .go{width:100%}
}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

/* ------------------------------ helpers ------------------------------ */
const fmt = (v) => (Number.isInteger(v) ? v.toLocaleString() : Number(v).toFixed(1));

function errorText(detail) {
  if (!detail) return "";
  if (typeof detail === "string") return detail;
  return detail.map((d) => d.msg).join(", ");        // FastAPI validation errors are a list
}

function Avatar({ user, size = 40 }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.4 };
  if (broken) return <span className="avatar" style={style}>{user[0]?.toUpperCase()}</span>;
  return (
    <img className="avatar" style={style} alt="" loading="lazy"
         src={`https://github.com/${user}.png?size=${size * 2}`} onError={() => setBroken(true)} />
  );
}

/* ------------------------------ sections ------------------------------ */
function Podium({ items, unit }) {
  if (!items?.length) return null;
  const order = [items[1], items[0], items[2]].filter(Boolean);       // 2nd, 1st, 3rd
  const height = { 1: 190, 2: 140, 3: 104 };
  return (
    <section className="glass hero" aria-label="Podium">
      <h2>Top of the table</h2>
      <p className="sub">Points for merged PRs, reviews given, small PRs and quick first reviews.</p>
      <div className="podium">
        {order.map((p) => (
          <div key={p.user} className={`spot r${Math.min(p.rank, 3)}`}>
            <div className="who">
              <div className="crown">{p.rank === 1 ? "👑" : ""}</div>
              <Avatar user={p.user} size={p.rank === 1 ? 72 : 56} />
              <strong>{p.user}</strong>
              <span className="num">{fmt(p.value)} {unit}</span>
            </div>
            <div className="pillar" style={{ height: height[Math.min(p.rank, 3)] }}>{p.rank}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Awards({ awards }) {
  const list = Object.values(awards || {});
  if (!list.length) return null;
  return (
    <section className="glass card">
      <h2>Awards</h2>
      <p className="sub">Current winners. Ties share the award.</p>
      <div className="awards">
        {list.map((a) => (
          <div className="award" key={a.title}>
            <span className="e">{a.emoji}</span>
            <span className="t">{a.title}</span>
            <span className="w">{a.winners.join(", ")}</span>
            <span className="v num">{fmt(a.value)} {a.unit}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Boards({ boards }) {
  const keys = Object.keys(boards || {});
  const [tab, setTab] = useState(keys[0]);
  const board = boards[tab] || boards[keys[0]];
  if (!board) return null;
  const n = board.ranking.length;
  return (
    <section className="glass card">
      <h2>Leaderboards</h2>
      <p className="sub">{board.title}: {board.unit}</p>
      <div className="tabs" role="tablist">
        {keys.map((k) => (
          <button key={k} role="tab" aria-selected={k === tab} onClick={() => setTab(k)}>
            {boards[k].emoji} {boards[k].title}
          </button>
        ))}
      </div>
      {n === 0 ? <p className="sub">Nobody qualifies for this one yet.</p> : (
        <ol className="list">
          {board.ranking.map((r, i) => (
            <li key={r.user} className={`line ${r.rank === 1 ? "top" : ""}`}>
              <span className="rk num">{r.rank}</span>
              {r.pair
                ? <span className="pair"><Avatar user={r.pair[0]} size={32} /><Avatar user={r.pair[1]} size={32} /></span>
                : <Avatar user={r.user} size={32} />}
              <span className="nm">
                {r.user}
                {r.pair && <small>{r.pair[0]} gave {r.a_to_b}, {r.pair[1]} gave {r.b_to_a}</small>}
              </span>
              <span className="val num">{fmt(r.value)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Autopilot({ data }) {
  const C = 327;                                                      // circle circumference (r = 52)
  const dash = (Math.min(data.percent, 100) / 100) * C;
  return (
    <section className="glass card">
      <h2>Autopilot meter</h2>
      <p className="sub">PRs approved only by a bot, with no human review.</p>
      <div className="ring">
        <svg viewBox="0 0 132 132" aria-hidden="true">
          <circle cx="66" cy="66" r="52" fill="none" stroke="rgba(47,107,255,.12)" strokeWidth="12" />
          <circle cx="66" cy="66" r="52" fill="none" stroke="url(#g)" strokeWidth="12" strokeLinecap="round"
                  transform="rotate(-90 66 66)" style={{ strokeDasharray: `${dash} ${C}`, animation: "ring 1.2s ease-out" }} />
          <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9DBBFF" /><stop offset="1" stopColor="#1B4FD8" /></linearGradient></defs>
        </svg>
        <div>
          <div className="pct num">{fmt(data.percent)}%</div>
          <p>{data.count} of {data.total_merged} merged PRs could have shipped without a human review.</p>
        </div>
      </div>
      {data.prs.length > 0 && (
        <ul className="prs">
          {data.prs.map((p) => (
            <li key={p.number}><b>#{p.number}</b> by {p.author}, approved by {p.approved_by.join(", ")}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Team({ team }) {
  const days = Object.entries(team.prs_per_day || {});
  const max = Math.max(1, ...days.map(([, n]) => n));
  const hrs = (v) => (v == null ? "n/a" : `${fmt(v)} h`);
  return (
    <section className="glass card">
      <h2>Team pace</h2>
      <p className="sub">How fast work moves from open to merged.</p>
      <div className="stats">
        <div className="stat"><b className="num">{team.merged_prs}</b><span>PRs merged</span></div>
        <div className="stat"><b className="num">{hrs(team.median_hrs_to_first_review)}</b><span>to first review</span></div>
        <div className="stat"><b className="num">{hrs(team.median_hrs_to_merge)}</b><span>to merge</span></div>
        <div className="stat"><b className="num">{fmt(team.lines.real)}</b><span>real lines ({fmt(team.lines.raw)} raw)</span></div>
      </div>
      <div className="goals">
        {Object.entries(team.goals).map(([k, ok]) => (
          <span key={k} className={`chip ${ok ? "" : "miss"}`}>{ok ? "Met" : "Missed"}: {k.replace(/_/g, " ")}</span>
        ))}
      </div>
      {days.length > 0 && (
        <>
          <div className="days-chart" role="img" aria-label="PRs merged per day">
            {days.map(([d, n]) => <div key={d} title={`${d}: ${n} merged`} style={{ height: `${(n / max) * 100}%` }} />)}
          </div>
          <div className="axis"><span>{days[0][0]}</span><span>{days[days.length - 1][0]}</span></div>
        </>
      )}
    </section>
  );
}

function Extras({ data }) {
  const facts = data.fun_facts?.facts || [];
  const records = Object.values(data.record_book?.records || {});
  const fans = data.biggest_fans?.fans || [];
  if (!facts.length && !records.length && !fans.length) return null;
  return (
    <section className="glass card">
      <h2>Good to know</h2>
      {facts.length > 0 && <div className="facts" style={{ margin: "14px 0 20px" }}>{facts.map((f) => <span key={f}>{f}</span>)}</div>}
      {records.length > 0 && (
        <div className="records">
          {records.map((r) => (
            <div className="rec" key={r.title}>
              <b>{r.emoji} {r.title}</b>
              <em className="num">{fmt(r.value)} {r.unit}</em>
              <span>#{r.pr} by {r.author}</span>
            </div>
          ))}
        </div>
      )}
      {fans.length > 0 && (
        <>
          <p className="sub" style={{ margin: "22px 0 12px" }}>Biggest fans: who gives each person the most feedback.</p>
          <ul className="fans">
            {fans.map((f) => (
              <li key={f.author}>
                <span className="pair"><Avatar user={f.fan} size={28} /><Avatar user={f.author} size={28} /></span>
                <span><b>{f.fan}</b> backs <b>{f.author}</b> the most ({f.feedback_given})</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function Dashboard({ data }) {
  const points = data.leaderboards?.points;
  const boards = Object.fromEntries(Object.entries(data.leaderboards || {}).filter(([k]) => k !== "points"));
  const ordered = points ? { points, ...boards } : boards;
  const empty = data.meta.merged_prs_analyzed === 0;
  return (
    <div className="result">
      {empty ? (
        <div className="glass note"><b>No merged PRs in this window.</b> Try a longer range, or check the repo URL.</div>
      ) : (
        <>
          <Podium items={data.podium} unit={points?.unit || "pts"} />
          <Awards awards={data.awards} />
          <div className="row2">
            <Boards boards={ordered} />
            <div style={{ display: "grid", gap: 22, alignContent: "start" }}>
              <Autopilot data={data.auto_approve} />
              <Team team={data.team} />
            </div>
          </div>
          <Extras data={data} />
        </>
      )}
      <p className="foot">
        {data.meta.merged_prs_analyzed} merged PRs from the last {data.meta.window_days} days. Updated{" "}
        {new Date(data.meta.generated_at).toLocaleString()}.
      </p>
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

  useEffect(() => {                                                   // load the font once
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap";
    document.head.appendChild(link);
    return () => link.remove();
  }, []);

  async function load(e) {
    e?.preventDefault();
    current.current?.abort();                                         // a newer search replaces an older one
    const ctrl = new AbortController();
    current.current = ctrl;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API}/leaderboard?${new URLSearchParams({ url: url.trim(), days })}`, { signal: ctrl.signal });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorText(body.detail) || `Request failed (${res.status}).`);
      setData(body);
    } catch (err) {
      if (err.name === "AbortError") return;
      setData(null);
      setError(err instanceof TypeError ? `Can't reach the API at ${API}. Start it with: uvicorn app:app --reload` : err.message);
    } finally {
      if (current.current === ctrl) setLoading(false);
    }
  }

  return (
    <div className="app">
      <style>{CSS}</style>
      <main className="wrap">
        <header className="top">
          <h1>PR Leaderboard</h1>
          <p>See who ships, who reviews, and who keeps your team moving. Paste any GitHub repo.</p>
        </header>

        <form className="glass form" onSubmit={load}>
          <label className="field">
            <span aria-hidden="true">🔗</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/owner/repo"
                   aria-label="GitHub repository URL" spellCheck={false} required />
          </label>
          <div className="days" role="group" aria-label="Days to look back">
            {DAY_CHOICES.map((d) => (
              <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)}>{d}d</button>
            ))}
          </div>
          <button className="go" disabled={loading}>{loading ? "Reading PRs..." : "Show leaderboard"}</button>
        </form>

        {error && <div className="glass note err" role="alert"><b>Couldn't load this repo.</b> {error}</div>}
        {loading && <div className="skel" aria-busy="true"><div /><div /></div>}
        {!loading && !error && !data && (
          <div className="glass note"><b>Ready when you are.</b> Pick a repo and a time range, then choose Show leaderboard. Longer ranges take a few seconds more.</div>
        )}
        {!loading && data && <Dashboard data={data} />}
      </main>
    </div>
  );
}