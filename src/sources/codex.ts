import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { codexDir } from "../paths.ts";
import { incremental } from "./tail.ts";

export interface CodexTail {
  cwd: string;
  model: string;
  used: number;
  window: number;
  version: string;
}

const init = (): CodexTail => ({ cwd: "", model: "", used: 0, window: 0, version: "" });
type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});

export function step(s: CodexTail, row: Obj): void {
  const p = o(row.payload);
  if (row.type === "session_meta") {
    s.cwd = String(p.cwd ?? s.cwd);
    s.version = String(p.cli_version ?? s.version);
  } else if (row.type === "turn_context" && typeof p.model === "string") s.model = p.model;
  else if (row.type === "event_msg" && p.type === "token_count") {
    const info = o(p.info);
    const last = Number(o(info.last_token_usage).input_tokens ?? 0);
    if (last > 0) s.used = last;
    if (Number(info.model_context_window) > 0) s.window = Number(info.model_context_window);
  }
}

function files(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/^rollout-.*\.jsonl$/.test(n)) out.push(p);
  }
  return out;
}

function firstCwd(file: string): string {
  const buf = Buffer.alloc(16384);
  const fd = openSync(file, "r");
  try {
    const n = readSync(fd, buf, 0, buf.length, 0);
    return String(o(o(JSON.parse(buf.toString("utf8", 0, n).split("\n")[0] ?? "")).payload).cwd ?? "");
  } catch {
    return "";
  } finally {
    closeSync(fd);
  }
}

/** The newest rollout started in `cwd`. */
export function newestRollout(cwd: string, dir = codexDir()): string | null {
  const all = files(dir)
    .map((f) => ({ f, m: statSync(f).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  for (const { f } of all.slice(0, 40)) if (firstCwd(f) === cwd) return f;
  return null;
}

export const readCodex = (file: string): CodexTail => incremental(file, init, step).state;
