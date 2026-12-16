import { basename } from "node:path";
import { branchOf, counts } from "./git.ts";
import type { ClaudeTail } from "./sources/claude.ts";
import type { CodexTail } from "./sources/codex.ts";
import { contextOf, type StatusInput } from "./stdin.ts";

export interface Ctx {
  input: StatusInput;
  cwd: string;
  claude: ClaudeTail | null;
  codex: CodexTail | null;
  mcp: string[];
  now: number;
}

export interface Out {
  text: string;
  value?: number;
}

type Mods = Record<string, string | true>;
type Widget = (c: Ctx, m: Mods) => Out | null;

export const kilo = (n: number): string =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 1000
      ? `${Math.round(n / 1000)}k`
      : String(Math.round(n));
const hms = (ms: number): string => {
  const m = Math.floor(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};

function fmtNum(v: number, m: Mods, fallback: string): string {
  const f = m.fmt;
  if (f === "k") return kilo(v);
  if (f === "pct") return `${Math.round(v)}%`;
  if (f === "usd") return `$${v.toFixed(2)}`;
  return fallback;
}

function context(c: Ctx): { percent: number; used: number; size: number } | null {
  if (c.codex && !c.input.context_window)
    return c.codex.window
      ? { percent: (c.codex.used * 100) / c.codex.window, used: c.codex.used, size: c.codex.window }
      : null;
  return contextOf(c.input);
}

const limit = (pct: number | undefined, label: string, m: Mods): Out | null =>
  typeof pct === "number"
    ? { text: m.fmt ? fmtNum(pct, m, "") : `${label} ${Math.round(pct)}%`, value: pct }
    : null;

export const WIDGETS: Record<string, Widget> = {
  model: (c) => {
    const n = c.input.model?.display_name ?? c.input.model?.id ?? c.codex?.model ?? c.claude?.model ?? "";
    return n ? { text: n.replace(/^claude-/, "") } : null;
  },
  dir: (c) => ({ text: basename(c.cwd) || c.cwd }),
  "git.branch": (c) => {
    const b = branchOf(c.cwd);
    return b ? { text: b } : null;
  },
  "git.dirty": (c) => {
    const d = counts(c.cwd).dirty;
    return d === null ? null : { text: `*${d}`, value: d };
  },
  "git.ahead": (c) => {
    const a = counts(c.cwd).ahead;
    return a === null ? null : { text: `↑${a}`, value: a };
  },
  "ctx.pct": (c, m) => {
    const x = context(c);
    return x ? { text: fmtNum(x.percent, m, `${Math.round(x.percent)}%`), value: x.percent } : null;
  },
  "ctx.tokens": (c) => {
    const x = context(c);
    return x ? { text: x.size ? `${kilo(x.used)}/${kilo(x.size)}` : kilo(x.used), value: x.used } : null;
  },
  "ctx.bar": (c, m) => {
    const x = context(c);
    if (!x) return null;
    const w = typeof m.width === "string" ? Math.max(3, Number(m.width) || 10) : 10;
    const n = Math.round((Math.max(0, Math.min(100, x.percent)) / 100) * w);
    const ascii = m.style === "ascii";
    return {
      text: ascii ? `[${"#".repeat(n)}${"-".repeat(w - n)}]` : `${"█".repeat(n)}${"░".repeat(w - n)}`,
      value: x.percent,
    };
  },
  "cost.usd": (c, m) =>
    typeof c.input.cost?.total_cost_usd === "number"
      ? {
          text: fmtNum(c.input.cost.total_cost_usd, m, `$${c.input.cost.total_cost_usd.toFixed(2)}`),
          value: c.input.cost.total_cost_usd,
        }
      : null,
  duration: (c) =>
    typeof c.input.cost?.total_duration_ms === "number"
      ? { text: hms(c.input.cost.total_duration_ms), value: c.input.cost.total_duration_ms / 60_000 }
      : null,
  "lines.added": (c) =>
    typeof c.input.cost?.total_lines_added === "number"
      ? { text: `+${c.input.cost.total_lines_added}`, value: c.input.cost.total_lines_added }
      : null,
  "lines.removed": (c) =>
    typeof c.input.cost?.total_lines_removed === "number"
      ? { text: `-${c.input.cost.total_lines_removed}`, value: c.input.cost.total_lines_removed }
      : null,
  "limit.5h": (c, m) => limit(c.input.rate_limits?.five_hour?.used_percentage, "5h", m),
  "limit.7d": (c, m) => limit(c.input.rate_limits?.seven_day?.used_percentage, "7d", m),
  mcp: (c) => ({ text: `mcp ${c.mcp.length}`, value: c.mcp.length }),
  agents: (c) => {
    if (!c.claude) return null;
    const n = Object.keys(c.claude.open).length;
    return { text: `${n} agent${n === 1 ? "" : "s"}`, value: n };
  },
  version: (c) => (c.input.version ? { text: `v${c.input.version}` } : null),
  text: (_c, m) => (typeof m.t === "string" ? { text: m.t } : null),
};

export const WIDGET_NAMES = Object.keys(WIDGETS);
