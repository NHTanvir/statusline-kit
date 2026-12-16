import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { configDir } from "./paths.ts";
import ascii from "./presets/ascii.json" with { type: "json" };
import cost from "./presets/cost.json" with { type: "json" };
import dev from "./presets/dev.json" with { type: "json" };
import minimal from "./presets/minimal.json" with { type: "json" };
import powerline from "./presets/powerline.json" with { type: "json" };
import twoLine from "./presets/two-line.json" with { type: "json" };
import type { Settings } from "./render.ts";

export const PRESETS: Record<string, Settings> = {
  minimal,
  dev,
  cost,
  "two-line": twoLine,
  powerline,
  ascii,
};

export class ConfigError extends Error {}

export const configFile = (): string => join(configDir(), "config.json");

export function loadSettings(file = configFile()): Settings {
  if (!existsSync(file)) return { ...(PRESETS.dev as Settings) };
  let raw: Partial<Settings>;
  try {
    raw = JSON.parse(readFileSync(file, "utf8")) as Partial<Settings>;
  } catch (error) {
    throw new ConfigError(`${file} is not valid JSON (${(error as Error).message})`);
  }
  const base = PRESETS.dev as Settings;
  if (raw.lines !== undefined && (!Array.isArray(raw.lines) || raw.lines.some((l) => typeof l !== "string")))
    throw new ConfigError(`${file}: "lines" must be an array of template strings`);
  return {
    lines: raw.lines ?? base.lines,
    separator: raw.separator ?? base.separator,
    powerline: raw.powerline ?? base.powerline,
    tmuxTemplate: raw.tmuxTemplate ?? base.tmuxTemplate,
  };
}

export function saveSettings(s: Settings, file = configFile()): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(s, null, 2)}\n`);
  renameSync(tmp, file);
}
