import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { cacheDir } from "./paths.ts";

function gitDir(start: string): string | null {
  let dir = resolve(start);
  for (;;) {
    const dot = join(dir, ".git");
    if (existsSync(dot)) {
      if (statSync(dot).isDirectory()) return dot;
      const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(dot, "utf8"));
      return m
        ? isAbsolute(m[1] as string)
          ? (m[1] as string).trim()
          : resolve(dir, (m[1] as string).trim())
        : null;
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export const branchOf = (cwd: string): string | null => {
  const dir = gitDir(cwd);
  if (!dir) return null;
  try {
    const head = readFileSync(join(dir, "HEAD"), "utf8").trim();
    const m = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
    return m ? (m[1] as string) : head.slice(0, 7);
  } catch {
    return null;
  }
};

interface Cached {
  head: number;
  index: number;
  at: number;
  dirty: number | null;
  ahead: number | null;
}

const mtime = (f: string): number => {
  try {
    return statSync(f).mtimeMs;
  } catch {
    return 0;
  }
};

const run = (cwd: string, args: string[]): string | null => {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      timeout: 1500,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
};

/** dirty / ahead counts, cached per repo; recomputed when HEAD or index changes, or after `ttlMs` (unstaged edits touch neither). */
export function counts(
  cwd: string,
  ttlMs = 10_000,
  now = Date.now(),
  dir = cacheDir(),
): { dirty: number | null; ahead: number | null; cached: boolean } {
  const g = gitDir(cwd);
  if (!g) return { dirty: null, ahead: null, cached: false };
  const key = join(dir, `git-${createHash("sha1").update(g).digest("hex").slice(0, 16)}.json`);
  const head = mtime(join(g, "HEAD"));
  const index = mtime(join(g, "index"));
  try {
    const c = JSON.parse(readFileSync(key, "utf8")) as Cached;
    if (c.head === head && c.index === index && now - c.at < ttlMs)
      return { dirty: c.dirty, ahead: c.ahead, cached: true };
  } catch {
    // no cache yet
  }
  const status = run(cwd, ["status", "--porcelain"]);
  const ahead = run(cwd, ["rev-list", "--count", "@{u}..HEAD"]);
  const c: Cached = {
    head,
    index,
    at: now,
    dirty: status === null ? null : status.split("\n").filter(Boolean).length,
    ahead: ahead === null ? null : Number(ahead.trim()),
  };
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = `${key}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(c));
    renameSync(tmp, key);
  } catch {
    // the cache is optional
  }
  return { dirty: c.dirty, ahead: c.ahead, cached: false };
}
