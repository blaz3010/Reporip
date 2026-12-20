import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

test("workspace screens render from a bundled snapshot", async () => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    server: { middlewareMode:true, hmr:false, watch:null },
    appType:"custom",
  });
  try {
    const app = await server.ssrLoadModule("/src/App.jsx");
    const workspace = await server.ssrLoadModule("/src/Workspace.jsx");
    const studio = await server.ssrLoadModule("/src/Studio.jsx");
    const data = JSON.parse(readFileSync(new URL("./fixtures/immich.json",import.meta.url),"utf8"));
    const config = {theme:"violet",preset:"balanced",weights:{}};
    for (const [component,props] of [
      [app.default,{}], [workspace.default,{data}], [workspace.TeamPulse,{data}],
      [workspace.FlowInsights,{data}], [workspace.ActivityFeed,{data,api:"/api"}],
      [workspace.HistoryTrend,{data}], [workspace.WeeklyBrief,{data}], [studio.Studio,{base:data,config}],
      [studio.Story,{data,config,onClose:()=>{}}],
    ]) {
      assert.ok(renderToStaticMarkup(createElement(component,props)).length > 100);
    }
  } finally { await server.close(); }
});
