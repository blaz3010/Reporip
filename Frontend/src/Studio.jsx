import { Download, Play, RotateCcw } from "lucide-react";
import { presets, rulePoints, themes } from "./scoringConfig";
import "./Studio.css";

export function Studio({ base, config, onConfig, onReset, onStory, onReport }) {
  return <section className="panel studio">
    <div className="ws-section-head"><div><h2>Workspace settings</h2><p className="sub">Tune this repository's experience. Changes apply immediately in this browser.</p></div>
      <button className="ws-button" onClick={onReset}><RotateCcw size={15}/> Reset</button></div>
    <h3>Visual theme</h3>
    <div className="theme-options">{Object.entries(themes).map(([id,t]) => <button key={id} aria-pressed={config.theme === id} onClick={() => onConfig({...config,theme:id})}>
      <i style={{background:t.accent}}/>{t.label}</button>)}</div>
    <h3>Scoring preset</h3>
    <div className="theme-options">{Object.entries(presets).map(([id,p]) => <button key={id} aria-pressed={config.preset === id && !Object.keys(config.weights).length} onClick={() => onConfig({...config,preset:id,weights:{}})}>{p.label}</button>)}</div>
    <p className="ws-muted">Adjust each rule from 0 to 20 points. Zero disables its score impact. Clean PR rates retain the original rule definitions.</p>
    <div className="rule-editor">{(base.scoring_rules || []).map(r => <label key={r.id}>
      <span><b>{r.label}</b><small>{r.side} · {r.kind}</small></span>
      <input type="number" min="0" max="20" step="1" value={Math.abs(rulePoints(r,config))} onChange={e => {
        const n = Math.max(0,Math.min(20,Math.round(Number(e.target.value) || 0)));
        onConfig({...config,weights:{...config.weights,[r.id]:n}});
      }}/><em>{r.kind === "penalty" ? "−" : "+"}</em>
    </label>)}</div>
    <div className="studio-actions"><button className="ws-button" onClick={onStory}><Play size={15}/> Present story</button>
      <button className="ws-button" onClick={onReport}><Download size={15}/> Download PDF</button></div>
  </section>;
}

export { Story } from "./StoryPlayer";
