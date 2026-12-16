export type Target = "ansi" | "tmux";

const NAMES: Record<string, [number, string]> = {
  red: [31, "red"],
  green: [32, "green"],
  yellow: [33, "yellow"],
  blue: [34, "blue"],
  magenta: [35, "magenta"],
  cyan: [36, "cyan"],
  white: [37, "white"],
  gray: [90, "brightblack"],
};

export const colorEnabled = (target: Target, tty: boolean): boolean =>
  target === "tmux"
    ? true
    : !process.env.NO_COLOR &&
      (tty || process.env.FORCE_COLOR !== undefined || process.env.CLAUDECODE !== undefined || true);

/** Wrap text in a colour (a name or #rrggbb). Unknown colours leave the text alone. */
export function paint(text: string, color: string | undefined, target: Target, on = true): string {
  if (!on || !color || !text) return text;
  if (target === "tmux") {
    const c = NAMES[color]?.[1] ?? (/^#[0-9a-f]{6}$/i.test(color) ? color : null);
    return c ? `#[fg=${c}]${text}#[default]` : text;
  }
  const named = NAMES[color];
  if (named) return `\u001b[${named[0]}m${text}\u001b[0m`;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  return m
    ? `\u001b[38;2;${Number.parseInt(m[1] as string, 16)};${Number.parseInt(m[2] as string, 16)};${Number.parseInt(m[3] as string, 16)}m${text}\u001b[0m`
    : text;
}

/** warn/danger thresholds; `above` (default) is bad when high, `below` is bad when low. */
export function threshold(value: number, mods: Record<string, string | true>): string | undefined {
  const warn = typeof mods.warn === "string" ? Number(mods.warn) : Number.NaN;
  const danger = typeof mods.danger === "string" ? Number(mods.danger) : Number.NaN;
  const below = mods.dir === "below";
  const hit = (limit: number): boolean => !Number.isNaN(limit) && (below ? value <= limit : value >= limit);
  if (hit(danger)) return "red";
  if (hit(warn)) return "yellow";
  return undefined;
}
