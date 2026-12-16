import { existsSync } from "node:fs";
import { incremental } from "./tail.ts";

export interface ClaudeTail {
  model: string;
  open: Record<string, string>;
}

const init = (): ClaudeTail => ({ model: "", open: {} });

type Obj = Record<string, unknown>;

export function step(s: ClaudeTail, row: Obj): void {
  const m = (row.message ?? {}) as Obj;
  const content = Array.isArray(m.content) ? (m.content as Obj[]) : [];
  if (row.type === "assistant") {
    if (typeof m.model === "string" && m.model !== "<synthetic>") s.model = m.model;
    for (const b of content)
      if (b.type === "tool_use" && (b.name === "Task" || b.name === "Agent") && typeof b.id === "string")
        s.open[b.id] = String(((b.input ?? {}) as Obj).description ?? "agent");
  } else if (row.type === "user") {
    for (const b of content)
      if (b.type === "tool_result" && typeof b.tool_use_id === "string") delete s.open[b.tool_use_id];
  }
}

export function readTail(transcript: string): { tail: ClaudeTail; bytesRead: number } | null {
  if (!existsSync(transcript)) return null;
  const r = incremental(transcript, init, step);
  return { tail: r.state, bytesRead: r.bytesRead };
}
