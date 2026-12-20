import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultConfig, rescore } from "../src/scoringConfig.js";
import { buildReport } from "../src/report.js";
import { buildStory } from "../src/storyData.js";

const demo = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url),"utf8"));

test("snapshot fixtures have consistent default scores", () => {
  for (const name of ["immich","next.js","vscode"]) {
    const base=demo(name), result=rescore(base,defaultConfig());
    assert.equal(base.meta.demo.sample,true);
    assert.equal(base.meta.merged_prs_analyzed,12);
    assert.deepEqual(result.podium,base.podium);
    for (const entry of Object.values(result.leaderboards.points.breakdown))
      assert.equal(entry.score,entry.earned-entry.lost);
  }
});
test("custom weights change scores without mutating the source", () => {
  const base=demo("immich"), config={...defaultConfig(),weights:{merged_pr:20}};
  const result=rescore(base,config);
  assert.notDeepEqual(result.podium,base.podium);
  for (const [user,entry] of Object.entries(base.leaderboards.points.breakdown)) {
    const changed=result.leaderboards.points.breakdown[user];
    assert.equal(changed.score-entry.score,(entry.rules.merged_pr?.count || 0)*15);
  }
});
test("PDF has valid cross-reference offsets and two pages", () => {
  const pdf=buildReport(demo("immich"),defaultConfig());
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.match(pdf,/\/Count 2/);
  const offset=Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(offset,offset+4),"xref");
  assert.equal(Buffer.byteLength(pdf),pdf.length);
});

test("story covers delivery, review, scoring and individual journeys", () => {
  const slides=buildStory(demo("immich"),defaultConfig());
  assert.ok(slides.length >= 20);
  assert.equal(slides.at(-1).chapter,"Closing");
  for (const chapter of ["Opening","Delivery","Review","Standings","Contributor profiles","PR journeys"])
    assert.ok(slides.some(s => s.chapter === chapter));
  assert.ok(slides.every(s => s.title && s.text && Array.isArray(s.items)));
});

test("story handles empty optional analytics", () => {
  const slides=buildStory({meta:{window_days:7,merged_prs_analyzed:0}},defaultConfig());
  assert.ok(slides.length >= 15);
  assert.ok(slides.every(s => !s.text.includes("NaN")));
});
