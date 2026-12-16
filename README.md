# statusline-kit: a fast Claude Code statusline with themes, threshold colors and a tmux mode for Codex

```
npx statusline-kit install        # diff of ~/.claude/settings.json, confirm, backup; points at the installed bundle
statusline-kit preset dev         # minimal | dev | cost | two-line | powerline | ascii
statusline-kit preview            # every preset against a sample
statusline-kit tmux --cwd .       # newest Codex session for this folder, tmux colour codes (set -g status-right '#(statusline-kit tmux)')
```

- **Cheap per repaint.** One zero-dependency bundle, run as `"<absolute node>" "<bundle>"` (never `npx @latest`). Git `dirty`/`ahead` are cached per repo, refreshed when `.git/HEAD` or `.git/index` changes or after 10 s (unstaged edits touch neither). Transcripts are read incrementally and only when the template uses `{agents}`; MCP config only when it uses `{mcp}`.
- **Threshold colours on any number:** `{ctx.pct:warn=60,danger=85}`; `dir=below` flips it (bad when low).
- **18 widgets:** `model dir git.branch git.dirty git.ahead ctx.pct ctx.tokens ctx.bar cost.usd duration lines.added lines.removed limit.5h limit.7d mcp agents version text`. Modifiers: `warn danger dir color width hide0 fmt=k|pct|usd` (`style=ascii` and `width=N` for `ctx.bar`; `{text:t=hello}`).
- **Model per session.** The model comes from the stdin JSON of that session, never from a shared cache, so worktrees on different models stay correct.
- **Templates:** `{{`/`}}` are literal braces; `{sep}` inserts the configured separator and disappears when a neighbouring widget has nothing to show. A bad template prints `statusline-kit: <error> at col N` as the line. Render never exits non-zero.
- **No network at all**, no custom shell command per repaint, no TUI editor: `set separator`, `set powerline true`, `set tmux <tpl>`, `set line N <tpl>`.

Config: `~/.config/statusline-kit/config.json` = `{ "lines": [...], "separator": " | ", "powerline": false, "tmuxTemplate": "..." }`. `npm run bench` reports p50/p95 against a generated 20 MB transcript.

## Limits

- The `{limit.5h}` / `{limit.7d}` widgets show only what Claude Code puts in the stdin `rate_limits`; they are empty otherwise.
- `{mcp}` counts servers from `.mcp.json`, `~/.claude.json` and the disabled lists; Claude Code's own enable state may differ.
- Powerline mode uses the Powerline glyph (U+E0B0); it needs a patched font. Not yet measured against the 150 ms budget or run inside tmux in this build.

MIT licensed.
