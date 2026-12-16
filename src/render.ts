import { paint, type Target, threshold } from "./color.ts";
import { type Node, parseTemplate, TemplateError } from "./template.ts";
import { type Ctx, WIDGETS } from "./widgets.ts";
import { truncate, width } from "./width.ts";

export interface Settings {
  lines: string[];
  separator: string;
  powerline: boolean;
  tmuxTemplate?: string;
}

const BG = [24, 60, 30, 54, 58, 23];

function cell(text: string, w: unknown): string {
  const n = typeof w === "string" ? Number(w) : 0;
  if (!n || n <= 0) return text;
  return width(text) > n ? truncate(text, n) : text + " ".repeat(n - width(text));
}

/** One template -> segments (split at {sep}); a segment whose widgets are all empty is dropped. */
export function segments(nodes: Node[], c: Ctx, target: Target, colorOn: boolean): string[] {
  const out: string[] = [];
  let cur = "";
  let widgets = 0;
  let shown = 0;
  const close = (): void => {
    if (cur.trim() && (widgets === 0 || shown > 0)) out.push(cur.trim());
    cur = "";
    widgets = 0;
    shown = 0;
  };
  for (const n of nodes) {
    if (n.kind === "text") {
      cur += n.text;
      continue;
    }
    if (n.name === "sep") {
      close();
      continue;
    }
    const fn = WIDGETS[n.name];
    if (!fn) throw new TemplateError(`unknown widget "${n.name}"`, n.col);
    widgets++;
    const r = fn(c, n.mods);
    if (!r || (n.mods.hide0 && (r.value ?? 1) === 0)) continue;
    shown++;
    const color =
      typeof n.mods.color === "string"
        ? n.mods.color
        : r.value === undefined
          ? undefined
          : threshold(r.value, n.mods);
    cur += paint(cell(r.text, n.mods.width), color, target, colorOn);
  }
  close();
  return out;
}

export function composeLine(parts: string[], s: Settings, target: Target, colorOn: boolean): string {
  if (!s.powerline || !colorOn || target === "tmux") return parts.join(s.separator);
  let out = "";
  parts.forEach((p, i) => {
    const bg = BG[i % BG.length] as number;
    const next = BG[(i + 1) % BG.length] as number;
    out += `\u001b[48;5;${bg}m\u001b[38;5;255m ${p.split("\u001b[0m").join(`\u001b[0m\u001b[48;5;${bg}m\u001b[38;5;255m`)} \u001b[0m`;
    out +=
      i + 1 < parts.length
        ? `\u001b[38;5;${bg}m\u001b[48;5;${next}m\u001b[0m`
        : `\u001b[38;5;${bg}m\u001b[0m`;
  });
  return out;
}

export function renderAll(
  templates: string[],
  s: Settings,
  c: Ctx,
  target: Target,
  colorOn: boolean,
): string[] {
  try {
    return templates
      .map((t) => composeLine(segments(parseTemplate(t), c, target, colorOn), s, target, colorOn))
      .filter((l) => l.length > 0);
  } catch (error) {
    if (error instanceof TemplateError) return [`statusline-kit: ${error.message}`];
    throw error;
  }
}
