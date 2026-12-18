# Doing each step on your host

Part of ai-sdlc-pocock. The loop names steps; this page says how your host
does them. Find your host's column once at the start.

| Step | OpenCode V2 | Claude Code | Another host |
|---|---|---|---|
| Run the guard | `node <skill dir>/scripts/sdlc.mjs …` with the `shell` tool | the same, with the Bash tool | the same |
| Load one of Matt Pocock's skills | `skill` tool with the bare id: `tdd` | Skill tool: `tdd`, or `mattpocock-skills:tdd` when installed as the plugin | read its `SKILL.md` and follow it |
| Load one of your human partner's skills | `skill` tool with its id; a `(manual only)` one: read its `SKILL.md` | Skill tool with its name; a `(manual only)` one: read its `SKILL.md` | read its `SKILL.md` |
| Move into the issue's worktree | Code Mode `tools.opencode.session.move({ directory: "<worktree>" })` | `cd <worktree>` in your next Bash call; the shell keeps it | `cd` before every command |
| Start a subagent | `subagent` tool, `agent: "ai-sdlc-pocock-implementer"` (or `general`) | Agent tool, `subagent_type: "ai-sdlc-pocock-implementer"` (or `general-purpose`), `run_in_background: true` | build the slices one at a time yourself and record that as a ruling |
| Wait for a long command (`sdlc verify`, CI) | `shell` with `background: true`; the session is woken when it exits | Bash with `run_in_background: true`; you are told when it exits | run it in the foreground with a long timeout |
| Todos | `todowrite`, if enabled | the todo or task tools | skip |
| Guard hooks (gates, refusals, nudges) | the `ai-sdlc` plugin | the `ai-sdlc-pocock` plugin's hooks | none; see below |

A worktree the guard made is a plain `git worktree`; every host can work
in it. The implementer agents and the `/ai-sdlc-pocock` command come with
the plugin (the README's Install section).

## Without hooks

On a host where the guard's hooks are not installed, `sdlc advance`,
`sdlc red` and `sdlc verify` still check the evidence, but nothing records
your human partner's answers, so no gate can pass, and nothing refuses a
merge. Say so at the start and ask them to install the plugin. Do not work
around a gate that cannot pass.
