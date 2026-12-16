import { createHash } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { cacheDir } from "../paths.ts";

interface Saved<S> {
  offset: number;
  state: S;
}

/** Incremental JSONL parse: only bytes after the last complete line are read; a shrunk file starts over. */
export function incremental<S>(
  file: string,
  init: () => S,
  step: (s: S, row: Record<string, unknown>) => void,
  dir = join(cacheDir(), "state"),
): { state: S; bytesRead: number } {
  const key = join(dir, `${createHash("sha1").update(file).digest("hex").slice(0, 16)}.json`);
  let saved: Saved<S> | null = null;
  try {
    saved = JSON.parse(readFileSync(key, "utf8")) as Saved<S>;
  } catch {
    saved = null;
  }
  const size = statSync(file).size;
  if (!saved || size < saved.offset) saved = { offset: 0, state: init() };
  if (size === saved.offset) return { state: saved.state, bytesRead: 0 };
  const buf = Buffer.alloc(size - saved.offset);
  const fd = openSync(file, "r");
  try {
    readSync(fd, buf, 0, buf.length, saved.offset);
  } finally {
    closeSync(fd);
  }
  const text = buf.toString("utf8");
  const end = text.lastIndexOf("\n");
  if (end === -1) return { state: saved.state, bytesRead: buf.length };
  for (const line of text.slice(0, end).split("\n")) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line) as Record<string, unknown>;
      if (row && typeof row === "object") step(saved.state, row);
    } catch {
      // skip a corrupt line
    }
  }
  saved.offset += Buffer.byteLength(text.slice(0, end + 1));
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = `${key}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(saved));
    renameSync(tmp, key);
  } catch {
    // the cache is optional
  }
  return { state: saved.state, bytesRead: buf.length };
}
