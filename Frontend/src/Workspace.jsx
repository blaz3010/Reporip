import { useEffect, useMemo, useState } from "react";
import { Award, Check, Download, GitPullRequest, Network, Target, Trophy, Users, Zap } from "lucide-react";
import { readHistory, saveHistory } from "./history";
import "./Workspace.css";

const tabs = [["profile", "Profiles", Users], ["network", "Collaboration", Network], ["timeline", "PR timeline", GitPullRequest], ["quests", "Goals & seasons", Trophy]];
const fmt = n => n == null ? "—" : Number(n).toLocaleString(undefined, { maximumFractionDigits: 1 });
const storageKey = "pr-arena-seasons-v1";
function readSeasons() {
  try { const value = JSON.parse(localStorage.getItem(storageKey) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}
function level(earned) {
  const xp = Math.max(0, earned || 0);
  const number = Math.floor(xp / 100) + 1;
  return { xp, number, title: ["Explorer", "Builder", "Contributor", "Mentor", "Champion"][Math.min(number - 1, 4)], progress: xp % 100 };
}
function Avatar({ user, size = 36 }) {
  const [failed, setFailed] = useState(false);
  return <span className="ws-avatar" style={{ width: size, height: size }}><span>{user?.[0]?.toUpperCase() || "?"}</span>{!failed && user && <img src={`https://github.com/${encodeURIComponent(user)}.png?size=128`} alt="" onError={() => setFailed(true)} />}</span>;
}
function Metric({ icon: Icon, value, label }) {
  return <div className="ws-metric"><Icon size={17}/><strong>{value}</strong><span>{label}</span></div>;
}
function Profile({ data, user, setUser, people }) {
  const entries = data.leaderboards?.points?.breakdown || {};
  const entry = entries[user];
  const timeline = data.workspace?.timeline || [];
  const edges = data.workspace?.collaboration || [];
  const rank = data.leaderboards?.points?.ranking?.find(r => r.user === user)?.rank;
  if (!entry) return <p>No contributor profiles available.</p>;
  const l = level(entry.earned);
  const awards = Object.values(data.awards || {}).filter(a => a.winners.includes(user));
  const rules = Object.fromEntries((data.scoring_rules || []).map(r => [r.id, r]));
  const strengths = Object.entries(entry.rules || {}).filter(([,v]) => v.points > 0).sort((a,b) => b[1].points-a[1].points).slice(0,4);
  const reviews = edges.filter(e => e.reviewer === user).reduce((n,e) => n+e.count,0);
  const peers = new Set(edges.filter(e => e.reviewer === user || e.author === user).map(e => e.reviewer === user ? e.author : e.reviewer)).size;
  function downloadCard() {
    const canvas = document.createElement("canvas"); canvas.width = 1000; canvas.height = 560;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const gradient = ctx.createLinearGradient(0,0,1000,560); gradient.addColorStop(0,"#262344"); gradient.addColorStop(1,"#6355d9");
    ctx.fillStyle = gradient; ctx.fillRect(0,0,1000,560);
    ctx.fillStyle = "#d9d4ff"; ctx.font = "600 24px system-ui"; ctx.fillText("PR ARENA  /  CONTRIBUTOR CARD",55,65);
    ctx.fillStyle = "white"; ctx.font = "700 54px system-ui"; ctx.fillText(user,55,145,890);
    ctx.font = "400 26px system-ui"; ctx.fillText(`Level ${l.number} ${l.title}  ·  Rank #${rank || "—"}`,55,190);
    [[entry.score,"Net points"],[entry.pr_count,"Merged PRs"],[reviews,"PRs reviewed"]].forEach(([v,label],i) => {
      const x = 55+i*310; ctx.font = "700 46px system-ui"; ctx.fillText(fmt(v),x,315);
      ctx.fillStyle = "#d9d4ff"; ctx.font = "400 23px system-ui"; ctx.fillText(label,x,354); ctx.fillStyle = "white";
    });
    ctx.font = "400 22px system-ui"; ctx.fillStyle = "#d9d4ff"; ctx.fillText(`${data.meta.window_days}-day window  ·  ${data.meta.repo}`,55,493,890);
    const a = document.createElement("a"); a.download = `pr-arena-${user}.png`; a.href = canvas.toDataURL("image/png"); a.click();
  }
  return <section className="panel ws-panel">
    <div className="ws-section-head"><div><h2>Contributor profile</h2><p className="sub">Activity and achievements in the selected window.</p></div>
      <div className="ws-actions"><label className="ws-select">Contributor <select value={user} onChange={e => setUser(e.target.value)}>{people.map(p => <option key={p}>{p}</option>)}</select></label>
      <button className="ws-button" onClick={downloadCard}><Download size={15}/> Share card</button></div></div>
    <div className="ws-profile"><Avatar key={user} user={user} size={66}/><div><h3>{user}</h3><span>Rank #{rank || "—"} · Level {l.number} {l.title}</span></div></div>
    <div className="ws-xp"><div><b>{fmt(l.xp)} XP earned</b><span>{l.progress}/100 XP to next level</span></div><i><em style={{width: `${l.progress}%`}}/></i></div>
    <div className="ws-metrics"><Metric icon={Zap} value={fmt(entry.score)} label="Net points"/><Metric icon={GitPullRequest} value={fmt(entry.pr_count)} label="Merged PRs"/><Metric icon={Check} value={reviews} label="PRs reviewed"/><Metric icon={Users} value={peers} label="Collaborations"/></div>
    <div className="ws-columns"><div><h3>Top contributions</h3><ul className="ws-list">{strengths.map(([id,v]) => <li key={id}><span>{rules[id]?.label || id}</span><b>+{v.points}</b></li>)}</ul></div>
    <div><h3>Achievements</h3><div className="ws-badges">{awards.length ? awards.map(a => <span key={a.title} title={a.unit}><Award size={15}/> {a.title}</span>) : <p>No awards in this window.</p>}</div></div></div>
    <h3>Recent authored PRs</h3><ul className="ws-list">{timeline.filter(p => p.author === user).slice(0,5).map(p => <li key={p.number}><span>#{p.number} {p.title}</span><b>{fmt(p.merge_hours)} h</b></li>)}</ul>
  </section>;
}
function NetworkView({ data, people, onProfile }) {
  const [selected, setSelected] = useState("");
  const edges = data.workspace?.collaboration || [];
  const nodes = people.slice(0, 12);
  const pos = Object.fromEntries(nodes.map((p,i) => { const a = i * Math.PI*2/nodes.length-Math.PI/2; return [p, [240+155*Math.cos(a), 185+140*Math.sin(a)]]; }));
  const filtered = edges.filter(e => !selected || e.reviewer === selected || e.author === selected);
  return <section className="panel ws-panel"><div className="ws-section-head"><div><h2>Collaboration network</h2><p className="sub">Connections show human reviews from reviewer to author.</p></div>
    {selected && <button className="ws-button" onClick={() => setSelected("")}>Clear selection</button>}</div>
    <div className="ws-network"><svg viewBox="0 0 480 370" aria-label="Review collaboration graph">
      {edges.filter(e => pos[e.reviewer] && pos[e.author]).map(e => <line key={e.reviewer+":"+e.author} x1={pos[e.reviewer][0]} y1={pos[e.reviewer][1]} x2={pos[e.author][0]} y2={pos[e.author][1]} stroke="currentColor" strokeWidth={Math.min(5,1+e.count/3)} opacity={selected && e.reviewer !== selected && e.author !== selected ? .06 : .3}/>)}
      {nodes.map(p => <g key={p} role="button" tabIndex={0} aria-label={`Select ${p}`} onClick={() => setSelected(p)} onKeyDown={e => { if(e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(p); } }}>
        <circle cx={pos[p][0]} cy={pos[p][1]} r={selected === p ? 18 : 14} fill="var(--accent)" stroke="white" strokeWidth="3"/>
        <text x={pos[p][0]} y={pos[p][1]+4} fill="white" textAnchor="middle" fontSize="12">{p[0].toUpperCase()}</text>
        <text x={pos[p][0]} y={pos[p][1]+32} fill="currentColor" textAnchor="middle" fontSize="11">{p.length > 13 ? p.slice(0,12)+"…" : p}</text>
      </g>)}
    </svg></div>
    {selected && <button className="ws-button" onClick={() => onProfile(selected)}>Open {selected}'s profile</button>}
    <h3>Strongest review connections</h3><ul className="ws-list">{filtered.slice(0,10).map(e => <li key={e.reviewer+":"+e.author}><span>{e.reviewer} → {e.author}</span><b>{e.count} reviews</b></li>)}</ul>
    {!filtered.length && <p>No review connections in this window.</p>}
  </section>;
}
function Timeline({ data, web }) {
  const [query,setQuery] = useState("");
  const [sort,setSort] = useState("recent");
  const rows = (data.workspace?.timeline || []).filter(p => `${p.number} ${p.title} ${p.author}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b) => sort === "slowest" ? b.merge_hours-a.merge_hours : sort === "largest" ? b.lines-a.lines : b.merged.localeCompare(a.merged));
  return <section className="panel ws-panel"><div className="ws-section-head"><div><h2>PR lifecycle</h2><p className="sub">Explore opening, first review and merge timing for recent PRs.</p></div>
    <div className="ws-actions"><input className="ws-input" placeholder="Search PRs or authors" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search PRs"/>
      <select className="ws-input" value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort PRs">
        <option value="recent">Most recent</option><option value="slowest">Slowest merge</option><option value="largest">Largest change</option>
      </select></div></div>
    <p className="ws-muted">Showing {rows.length} of {data.workspace?.timeline_total || 0} merged PRs. The latest 100 are available.</p>
    <div className="ws-timeline">{rows.map(p => {
      const pct = p.merge_hours > 0 && p.first_review_hours != null ? Math.max(0,Math.min(100,p.first_review_hours/p.merge_hours*100)) : 100;
      return <article key={p.number}><div className="ws-timeline-title"><b>{web ? <a href={`${web}/pull/${p.number}`} target="_blank" rel="noreferrer">#{p.number}</a> : `#${p.number}`} {p.title}</b><span>{fmt(p.merge_hours)} h</span></div>
        <div className="ws-life-bar" title={p.first_review_hours == null ? "No human review" : "Time to first human review and remaining time"}>
          <i style={{width: `${pct}%`}}/><i style={{flex: 1}}/></div>
        <small>Opened · {p.first_review_hours == null ? "No human review" : `First review at ${fmt(p.first_review_hours)} h`} · Merged · {p.author}</small>
      </article>;
    })}</div>{!rows.length && <p>No matching PRs.</p>}
  </section>;
}

export function FlowInsights({ data }) {
  const rows = data.workspace?.timeline || [];
  const reviewed = rows.filter(p => p.first_review_hours != null && p.first_review_hours >= 0 && p.first_review_hours <= p.merge_hours);
  const median = values => {
    if (!values.length) return null;
    const v = [...values].sort((a,b) => a-b), mid = Math.floor(v.length/2);
    return v.length % 2 ? v[mid] : (v[mid-1]+v[mid])/2;
  };
  const before = median(reviewed.map(p => p.first_review_hours));
  const after = median(reviewed.map(p => p.merge_hours-p.first_review_hours));
  const bottleneck = before == null ? null : before > after ? "Before first review" : after > before ? "After first review" : "Both stages equally";
  return <section className="panel ws-panel"><h2>Review bottlenecks</h2>
    <p className="sub">Median stage durations across {reviewed.length} reviewed PRs in the recent timeline sample.</p>
    {bottleneck ? <>
      <div className="ws-metrics flow-metrics"><Metric icon={GitPullRequest} value={`${fmt(before)} h`} label="Before first review"/>
        <Metric icon={Check} value={`${fmt(after)} h`} label="After first review"/></div>
      <p className="ws-comparison">Longer median stage · {bottleneck}</p>
    </> : <p className="ws-muted">No reviewed PRs with complete timing data.</p>}
    <p className="ws-muted">{rows.filter(p => p.first_review_hours == null).length} of {rows.length} sampled PRs had no human review.</p>
  </section>;
}

export function ActivityFeed({ data, api }) {
  const [live,setLive] = useState(false);
  const [events,setEvents] = useState(null);
  const [error,setError] = useState("");
  const demo = !!data.meta.demo;
  useEffect(() => {
    if (!live || demo) return;
    const ctrl = new AbortController();
    async function refresh() {
      try {
        const response = await fetch(`${api}/activity?${new URLSearchParams({url:data.meta.repo})}`,{signal:ctrl.signal});
        const body = await response.json();
        if (!response.ok) throw new Error(body.detail || "Activity refresh failed.");
        setEvents(body.events || []); setError("");
      } catch (e) {
        if (e.name !== "AbortError") { setError(e.message); setLive(false); }
      }
    }
    refresh();
    const timer = setInterval(refresh,90000);
    return () => { ctrl.abort(); clearInterval(timer); };
  },[live,demo,api,data.meta.repo]);
  const repo = data.meta.repo.replace(/\.git$/,"").replace(/\/$/,"");
  const fallback = (data.workspace?.timeline || []).slice(0,10).map(p => ({
    number:p.number, title:p.title, actor:p.author, kind:"merged", at:p.merged, url:`${repo}/pull/${p.number}`
  }));
  const shown = events || fallback;
  return <section className="panel ws-panel"><div className="ws-section-head"><div><h2>Activity feed</h2>
    <p className="sub">{live ? "Refreshing recent PR events every 90 seconds." : demo ? "Cached merges from the public sample." : events ? "Live refresh paused. Showing the last fetched events." : "Recent merges. Enable refresh for new PR events."}</p></div>
    {!demo && <button className="ws-button" onClick={() => setLive(v => !v)}>{live ? "Pause live feed" : "Enable live feed"}</button>}</div>
    {error && <p role="alert">{error}</p>}
    <ul className="ws-list">{shown.slice(0,12).map((e,i) => <li key={`${e.number}-${e.kind}-${e.at}-${i}`}>
      <span><b>{e.actor}</b> {e.kind} <a href={e.url} target="_blank" rel="noreferrer"># {e.number}</a> · {e.title}</span>
      <small>{new Date(e.at).toLocaleString()}</small></li>)}</ul>
    {!shown.length && <p className="ws-muted">No recent events available.</p>}
  </section>;
}

export function HistoryTrend({ data }) {
  const [history,setHistory] = useState([]);
  const [error,setError] = useState("");
  const [saved,setSaved] = useState(false);
  const {repo,window_days:days} = data.meta;
  const demo = !!data.meta.demo;
  useEffect(() => {
    if (demo) return;
    let active=true;
    readHistory(repo,days).then(rows => { if(active) setHistory(rows); })
      .catch(e => { if(active) setError(e.message || "History storage unavailable."); });
    return () => { active=false; };
  },[repo,days,demo]);
  async function save() {
    try {
      await saveHistory(data);
      setHistory(await readHistory(repo,days)); setSaved(true); setError("");
    } catch(e) { setError(e.message || "Could not save this snapshot."); }
  }
  const max=Math.max(1,...history.map(s => s.merged));
  const first=history.length ? Date.parse(history[0].date) : 0;
  const span=history.length ? Date.parse(history.at(-1).date)-first : 0;
  const points=history.map(s => [span ? 12+(Date.parse(s.date)-first)*576/span : 300, 108-90*s.merged/max]);
  return <section className="panel ws-panel"><div className="ws-section-head"><div><h2>Historical trends</h2>
    <p className="sub">Save daily aggregate snapshots in this browser's local database.</p></div>
    {!demo && <button className="ws-button" onClick={save}>{saved ? "Snapshot saved" : "Save trend snapshot"}</button>}</div>
    {demo ? <p className="ws-muted">Trend capture is available for live repository analyses. Bundled examples are fixed snapshots.</p> : <>
      {error && <p role="alert">{error}</p>}
      {history.length > 0 ? <>
        <svg className="history-chart" viewBox="0 0 600 125" aria-label="Merged PR counts by saved snapshot">
          <path d="M12 110H588" stroke="var(--line-2)" fill="none"/>
          <polyline points={points.map(p => p.join(",")).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="3"/>
          {points.map(([x,y],i) => <circle key={history[i].date} cx={x} cy={y} r="4" fill="var(--accent)"><title>{history[i].date}: {history[i].merged} merges</title></circle>)}
        </svg>
        <ul className="ws-list">{history.slice(-5).reverse().map(s => <li key={s.key}><span>{s.date}</span><b>{s.merged} merged</b></li>)}</ul>
        <p className="ws-muted">Each point is a {days}-day window ending on the saved date. Windows may overlap.</p>
      </> : <p className="ws-muted">No saved snapshots for this repository and window yet.</p>}
    </>}
  </section>;
}

export function WeeklyBrief({ data }) {
  const end=Date.parse(data.meta.generated_at);
  const start=end-7*86400000;
  const recent=(data.workspace?.timeline || []).filter(p => {
    const at=Date.parse(p.merged); return at >= start && at <= end;
  });
  const reviewed=recent.filter(p => p.first_review_hours != null).length;
  const authors=new Set(recent.map(p => p.author)).size;
  const lines=[
    `${recent.length} recent timeline PRs merged in the last 7 days.`,
    `${reviewed} of those PRs had a recorded human review.`,
    `${authors} authors contributed to this timeline sample.`
  ];
  function download() {
    const blob=new Blob([`PR Arena weekly brief\n${data.meta.repo}\nAs of ${data.meta.generated_at.slice(0,10)}\n\n${lines.join("\n")}\nBased on the latest 100 merged PRs at most.\n`],{type:"text/plain"});
    const url=URL.createObjectURL(blob), a=document.createElement("a");
    a.href=url; a.download="pr-arena-weekly-brief.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  return <section className="panel ws-panel"><div className="ws-section-head"><div><h2>Weekly brief</h2>
    <p className="sub">A generated summary of the recent timeline.</p></div>
    <button className="ws-button" onClick={download}><Download size={15}/> Download brief</button></div>
    <ul className="plain">{lines.map(line => <li key={line}>{line}</li>)}</ul>
    <p className="ws-muted">Based on up to 100 recent merged PRs in the loaded dataset. {data.meta.demo?.sample ? "Public examples contain curated samples." : ""}</p>
  </section>;
}
function Goals({ data, people, onProfile }) {
  const [seasons,setSeasons] = useState(readSeasons);
  const [saveError,setSaveError] = useState("");
  const edges = data.workspace?.collaboration || [];
  const total = data.meta.merged_prs_analyzed;
  const goals = [
    {label:"Ship together", value:total, target:10, unit:"merged PRs"},
    {label:"Share feedback", value:edges.reduce((n,e) => n+e.count,0), target:15, unit:"reviews"},
    {label:"Grow the team", value:people.length, target:5, unit:"contributors"}
  ];
  const key = `${data.meta.repo}|${data.meta.window_days}|${data.meta.generated_at?.slice(0,10)}`;
  const saved = seasons.some(s => s.key === key);
  const today = new Date(new Date(data.meta.generated_at).getTime() + 19800000).toISOString().slice(0,10);
  const todayMerges = data.team?.prs_per_day?.[today] || 0;
  function save() {
    const champion = data.podium?.[0];
    if (!champion) return;
    const next = [{key, repo:data.meta.repo, date:data.meta.generated_at, days:data.meta.window_days, champion:champion.user, score:champion.value, prs:total}, ...seasons.filter(s => s.key !== key)].slice(0,100);
    try { localStorage.setItem(storageKey,JSON.stringify(next)); setSeasons(next); setSaveError(""); }
    catch { setSaveError("Browser storage is unavailable. Snapshot could not be saved."); }
  }
  return <section className="panel ws-panel"><h2>Team challenges</h2><p className="sub">Progress for the selected window. Goals are shared by the whole team.</p>
    <div className="ws-daily"><Target size={18}/><div><b>Daily challenge · Ship 3 PRs</b><small>{todayMerges} merged today (IST)</small></div><span>{todayMerges >= 3 ? "Completed" : `${todayMerges}/3`}</span></div>
    <div className="ws-goals">{goals.map(g => <div key={g.label}><Target size={18}/><h3>{g.label}</h3><p>{g.value} / {g.target} {g.unit}</p><i><em style={{width:`${Math.min(100,g.value/g.target*100)}%`}}/></i>{g.value >= g.target && <small>Goal completed</small>}</div>)}</div>
    <div className="ws-section-head"><div><h2>Hall of fame</h2><p className="sub">Save the current standings to this browser as a season snapshot.</p></div>
      <button className="ws-button" onClick={save} disabled={!data.podium?.length || saved}><Trophy size={16}/> {saved ? "Snapshot saved" : "Save snapshot"}</button></div>
    {saveError && <p role="alert">{saveError}</p>}
    <ul className="ws-list">{seasons.filter(s => s.repo === data.meta.repo).map(s => <li key={s.key}><span>🏆 {s.champion} · {new Date(s.date).toLocaleDateString()} · {s.days} days</span><b>{fmt(s.score)} pts</b></li>)}</ul>
    {!seasons.some(s => s.repo === data.meta.repo) && <p className="ws-muted">No snapshots saved for this repository.</p>}
    <h3>Friendly matchups</h3><p className="ws-muted">Compare contributors in the current window.</p>
    <Matchup data={data} people={people} onProfile={onProfile}/>
  </section>;
}
function Matchup({ data, people, onProfile }) {
  const [a,setA] = useState(people[0] || "");
  const [b,setB] = useState(people[1] || "");
  const entries = data.leaderboards?.points?.breakdown || {};
  if (people.length < 2) return <p>Two contributors are needed for a matchup.</p>;
  return <div className="ws-match">{[[a,setA],[b,setB]].map(([u,set],i) => <div key={i}><select aria-label={i ? "Second contributor" : "First contributor"} value={u} onChange={e => set(e.target.value)}>{people.map(p => <option key={p}>{p}</option>)}</select>
    <strong>{fmt(entries[u]?.score)} pts</strong><button className="ws-button" onClick={() => onProfile(u)}>View profile</button></div>)}</div>;
}
export default function Workspace({ data, web, initialUser, initialTab }) {
  const people = useMemo(() => (data.leaderboards?.points?.ranking || []).map(r => r.user), [data]);
  const [user,setUser] = useState(initialUser || people[0] || "");
  const [tab,setTab] = useState(initialTab || "profile");
  const openProfile = u => { setUser(u); setTab("profile"); };
  return <div className="workspace-view"><div className="ws-tabs" role="tablist" aria-label="Explore workspace">
    {tabs.map(([id,label,Icon]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon size={16}/>{label}</button>)}
  </div>
    {tab === "profile" && <Profile data={data} user={user} setUser={setUser} people={people}/>}
    {tab === "network" && <NetworkView data={data} people={people} onProfile={openProfile}/>}
    {tab === "timeline" && <Timeline data={data} web={web}/>}
    {tab === "quests" && <Goals data={data} people={people} onProfile={openProfile}/>}
  </div>;
}

export function TeamPulse({ data }) {
  const [selected,setSelected] = useState("");
  const [seasons] = useState(readSeasons);
  const end = new Date(new Date(data.meta.generated_at).getTime() + 19800000);
  const midnight = Date.UTC(end.getUTCFullYear(),end.getUTCMonth(),end.getUTCDate());
  const days = Array.from({length: data.meta.window_days}, (_,i) => {
    const day = new Date(midnight - (data.meta.window_days-1-i)*86400000).toISOString().slice(0,10);
    return [day,data.team?.prs_per_day?.[day] || 0];
  });
  const max = Math.max(1,...days.map(([,v]) => v));
  const previous = seasons.find(s => s.repo === data.meta.repo && s.days === data.meta.window_days && s.date < data.meta.generated_at.slice(0,10));
  const current = data.meta.merged_prs_analyzed;
  function download() {
    const top = (data.podium || []).map((p,i) => `${i+1}. ${p.user}: ${p.value} points`).join("\n");
    const report = `PR Arena team report\nRepository: ${data.meta.repo}\nWindow: ${data.meta.window_days} days\nGenerated: ${data.meta.generated_at}\nMerged PRs: ${current}\nMedian time to merge: ${fmt(data.team?.median_hrs_to_merge)} hours\n\nLeaderboard\n${top}\n`;
    const url = URL.createObjectURL(new Blob([report],{type:"text/plain"}));
    const a = document.createElement("a"); a.href = url; a.download = "pr-arena-team-report.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  return <section className="panel ws-panel ws-pulse"><div className="ws-section-head"><div><h2>Activity pulse</h2><p className="sub">Daily merges in the selected window · IST</p></div><button className="ws-button" onClick={download}>Download report</button></div>
    <div className="ws-heatmap">{days.map(([day,n]) => <button key={day} title={`${day}: ${n} merged`} aria-label={`${day}, ${n} merged`} aria-pressed={selected === day} onClick={() => setSelected(day)} style={{"--heat": n ? 20+75*n/max : 0}} />)}</div>
    <p className="ws-muted">{selected ? `${selected}: ${data.team?.prs_per_day?.[selected] || 0} merged PRs` : "Select a day to inspect activity."}</p>
    {previous && <p className="ws-comparison">Compared with saved snapshot from {new Date(previous.date).toLocaleDateString()}: {current-previous.prs >= 0 ? "+" : ""}{current-previous.prs} merged PRs.</p>}
  </section>;
}
