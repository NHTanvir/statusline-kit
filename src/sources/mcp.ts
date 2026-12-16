import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeDir } from "../paths.ts";

type Obj = Record<string, unknown>;
const readJson = (f: string): Obj => {
  try {
    return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Obj) : {};
  } catch {
    return {};
  }
};

/** MCP servers configured for a folder: project .mcp.json plus ~/.claude.json (user and per-project), minus the disabled ones. */
export function configuredMcp(cwd: string, home = homedir()): string[] {
  const names = new Set<string>();
  const project = readJson(join(cwd, ".mcp.json"));
  for (const k of Object.keys((project.mcpServers ?? {}) as Obj)) names.add(k);
  const user = readJson(
    process.env.CLAUDE_CONFIG_DIR ? join(claudeDir(), ".claude.json") : join(home, ".claude.json"),
  );
  for (const k of Object.keys((user.mcpServers ?? {}) as Obj)) names.add(k);
  const entry = (((user.projects ?? {}) as Obj)[cwd] ?? {}) as Obj;
  for (const k of Object.keys((entry.mcpServers ?? {}) as Obj)) names.add(k);
  const disabled = new Set<string>([
    ...((entry.disabledMcpServers as string[] | undefined) ?? []),
    ...((readJson(join(claudeDir(), "settings.json")).disabledMcpjsonServers as string[] | undefined) ?? []),
    ...((entry.disabledMcpjsonServers as string[] | undefined) ?? []),
  ]);
  return [...names].filter((n) => !disabled.has(n)).sort();
}
