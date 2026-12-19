# Doing each step on your host

Part of ai-sdlc-testdrive. The skill names steps; this page says how your host
does them.

| Step | OpenCode V2 | Claude Code | Another host |
|---|---|---|---|
| Run the helper | `node <skill dir>/scripts/testdrive.mjs …` with the `shell` tool | the same, with the Bash tool | the same |
| Start and stop the app | `testdrive start -- <command>`, `testdrive stop` (the same on every host) | the same | the same |
| Look at the link in a browser | a browser or Playwright MCP tool if enabled, else headless Playwright from a script | Claude in Chrome or a Playwright MCP tool if enabled, else headless Playwright | headless Playwright, or `curl` alone |
| Load a design or UX skill | `skill` tool with its id | Skill tool with its name | read its `SKILL.md` |

Shell variables do not survive between tool calls on Claude Code and
OpenCode: `testdrive status` prints the session (URL, target, profile, expiry)
again whenever you need it.
