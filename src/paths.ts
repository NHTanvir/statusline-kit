import { homedir } from "node:os";
import { join } from "node:path";

export const configDir = (): string =>
  process.env.STATUSLINE_KIT_CONFIG ??
  join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "statusline-kit");
export const cacheDir = (): string =>
  process.env.STATUSLINE_KIT_CACHE ??
  join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "statusline-kit");
export const claudeDir = (): string => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
export const codexDir = (): string => join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "sessions");
