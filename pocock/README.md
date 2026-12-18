# ai-sdlc-pocock

**Requires [Matt Pocock's skills](https://github.com/mattpocock/skills) 1.3
or later** on the same host, and `/setup-matt-pocock-skills` run once in the
repository. This plugin does not install them; without them,
`/ai-sdlc-pocock` stops and says "Matt Pocock's skills are missing".

One skill that takes issues to merge-ready pull requests on top of Matt
Pocock's engineering skills. It calls the ones a model may call
(`grilling`, `domain-modeling`, `codebase-design`, `tdd`,
`diagnosing-bugs`, `code-review`, `pr`, `prototype`, `research`), keeps the
state between them, and adds a guard that **runs every check itself**: no
model, and no subagent, ever reports a test result the loop relies on.

```
/ai-sdlc-pocock 42            one issue
/ai-sdlc-pocock 42 go         one issue, Gate 1 skipped where the rules allow it
/ai-sdlc-pocock 41 42 43      several, one inbox for every gate
```

## What it does that the skills alone do not

1. **Ground truth before grilling.** The ticket is a claim about old code.
   The loop reads the thread, looks for work already done or in flight,
   measures how far the code moved (`ticket-drift`), reproduces a bug today
   and baselines the suite in a clean checkout. A stop verdict (DONE,
   DUPLICATE, IN FLIGHT, CANNOT REPRODUCE) ends the loop with the evidence.
2. **Grilling to a contract.** The `grilling` skill's design tree, with the
   facts looked up first, ends in a contract: each criterion with the seam
   it is tested through (agreed before any test exists), the command that
   proves it, and a pass condition the guard can judge (`exit 0`,
   `output contains "…"`, `output matches /…/`).
3. **Red before green, proven.** Before you approve the contract, the guard
   runs every criterion on today's code: each must fail, each
   must-not-change row must pass, and a bug's repro must really be red, not
   a missing command. You see that table at Gate 1.
4. **Tracer-bullet slices with blocking edges.** The contract is cut into
   thin end-to-end slices. Every ready slice is built at once, one
   implementer each, in its own worktree, with `tdd`. The guard knows the
   graph: no blocked slice starts, nothing is verified until every slice is
   merged and its worktree is gone.
5. **Verification the model cannot fake.** `sdlc verify` checks out the
   commit in a throwaway worktree and runs every row and the suite. Then it
   puts the source back to the base with the tests kept, and every criterion
   must fail again (it bites) while every must-not-change row still passes.
   Then it undoes each changed hunk, and each block inside new code, one at a
   time: a part no check notices is a **survivor**, which you must test or
   explain, and which the PR names. A hygiene scan catches secrets, debug
   tags, focused or skipped tests, conflict markers and large binaries.
   Every result is stored in the guard's own state, where the model cannot
   write.
6. **Review on both axes.** `code-review` runs on the verified commit
   (Standards and Spec); at R2 a read-only security reviewer runs too. The
   PR is written with the `pr` skill: Summary, Evidence, Merge Danger with
   the door (one-way doors are R2) and the blast radius.
7. **Your own skills, checked.** Whatever skills you have installed, in the
   repository, in any other repository the change touches, globally or in
   plugins, `sdlc skills` lists them. Each gets a decision: **rules** become
   contract rows the guard runs itself, **guidance** goes to the slice that
   needs it, **review** skills join `code-review`'s Standards axis and must
   show their findings. Matt Pocock's skills and other loops are marked
   for you.

Two gates, no more: approve the contract (Gate 1), decide the merge
(Gate 2). Gate 1 may take several grilling rounds; each is one message.

## The loop

```
INTAKE ─► GROUND-TRUTH ─► GRILL ─► Gate 1 ─► BUILD ─► VERIFY ─► PUBLISH ─► CI ─► MERGE-READY ─► Gate 2
           ticket-drift   grilling             tdd per   sdlc verify  pr skill            ▲
           baseline       + seams, contract    slice,    + code-review                    │
           diagnosing-    + slices, skills     frontier  (+ security at R2)  FEEDBACK ────┘
           bugs           + sdlc red           in        survivors           code-review on
              │                                parallel                      each round
              └─► stop: DONE, DUPLICATE, IN FLIGHT, CANNOT REPRODUCE
```

The guard refuses, through the host's hooks: code edits and commits before
Gate 1 (only the glossary and ADRs change while grilling), pushes before
PUBLISH, force-pushes always, writing the verify evidence by hand, and every
way of merging (`gh pr merge`, a merge or push into the base branch, moving
its ref) until your yes at Gate 2. A gate is answered only by your own next
message. When the session goes quiet with nothing waiting on you, the guard
nudges it on, three times per stage at most.

## Install

First Matt Pocock's skills, for each host you use
(https://github.com/mattpocock/skills), and `/setup-matt-pocock-skills`
once per repository.

**OpenCode V2**, in the `plugins` list of `~/.config/opencode/opencode.json`:

```json
{ "package": "ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git", "options": { "loops": ["pocock"] } }
```

Without `options`, every loop in the repository is loaded; each has its own
command and does nothing until you run it.

**Claude Code:**

```
/plugin install ai-sdlc-pocock --marketplace ivopogace/ai-sdlc
```

Requires Node 18 or later and git; `gh` (or `glab`) for the PR and CI steps.

## Files

| Path | What |
|---|---|
| `skills/ai-sdlc-pocock/SKILL.md` | the loop, and `references/` for each stage |
| `skills/ai-sdlc-pocock/scripts/sdlc.mjs` | the guard's command line and Claude Code hook entry |
| `skills/ai-sdlc-pocock/scripts/engine.mjs` | stages, gates, the contract, slices, skills, edit and command guards |
| `skills/ai-sdlc-pocock/scripts/checks.mjs` | the clean room: baseline, red, verify, bite, load-bearing parts, hygiene |
| `skills/ai-sdlc-pocock/scripts/ticket-drift` | how far the code moved under a ticket |
| `agents/` | the slice implementer, and the read-only security reviewer |
| `hooks/hooks.json`, `hosts/opencode/` | the two host adapters |
| `test/` | unit tests and a mutation check of the guard's rules |
| `evals/` | live runs in Claude Code |

State lives outside the repository (`$XDG_STATE_HOME/ai-sdlc-pocock`), and
worktrees under `.ai-sdlc-pocock/` in the repository, which ignores itself.
Why it is built this way, and how it compares with the Superpowers loop:
[DESIGN.md](DESIGN.md). What was tested: [TESTING.md](TESTING.md).
