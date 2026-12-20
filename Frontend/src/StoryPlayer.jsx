import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BarChart3, Clock, Download, GitPullRequest, Pause, Play, Sparkles, Trophy, Users, X } from "lucide-react";
import { buildStory } from "./storyData";

const DURATION = 11000;
const chapters = ["Opening","Delivery","Review","Standings","Contributor profiles","PR journeys","Closing"];
const chapterIcons = [Sparkles,Clock,Users,Trophy,Users,GitPullRequest,BarChart3];

export function Story({ data, config, onClose, onReport }) {
  const slides=useMemo(() => buildStory(data,config),[data,config]);
  const [step,setStep]=useState(0);
  const [auto,setAuto]=useState(() => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible,setVisible]=useState(true);
  const dialog=useRef(null), close=useRef(null);
  const slide=slides[step], chapter=chapters.indexOf(slide.chapter);
  const slideStarted=useRef(null);
  const ChapterIcon=chapterIcons[chapter] || BarChart3;
  const max=Math.max(1,...slide.items.map(x => Math.abs(x.value || 0)));
  function go(n) { setAuto(false); setStep(Math.max(0,Math.min(slides.length-1,n))); }
  function togglePlayback() {
    if (auto) { setAuto(false); }
    else { slideStarted.current=Date.now(); setAuto(true); }
  }
  useEffect(() => { slideStarted.current=Date.now(); },[step]);
  useEffect(() => {
    const previous=document.activeElement, overflow=document.body.style.overflow;
    document.body.style.overflow="hidden"; close.current?.focus();
    const visibility=() => setVisible(!document.hidden);
    document.addEventListener("visibilitychange",visibility);
    return () => { document.body.style.overflow=overflow; document.removeEventListener("visibilitychange",visibility); previous?.focus?.(); };
  },[]);
  useEffect(() => {
    if (!auto || !visible) return;
    const delay=Math.max(0,DURATION-(Date.now()-(slideStarted.current ?? Date.now())));
    const timer=setTimeout(() => {
      if (step === slides.length-1) onClose();
      else setStep(step+1);
    },delay);
    return () => clearTimeout(timer);
  },[auto,visible,step,slides.length,onClose]);
  useEffect(() => {
    const key=e => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if (!(e.target instanceof HTMLSelectElement) && e.key === "ArrowRight") { e.preventDefault(); setAuto(false); setStep(s => Math.min(slides.length-1,s+1)); }
      if (!(e.target instanceof HTMLSelectElement) && e.key === "ArrowLeft") { e.preventDefault(); setAuto(false); setStep(s => Math.max(0,s-1)); }
      if (e.key === "Tab") {
        const items=[...(dialog.current?.querySelectorAll("button:not(:disabled), select:not(:disabled)") || [])];
        if (!items.length) return;
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1).focus(); }
        else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus(); }
      }
    };
    window.addEventListener("keydown",key);
    return () => window.removeEventListener("keydown",key);
  },[slides.length,onClose]);
  return <div ref={dialog} className="story-overlay story-player" role="dialog" aria-modal="true" aria-label="Repository story"
    style={{"--story-duration":`${DURATION}ms`}}>
    <div className="story-top">
      <span><Sparkles size={16}/> PR ARENA / REPOSITORY STORY</span>
      <button ref={close} onClick={onClose}><X size={17}/> Skip to stats</button>
    </div>
    <div className="story-progress" aria-label={`Slide ${step+1} of ${slides.length}`}>
      <div style={{width:`${100*(step+1)/slides.length}%`}}/>
    </div>
    <div className="story-stage" key={step} aria-live={auto ? "off" : "polite"}>
      <div className="story-copy">
        <span>Chapter {chapter+1} · {slide.chapter}</span>
        <h2>{slide.title}</h2><p>{slide.text}</p>
        {step === slides.length-1 && <button className="story-download" onClick={onReport}><Download size={16}/> Download PDF</button>}
      </div>
      <div className="story-stat">
        <div className="story-stat-icon"><ChapterIcon size={23}/></div>
        <strong>{slide.metric}</strong><small>{slide.label}</small>
        {!!slide.items.length && <div className="story-bars">{slide.items.map((item,i) => <div className="story-bar" key={item.label}>
          <div><span>{item.label}</span><b>{Number(item.value || 0).toLocaleString(undefined,{maximumFractionDigits:1})} {item.unit}</b></div>
          <i><em style={{width:`${100*Math.abs(item.value || 0)/max}%`,animationDelay:`${150+i*90}ms`}}/></i>
        </div>)}</div>}
      </div>
    </div>
    <div className="story-bottom">
      <div className="story-position"><b>{String(step+1).padStart(2,"0")} / {slides.length}</b>
        <label>Chapter <select value={slide.chapter} onChange={e => go(slides.findIndex(s => s.chapter === e.target.value))}>
          {chapters.filter(c => slides.some(s => s.chapter === c)).map(c => <option key={c}>{c}</option>)}
        </select></label>
      </div>
      <div className="story-controls">
        <button onClick={togglePlayback} aria-label={auto ? "Pause story" : "Play story"}>{auto ? <Pause size={17}/> : <Play size={17}/>} {auto ? "Pause" : "Play"}</button>
        <button disabled={!step} onClick={() => go(step-1)}><ArrowLeft size={17}/> Back</button>
        <button onClick={() => step === slides.length-1 ? onClose() : go(step+1)}>
          {step === slides.length-1 ? "View stats" : <>Next <ArrowRight size={17}/></>}
        </button>
      </div>
    </div>
    {auto && visible && <div className="story-timer" key={step}><i/></div>}
  </div>;
}
