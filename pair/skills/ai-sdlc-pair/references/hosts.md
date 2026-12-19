# Doing each step on your host

Part of ai-sdlc-pair. The skill names steps; this page says how your host
does them.

| Step | OpenCode V2 | Claude Code | Another host |
|---|---|---|---|
| Run the helper | `node <skill dir>/scripts/pair.mjs …` with the `shell` tool | the same, with the Bash tool | the same |
| Start the app in the background | `shell` with `background: true`, output to a log file | Bash with `run_in_background: true`, output to a log file | `nohup <command> > <log> 2>&1 &` and save `$!` |
| Stop it | stop the background job | stop the background task by its id | `kill <pid>` (the process group for a dev server: `kill -- -<pgid>`) |
| Look at the link in a browser | a browser or Playwright MCP tool if enabled, else headless Playwright from a script | Claude in Chrome or a Playwright MCP tool if enabled, else headless Playwright | headless Playwright, or `curl` alone |
| Load a design or UX skill | `skill` tool with its id | Skill tool with its name | read its `SKILL.md` |

Shell variables do not survive between tool calls on Claude Code and
OpenCode: keep them in the session file and source it every time.
