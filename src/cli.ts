import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { colorEnabled } from "./color.ts";
import { type ConfigError, configFile, loadSettings, PRESETS, saveSettings } from "./config.ts";
import { applyInstall, diffText, planInstall, uninstall } from "./install.ts";
import { renderAll, type Settings } from "./render.ts";
import { readTail } from "./sources/claude.ts";
import { newestRollout, readCodex } from "./sources/codex.ts";
import { configuredMcp } from "./sources/mcp.ts";
import { InputError, parseStatus, type StatusInput } from "./stdin.ts";
import { parseTemplate, widgetNames } from "./template.ts";
import type { Ctx } from "./widgets.ts";
import { WIDGET_NAMES } from "./widgets.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
  cwd: string;
  stdin: () => string;
  isTTY: boolean;
  script: string;
}

const OPTIONS = {
  yes: { type: "boolean" },
  cwd: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

export const COMMANDS: [string, string][] = [
  ["(no command)", "Render the statusline from the JSON Claude Code sends on stdin"],
  ["tmux [--cwd DIR]", "Render tmuxTemplate for the newest Codex session in DIR, with tmux colour codes"],
  [
    "install [--yes] / uninstall",
    "Set or restore statusLine in settings.json (diff, backup; dry run without a TTY)",
  ],
  ["preset <name>", `Apply a preset: ${Object.keys(PRESETS).join(", ")}`],
  ["set <separator|powerline|tmux|line N> <value>", "Change one setting in config.json"],
  ["preview", "Render every preset against a sample"],
  ["widgets", "List the widgets"],
];

export const help = (): string =>
  [
    "Usage: statusline-kit [command]",
    "",
    ...COMMANDS.map(([u, d]) => `  ${u.padEnd(46)} ${d}`),
    "",
    "Template: {widget:warn=60,danger=85,dir=below,color=red,width=8,hide0,fmt=k|pct|usd} {sep} literal text. {{ and }} are literal braces.",
  ].join("\n");

const SAMPLE: StatusInput = {
  session_id: "sample",
  model: { display_name: "Opus 5" },
  cwd: process.cwd(),
  workspace: { current_dir: process.cwd() },
  cost: {
    total_cost_usd: 1.24,
    total_duration_ms: 3_900_000,
    total_lines_added: 120,
    total_lines_removed: 14,
  },
  version: "2.0.0",
  context_window: { used_percentage: 41, context_window_size: 200000, total_input_tokens: 82000 },
  rate_limits: { five_hour: { used_percentage: 25 }, seven_day: { used_percentage: 62 } },
};

function context(input: StatusInput, cwd: string, templates: string[]): Ctx {
  const wanted = new Set<string>();
  for (const t of templates) for (const n of widgetNames(parseTemplate(t))) wanted.add(n);
  const claude =
    wanted.has("agents") && input.transcript_path ? (readTail(input.transcript_path)?.tail ?? null) : null;
  return {
    input,
    cwd,
    claude,
    codex: null,
    mcp: wanted.has("mcp") ? configuredMcp(cwd) : [],
    now: Date.now(),
  };
}

export function renderStatus(text: string, s: Settings, io: { cwd: string; isTTY: boolean }): string[] {
  const input = parseStatus(text);
  const cwd = input.workspace?.current_dir ?? input.cwd ?? io.cwd;
  return renderAll(s.lines, s, context(input, cwd, s.lines), "ansi", colorEnabled("ansi", io.isTTY));
}

export function renderTmux(cwd: string, s: Settings): string {
  const tpl = s.tmuxTemplate ?? s.lines[0] ?? "";
  const file = newestRollout(cwd);
  const codex = file ? readCodex(file) : null;
  const ctx: Ctx = { input: {}, cwd: codex?.cwd || cwd, claude: null, codex, mcp: [], now: Date.now() };
  return renderAll([tpl], s, ctx, "tmux", true)[0] ?? "";
}

export async function main(argv: string[], io: Io): Promise<number> {
  let parsed: ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    io.err(`error: ${(error as Error).message}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.help) {
    io.out(help());
    return 0;
  }
  let settings: Settings;
  try {
    settings = loadSettings();
  } catch (error) {
    if (command === undefined) {
      io.out(`statusline-kit: ${(error as ConfigError).message}`);
      return 0;
    }
    io.err(`error: ${(error as Error).message}`);
    return 2;
  }

  if (command === undefined) {
    try {
      for (const l of renderStatus(io.stdin(), settings, io)) io.out(l);
    } catch (error) {
      io.out(`statusline-kit: ${error instanceof InputError ? error.message : (error as Error).message}`);
    }
    return 0;
  }
  if (command === "tmux") {
    io.out(renderTmux(values.cwd ?? io.cwd, settings));
    return 0;
  }
  if (command === "widgets") {
    io.out(`${WIDGET_NAMES.join("\n")}\nsep (separator marker)`);
    return 0;
  }
  if (command === "preview") {
    for (const [name, p] of Object.entries(PRESETS)) {
      io.out(`── ${name}`);
      for (const l of renderAll(
        p.lines,
        p,
        {
          input: SAMPLE,
          cwd: SAMPLE.cwd as string,
          claude: null,
          codex: null,
          mcp: ["context7", "github"],
          now: Date.now(),
        },
        "ansi",
        colorEnabled("ansi", io.isTTY),
      ))
        io.out(l);
    }
    return 0;
  }
  if (command === "preset") {
    const p = PRESETS[rest[0] ?? ""];
    if (!p) {
      io.err(`error: unknown preset "${rest[0] ?? ""}". Known: ${Object.keys(PRESETS).join(", ")}`);
      return 2;
    }
    saveSettings({ ...p });
    io.out(`preset ${rest[0]} written to ${configFile()}`);
    return 0;
  }
  if (command === "set") {
    const [key, ...vals] = rest;
    const value = vals.join(" ");
    const next: Settings = { ...settings, lines: [...settings.lines] };
    if (key === "separator") next.separator = value;
    else if (key === "powerline") next.powerline = value === "true";
    else if (key === "tmux") next.tmuxTemplate = value;
    else if (key === "line" && /^\d+$/.test(vals[0] ?? ""))
      next.lines[Number(vals[0]) - 1] = vals.slice(1).join(" ");
    else {
      io.err(
        "error: usage: set separator <text> | set powerline true|false | set tmux <template> | set line <N> <template>",
      );
      return 2;
    }
    try {
      for (const l of [...next.lines, next.tmuxTemplate ?? ""]) parseTemplate(l);
    } catch (error) {
      io.err(`error: ${(error as Error).message}`);
      return 2;
    }
    saveSettings(next);
    io.out(`updated ${configFile()}`);
    return 0;
  }
  if (command === "uninstall") {
    io.out(uninstall());
    return 0;
  }
  if (command === "install") {
    let p: ReturnType<typeof planInstall>;
    try {
      p = planInstall(io.script);
    } catch (error) {
      io.err(`error: ${(error as Error).message}`);
      return 1;
    }
    io.out(diffText(p.before, p.after));
    if (p.replaces) io.out(`\nThis replaces your existing statusLine: ${JSON.stringify(p.replaces)}`);
    if (!io.isTTY && !values.yes) {
      io.out("\nDry run (no terminal to ask in). Run with --yes to apply.");
      return 0;
    }
    if (!values.yes) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      const answer = await rl.question("\nWrite this? [y/N] ");
      rl.close();
      if (!/^y(es)?$/i.test(answer.trim())) {
        io.out("Nothing written.");
        return 0;
      }
    }
    io.out(applyInstall(p));
    return 0;
  }
  io.err(`error: unknown command "${command}". Run statusline-kit --help`);
  return 2;
}
