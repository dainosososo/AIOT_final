/**
 * bridge.mjs — 讓 Python 評估腳本執行「實際上線的」TypeScript 程式碼。
 * 用 esbuild（vite 內含）即時打包 web/src 與 web/api，逐行讀 stdin 的 JSON 要求、逐行回 JSON。
 *   {op:"meta"}                          → 系統提示詞與工具定義
 *   {op:"tool", name, input, role}       → 執行 llmAgent.ts 的 runTool
 *   {op:"plan", query, role}             → 執行離線規則 Planner（agentPlanner.ts）
 */
import { createRequire } from 'node:module';
import { readFile, mkdtemp } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = process.env.LABSTEWARD_WEB ? path.resolve(process.env.LABSTEWARD_WEB) : path.join(here, '..', 'web');
const deps = process.env.LABSTEWARD_DEPS ? path.resolve(process.env.LABSTEWARD_DEPS) : web;
const esbuild = createRequire(path.join(deps, 'package.json'))('esbuild');
const j = (p) => JSON.stringify(path.join(web, p));
// 只在打包時補上 export，正式程式碼不變
const expose = { name: 'expose', setup(b) {
  b.onLoad({ filter: /(llmAgent|[\\/]api[\\/]agent)\.ts$/ }, async (a) => ({
    contents: (await readFile(a.path, 'utf8')) + (a.path.includes('llmAgent') ? '\nexport { runTool };' : '\nexport { SYSTEM_PROMPT, TOOLS };'),
    loader: 'ts' }));
} };
const out = path.join(await mkdtemp(path.join(os.tmpdir(), 'labsteward-')), 'b.mjs');
await esbuild.build({
  stdin: { contents: `export { runTool } from ${j('src/engine/llmAgent.ts')}; export { runPlannerAgent } from ${j('src/engine/agentPlanner.ts')};
    export { INITIAL_ASSETS } from ${j('src/data/seedData.ts')}; export { SYSTEM_PROMPT, TOOLS } from ${j('api/agent.ts')};`, resolveDir: web, loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: out, plugins: [expose], logLevel: 'error',
  nodePaths: [path.join(deps, 'node_modules')], banner: { js: "import{createRequire as __c}from'module';const require=__c(import.meta.url);" },
});
const m = await import(pathToFileURL(out).href);
for await (const line of readline.createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const r = JSON.parse(line); let o;
  const ctx = { role: r.role, assets: structuredClone(m.INITIAL_ASSETS) };
  if (r.op === 'meta') o = { system: m.SYSTEM_PROMPT, tools: m.TOOLS };
  else if (r.op === 'tool') { const t = m.runTool(r.name, r.input ?? {}, ctx); o = { result: t.result, isError: !!t.isError }; }
  else o = m.runPlannerAgent(r.query, ctx);
  process.stdout.write(JSON.stringify(o) + '\n');
}
