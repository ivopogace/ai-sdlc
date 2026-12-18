# Doing each step on your host

Part of ai-sdlc-superpowers. The loop names steps; this page says how your host
does them. Find your host's column once at the start.

| Step | OpenCode V2 | Claude Code | Another host |
|---|---|---|---|
| Run the guard | `node <skill dir>/scripts/sdlc.mjs …` with the `shell` tool | the same, with the Bash tool | the same |
| Load a Superpowers skill | `skill` tool with the bare id: `brainstorming` | Skill tool: `superpowers:brainstorming` | read its `SKILL.md` and follow it |
| Load one of your human partner's skills | `skill` tool with its id; a `(manual only)` one: read its `SKILL.md` | Skill tool with its name; a `(manual only)` one: read its `SKILL.md` | read its `SKILL.md` |
| Start a subagent | `subagent` tool, `agent: "sdlc-verifier"` (or `general`) | Agent tool, `subagent_type: "sdlc-verifier"` (or `general-purpose`) | do the step yourself and record that as a ruling |
| Make the issue's worktree | Code Mode: `tools.opencode.worktree_create({ name })`, then `tools.opencode.session.move({ directory })` | the EnterWorktree tool if offered; otherwise `git worktree add ../<repo>-<key> -b <branch> origin/<base>` and `cd` there for every command | `git worktree add`, as for Claude Code |
| Wait for a long command (CI) | `shell` with `background: true`; the session is woken when it exits | Bash with `run_in_background: true`; you are told when it exits | run it in the foreground with a timeout |
| Todos | `todowrite`, if enabled | the todo or task tools | skip |
| Fleet: start a session per issue | Code Mode `tools.opencode.session.create({ directory, title, prompt })` | Bash, in the background, from the main checkout: `claude -p "<brief>" --output-format json > <state dir>/session.json`; its `session_id` is the session | one issue at a time |
| Fleet: send a session a message | `tools.opencode.session.prompt({ sessionID, text })` | Bash in the background: `claude -p --resume <session_id> "<text>" --output-format json` | — |
| Guard hooks (gates, refusals, nudges) | the `ai-sdlc-superpowers` plugin | the `ai-sdlc-superpowers` plugin's hooks | none; see below |

The install puts the agents, the `/ai-sdlc-superpowers` command and the guard where each
host looks for them (the README's Install section).

## Without hooks

On a host where the guard's hooks are not installed, `sdlc advance` still
checks the evidence, but nothing records your human partner's answers, so
no gate can pass, and nothing refuses a merge. Say so to your human partner
at the start, and ask them to install the hooks. Do not work around a gate
that cannot pass.
