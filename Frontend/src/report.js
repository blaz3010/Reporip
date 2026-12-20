// A small, dependency-free PDF writer using standard PDF fonts and vector shapes.
const ascii = value => String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g,"")
  .replace(/[\u2010-\u2015\u2212]/g,"-").replace(/[\u2018\u2019]/g,"'")
  .replace(/[^\x20-\x7e]/g,"?").replace(/[\\()]/g,"\\$&");
const rgb = hex => [1,3,5].map(i => (parseInt(hex.slice(i,i+2),16)/255).toFixed(3)).join(" ");
const shorten = (s,n) => String(s ?? "").length > n ? String(s).slice(0,n-3)+"..." : String(s ?? "");

export function buildReport(data, config, accent = "#6355d9") {
  const pages = [];
  let ops = [];
  const rect = (x,y,w,h,c) => ops.push(`${rgb(c)} rg ${x} ${y} ${w} ${h} re f`);
  const text = (x,y,size,value,color="#20253b",bold=false) =>
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb(color)} rg 1 0 0 1 ${x} ${y} Tm (${ascii(value)}) Tj ET`);
  const footer = n => {
    rect(42,37,528,1,"#dfe2ed");
    text(42,22,9,"PR ARENA  /  Engineering report","#626b82");
    text(531,22,9,`Page ${n}`,"#626b82");
  };
  const heading = (kicker,title) => {
    rect(0,680,612,112,"#262344"); rect(0,675,612,5,accent);
    text(42,754,10,kicker,"#d5d0ff",true);
    text(42,714,25, title,"#ffffff",true);
  };
  const repo = data.meta.repo.replace(/^https?:\/\/github.com\//,"");
  heading("PR ARENA  /  TEAM BRIEF",shorten(repo,38));
  text(42,652,11,`Window: ${data.meta.window_days} days  |  Generated: ${data.meta.generated_at.slice(0,10)}`,"#626b82");
  text(42,632,10,data.meta.demo?.sample ? "Curated public PR sample - not a complete 30-day population." : "Repository analysis snapshot.","#626b82");
  if (data.meta.demo?.sample) text(42,616,10,"CI status and full issue links are unavailable for this sample.","#626b82");
  const stats = [["Merged PRs",data.meta.merged_prs_analyzed],["Median merge",data.team?.median_hrs_to_merge == null ? "N/A" : data.team.median_hrs_to_merge+" h"],["Contributors",Object.keys(data.leaderboards?.points?.breakdown || {}).length]];
  stats.forEach(([label,value],i) => {
    const x=42+i*178; rect(x,533,166,65,"#f1f0fb");
    text(x+12,568,20,value,accent,true); text(x+12,548,10,label,"#626b82");
  });
  text(42,499,16,"Leaderboard","#20253b",true);
  text(42,480,10,`Scoring preset: ${config.preset}  |  Custom weights: ${Object.keys(config.weights || {}).length}`,"#626b82");
  const rows=(data.leaderboards?.points?.ranking || []).slice(0,10);
  const max=Math.max(1,...rows.map(r=>Math.abs(r.value)));
  rows.forEach((r,i) => {
    const y=451-i*31; if(i%2===0) rect(42,y-8,528,29,"#f7f8fc");
    text(50,y+2,11,`#${r.rank}`,"#626b82"); text(86,y+2,11,shorten(r.user,25),"#20253b",true);
    rect(295,y,190,5,"#e4e5ee");
    if(r.value) rect(295,y,190*Math.abs(r.value)/max,5,r.value < 0 ? "#b65336" : accent);
    text(495,y+2,11,`${r.value} pts`,"#20253b",true);
  });
  const edges=data.workspace?.collaboration || [];
  text(42,112,11,`Human PR reviews recorded: ${edges.reduce((n,e)=>n+e.count,0)}`,"#626b82");
  text(42,94,10,"Bars show absolute point magnitude. Negative scores are shown in coral.","#626b82");
  footer(1); pages.push(ops.join("\n")); ops=[];
  heading("PR ARENA  /  METHODOLOGY","Scoring rules");
  text(42,648,11,"Points per matching rule. Zero means the rule has no score impact.","#626b82");
  (data.scoring_rules || []).forEach((r,i) => {
    const y=618-i*24;
    if(y<55) return;
    if(i%2===0) rect(42,y-7,528,23,"#f7f8fc");
    text(51,y+1,11,shorten(r.label,48),"#20253b",true);
    text(393,y+1,10,r.side,"#626b82");
    text(510,y+1,11,(r.points>0?"+":"")+r.points,r.points<0?"#b65336":accent,true);
  });
  footer(2); pages.push(ops.join("\n"));
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
  const kids=[];
  pages.forEach(stream => {
    const page=objects.length+1, content=page+1; kids.push(`${page} 0 R`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects[1]=`<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;
  let pdf="%PDF-1.4\n", offsets=[0];
  objects.forEach((obj,i) => { offsets.push(pdf.length); pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`; });
  const xref=pdf.length;
  pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach(n => { pdf+=`${String(n).padStart(10,"0")} 00000 n \n`; });
  return pdf+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
export function downloadReport(data, config, accent) {
  const url=URL.createObjectURL(new Blob([buildReport(data,config,accent)],{type:"application/pdf"}));
  const a=document.createElement("a");
  a.href=url; a.download=`pr-arena-${data.meta.repo.split("/").pop().replace(/[^a-z0-9.-]/gi,"-")}.pdf`;
  a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
}
