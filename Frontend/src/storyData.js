const number = n => n == null || !Number.isFinite(Number(n)) ? "Unavailable" : Number(n).toLocaleString(undefined,{maximumFractionDigits:1});
const hours = n => n == null ? "Unavailable" : `${number(n)} h`;
function median(values) {
  const a=values.filter(n => n != null && Number.isFinite(n)).sort((x,y) => x-y);
  if (!a.length) return null;
  const m=Math.floor(a.length/2);
  return a.length%2 ? a[m] : (a[m-1]+a[m])/2;
}
export function buildStory(data,config) {
  const team=data.team || {}, meta=data.meta || {};
  const board=data.leaderboards?.points || {}, ranking=board.ranking || [], entries=board.breakdown || {};
  const timeline=data.workspace?.timeline || [], edges=data.workspace?.collaboration || [];
  const total=meta.merged_prs_analyzed || 0, people=Object.keys(entries).length;
  const reviewed=Math.max(0,total-(team.prs_never_human_reviewed || 0));
  const reviews=edges.reduce((n,e) => n+e.count,0);
  const daily=Object.entries(team.prs_per_day || {}).sort(([a],[b]) => a.localeCompare(b));
  const busiest=[...daily].sort((a,b) => b[1]-a[1])[0];
  const rules=Object.fromEntries((data.scoring_rules || []).map(r => [r.id,r]));
  const hits={};
  for (const entry of Object.values(entries)) for (const [id,hit] of Object.entries(entry.rules || {})) {
    const row=hits[id] ||= {label:rules[id]?.label || id,points:0,count:0};
    row.points+=hit.points; row.count+=hit.count;
  }
  const good=Object.values(hits).filter(r => r.points>0).sort((a,b) => b.points-a.points);
  const costs=Object.values(hits).filter(r => r.points<0).sort((a,b) => a.points-b.points);
  const top=ranking[0], pair=edges[0];
  const bars=(rows,unit="") => rows.map(([label,value]) => ({label,value,unit}));
  const slides=[];
  const add=(chapter,title,text,metric,label,items=[]) => slides.push({chapter,title,text,metric,label,items});
  add("Opening","Inside this repository",`A guided look at ${meta.repo || "the repository"} across a ${meta.window_days || 0}-day analysis window. We'll follow delivery, reviews and team contributions.`,number(total),"Merged PRs");
  add("Opening","The people behind the work",`${number(people)} contributors appear in the scoring breakdown. Contributors can earn points through authoring or reviewing.`,number(people),"Contributors",bars(ranking.slice(0,5).map(r => [r.user,r.value]),"pts"));
  add("Opening","What this story measures",`This analysis covers merged pull requests and their recorded reviews in the selected window. The current scoring configuration is ${config.preset || "balanced"}${Object.keys(config.weights || {}).length ? " with custom weights" : ""}.`,`${meta.window_days} days`,"Analysis window");
  add("Delivery","Delivery at a glance",`${number(total)} pull requests were merged in the window. Daily activity provides context for the pace of delivery.`,number(total),"Merged PRs",bars(daily.slice(-7), "PRs"));
  add("Delivery","Time from open to merge",`The median time from opening to merging was ${hours(team.median_hrs_to_merge)}. A median describes the middle PR in the analyzed set.`,hours(team.median_hrs_to_merge),"Median merge time");
  add("Delivery","The busiest recorded day",busiest ? `${busiest[0]} had the most recorded merges, with ${busiest[1]} PRs. Daily grouping uses IST.` : "No daily merge counts were available.",busiest ? number(busiest[1]) : "Unavailable","Merges on busiest day",bars(daily.slice(-7),"PRs"));
  add("Delivery","The size of changes",`The median change size among the ${timeline.length} recent timeline PRs was ${number(median(timeline.map(p => p.lines)))} real lines. Generated files are excluded where identified.`,number(median(timeline.map(p => p.lines))),"Median sampled lines");
  add("Delivery","Recent merge timing",`These recent merges show how much time individual changes spent open. The timeline contains up to 100 merged PRs.`,"PR journey","Recent merge durations",
    bars(timeline.slice(0,5).map(p => [`#${p.number}`,p.merge_hours]),"h"));
  add("Review","Human review coverage",`${number(reviewed)} of ${number(total)} merged PRs had a recorded human review. Coverage is based on the review data available to the analysis.`,total ? `${number(100*reviewed/total)}%` : "Unavailable","Human-reviewed PRs",bars([["Reviewed",reviewed],["No human review",total-reviewed]],"PRs"));
  add("Review","Waiting for the first review",`The median time to first human review was ${hours(team.median_hrs_to_first_review)}. PRs without a human review are excluded from this timing measure.`,hours(team.median_hrs_to_first_review),"Median first review");
  const timed=timeline.filter(p => p.first_review_hours != null && p.first_review_hours <= p.merge_hours);
  const before=median(timed.map(p => p.first_review_hours)), after=median(timed.map(p => p.merge_hours-p.first_review_hours));
  add("Review","Where time is spent",`For ${timed.length} recent reviewed PRs, compare the median time before and after the first review. The stages may include waiting and revision work.`,before == null ? "Unavailable" : hours(before>after ? before : after),"Longer median stage",
    bars([["Before first review",before || 0],["After first review",after || 0]],"h"));
  add("Review","Review connections",`${number(reviews)} human PR reviews connected authors and reviewers. The network contains ${new Set(edges.flatMap(e => [e.reviewer,e.author])).size} distinct people.`,number(reviews),"Recorded PR reviews",
    bars(edges.slice(0,5).map(e => [`${e.reviewer} → ${e.author}`,e.count]),"reviews"));
  add("Review","A close look at collaboration",pair ? `${pair.reviewer} reviewed ${pair.author}'s PRs ${pair.count} times. This is the strongest directed connection in the recorded network.` : "No human review connections were recorded.",pair ? number(pair.count) : "Unavailable","Reviews on strongest connection");
  add("Standings","The current leader",top ? `${top.user} leads the points table with ${number(top.value)} net points. Scores reflect the configured rewards and penalties.` : "No contributors qualified for the points table.",top?.user || "Unavailable","Leaderboard leader",
    bars(ranking.slice(0,5).map(r => [r.user,Math.abs(r.value)]),"|pts|"));
  add("Standings","How points are earned",good.length ? `${good[0].label} contributed ${number(good[0].points)} points across ${number(good[0].count)} matches, the largest positive rule contribution.` : "No positive rule contributions were recorded.",good.length ? `+${number(good[0].points)}` : "Unavailable","Largest reward contribution",
    bars(good.slice(0,5).map(r => [r.label,r.points]),"pts"));
  add("Standings","Where points were lost",costs.length ? `${costs[0].label} accounted for ${number(-costs[0].points)} lost points. Rule penalties are heuristics that can help identify topics for discussion.` : "No scoring penalties were recorded under the current configuration.",costs.length ? `−${number(-costs[0].points)}` : "0","Largest penalty contribution",
    bars(costs.slice(0,5).map(r => [r.label,-r.points]),"pts"));
  add("Standings","The award cabinet",`The analysis produced ${Object.keys(data.awards || {}).length} award categories with qualifying contributors. Awards highlight different activity patterns.`,number(Object.keys(data.awards || {}).length),"Award categories",
    bars(Object.values(data.awards || {}).slice(0,5).map(a => [a.title,a.winners?.length || 0]),"winners"));
  for (const r of ranking.slice(0,3)) {
    const e=entries[r.user] || {};
    add("Contributor profiles",`Meet ${r.user}`,`Rank ${r.rank} with ${number(r.value)} net points. Their breakdown includes ${number(e.pr_count || 0)} authored merges and ${number(e.earned || 0)} earned points.`,`${number(r.value)} pts`,"Net score",
      bars([["Earned",e.earned || 0],["Lost",e.lost || 0]],"pts"));
  }
  for (const p of timeline.slice(0,3)) {
    add("PR journeys",`PR #${p.number}`,`${p.title} · authored by ${p.author}. This PR merged after ${hours(p.merge_hours)} and changed ${number(p.lines)} real lines.`,hours(p.merge_hours),"Open to merge",
      p.first_review_hours == null ? [] : bars([["Before first review",p.first_review_hours],["After first review",Math.max(0,p.merge_hours-p.first_review_hours)]],"h"));
  }
  add("Closing","The team picture",`The window brought together ${number(total)} merges, ${number(reviewed)} human-reviewed PRs and ${number(people)} contributors. Explore the full tables to inspect the details behind these totals.`,number(total),"Merged PRs",
    bars([["Human reviewed",reviewed],["No human review",total-reviewed]],"PRs"));
  add("Closing","Continue to the dashboard","The rankings, trophy cabinet, team insights and contributor profiles are ready. You can adjust scoring rules and replay this story at any time.","Explore","Full statistics");
  return slides.map((slide,i) => ({...slide,index:i}));
}
