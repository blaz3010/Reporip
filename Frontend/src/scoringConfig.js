const profiles = {
  balanced: { label: "Balanced", weights: {} },
  delivery: { label: "Delivery focused", weights: { merged_pr: 8, small_pr: 4, fast_review: 2, oversized_pr: 5, review_given: 2 } },
  collaboration: { label: "Collaboration focused", weights: { review_given: 6, inline_feedback: 3, fast_review: 2, merged_pr: 4, unreviewed_merge: 5 } },
};

export const presets = profiles;
export const themes = {
  violet: { label: "Violet", accent: "#6355d9", soft: "#eeecff" },
  blue: { label: "Ocean", accent: "#2463b9", soft: "#e7f0ff" },
  teal: { label: "Jade", accent: "#087c70", soft: "#e1f5ef" },
  amber: { label: "Amber", accent: "#a65b0b", soft: "#fff1d9" },
};

export function defaultConfig(theme = "violet", preset = "balanced") {
  return { theme, preset, weights: {} };
}

export function readConfig(repo, fallback) {
  try {
    const config = JSON.parse(localStorage.getItem("pr-arena-configs") || "{}")[repo];
    return config ? { ...fallback, ...config, weights: config.weights || {} } : fallback;
  } catch { return fallback; }
}
export function saveConfig(repo, config) {
  try {
    const all = JSON.parse(localStorage.getItem("pr-arena-configs") || "{}");
    all[repo] = config;
    localStorage.setItem("pr-arena-configs", JSON.stringify(all));
  } catch { /* Preferences remain available for this session. */ }
}
export function rulePoints(rule, config) {
  const magnitude = config.weights[rule.id] ?? profiles[config.preset]?.weights[rule.id] ?? Math.abs(rule.points);
  return (rule.kind === "penalty" ? -1 : 1) * Math.max(0, Math.min(20, Number(magnitude) || 0));
}
export function rescore(data, config) {
  if (!data) return null;
  const rules = data.scoring_rules || [];
  const byId = Object.fromEntries(rules.map(r => [r.id, r]));
  const original = data.leaderboards?.points;
  if (!original) return data;
  const breakdown = {}, rewards = {}, penalties = {};
  for (const [user, entry] of Object.entries(original.breakdown || {})) {
    let earned = 0, lost = 0;
    const hits = {}, good = {}, bad = {};
    for (const [id, hit] of Object.entries(entry.rules || {})) {
      const points = byId[id] ? rulePoints(byId[id], config) * hit.count : hit.points;
      hits[id] = { ...hit, points };
      if (points > 0) { earned += points; good[id] = points; }
      if (points < 0) { lost -= points; bad[id] = -points; }
    }
    breakdown[user] = { ...entry, rules: hits, earned, lost, score: earned - lost };
    rewards[user] = good;
    if (Object.keys(bad).length) penalties[user] = bad;
  }
  let previous, rank = 0;
  const ranking = Object.entries(breakdown).sort(([a,x],[b,y]) => y.score-x.score || (a < b ? -1 : a > b ? 1 : 0))
    .map(([user, entry], i) => {
      if (entry.score !== previous) rank = i+1;
      previous = entry.score;
      return { user, rank, value: entry.score };
    });
  return { ...data, scoring_rules: rules.map(r => ({ ...r, points: rulePoints(r, config) })),
    podium: ranking.slice(0,3), leaderboards: { ...data.leaderboards,
      points: { ...original, ranking, breakdown, rewards, penalties } } };
}
