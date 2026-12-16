// p50/p95 of one render against a generated ~20 MB transcript. Run `npm run build` first.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "slk-bench-"));
const transcript = join(dir, "t.jsonl");
const lines = [];
for (let i = 0; i < 40000; i++) {
  lines.push(JSON.stringify({ type: "assistant", message: { model: "claude-opus-5-5", content: [{ type: "tool_use", id: `t${i}`, name: "Read", input: { file_path: `/x/${i}.ts`, pad: "x".repeat(300) } }] } }));
  lines.push(JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: `t${i}`, content: "ok" }] } }));
}
writeFileSync(transcript, `${lines.join("\n")}\n`);
const input = JSON.stringify({ session_id: "bench", transcript_path: transcript, model: { display_name: "Opus 5" }, cwd: dir, workspace: { current_dir: dir }, cost: { total_cost_usd: 1.2 }, context_window: { used_percentage: 41, context_window_size: 200000, total_input_tokens: 82000 } });
const env = { ...process.env, STATUSLINE_KIT_CACHE: join(dir, "cache"), STATUSLINE_KIT_CONFIG: join(dir, "cfg") };
const times = [];
for (let i = 0; i < 25; i++) {
  const t = performance.now();
  spawnSync(process.execPath, ["dist/statusline-kit.mjs"], { input, env });
  times.push(performance.now() - t);
}
times.sort((a, b) => a - b);
const p = (q) => times[Math.min(times.length - 1, Math.floor(times.length * q))];
console.log(`render p50 ${p(0.5).toFixed(0)} ms, p95 ${p(0.95).toFixed(0)} ms (first run parses the transcript, later runs read only new bytes)`);
if (p(0.95) > 150) {
  console.error("p95 above 150 ms");
  process.exit(1);
}
