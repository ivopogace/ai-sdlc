# ai-sdlc-superpowers

**Requires [Superpowers](https://github.com/obra/superpowers) 7.1.0 or later**
on the same host. This plugin does not install it; without it,
`/ai-sdlc-superpowers` stops and says "Superpowers is missing".

One skill that takes issues to merge-ready pull requests by running the
[Superpowers](https://github.com/obra/superpowers) skills in order. It is
agent-agnostic: the skill and its guard are the same files on every host,
with thin adapters for OpenCode V2 and Claude Code, and one page that maps
each step to a host's tools.

```
/ai-sdlc-superpowers 42            one issue
/ai-sdlc-superpowers 41 42 43      several, in parallel sessions
```

It does not rewrite any Superpowers skill. It calls them explicitly, keeps
the state between them in a ledger, and adds what none of them owns. A
guard enforces the loop, so it holds even with a weak model:

0. **The guard.** The skill says what to do; the guard makes the rules
   hold. It is one dependency-free Node module with a command line (`sdlc`)
   that the model runs, plus hooks that each host calls. A stage moves only
   when `sdlc advance` finds the evidence on disk
   and in git (a verdict, a contract, commits on a branch, a clean verifier
   report for the exact HEAD, the PR's checks read with `gh`). A gate is
   answered only by the person's own next message, never by the model or a
   cancelled question. Edits and commits wait for Gate 1, pushes for VERIFY,
   force-pushes never happen, and merges (`gh pr merge`, a local merge into
   the base, moving the base ref) wait for Gate 2. When the session goes idle
   with nothing waiting on the person, the guard nudges it on (three times
   per stage at most), so a run does not die halfway.

1. **Ground truth before design.** A ticket is a claim about old code. Before
   brainstorming, the loop reads the thread newest first, looks for work
   already done or in flight, measures how far the code moved since the
   ticket was written, reproduces the problem today and baselines the suite.
   Its verdict (CURRENT, DRIFTED, PARTLY DONE, DONE, DUPLICATE, IN FLIGHT,
   CANNOT REPRODUCE) decides how much brainstorming the ticket needs, or
   stops the loop.
2. **An acceptance contract** agreed before any code: every criterion with
   the command that proves it, what must not change, and the exact pass
   condition.
3. **Independent verification** by a subagent that did not write the code,
   on a clean checkout of the committed branch, including a check that the
   new tests fail when the change is reverted, plus a hygiene scan.
4. **Lanes sized to the work.** EXPRESS (no plan, no subagents), STANDARD
   (short plan, inline) or FULL (subagent-driven-development), so a small fix
   does not pay for a ten-task ceremony.
5. **A fleet for several issues:** one session and worktree each, all gates
   in one inbox, merges ordered by conflicts.
6. **Your own skills, checked, with no setup.** Whatever skills you have
   installed (in any repository the change touches, globally, or in
   plugins), the loop reads each one, turns the rules that apply to this
   change into contract rows the verifier checks, gives the how-to skills to
   the task that needs them, and runs review skills as reviewers. You see
   them as a few rows in the contract you already approve.
7. **A pull request written as a review brief**, and a **time report** that
   splits agent time from time spent waiting on a person.

Two human gates, no more: approve the contract (Gate 1), decide the merge
(Gate 2). Everything between runs without check-ins.

## The loop

```
INTAKE ─► GROUND-TRUTH ─► SHAPE ─► Gate 1 ─► PLAN ─► BUILD ─► VERIFY ─► PUBLISH ─► CI ─► MERGE-READY ─► Gate 2
              │           brainstorming      writing-  by lane:  verification-  finishing-a-        ▲
              │           + contract         plans     TDD /     before-        development-        │
              │           + worktree                   executing- completion    branch (PR)         │
              │                                        plans /   + verifier                         │
              │                                        SDD       + hygiene        FEEDBACK ─────────┘
              └─► stop: DONE, DUPLICATE, IN FLIGHT, CANNOT REPRODUCE                receiving-code-review
```

| Stage | Superpowers skill | What the loop adds |
|---|---|---|
| INTAKE | | Reads the issue as data, notes base, test command, CI. Risk R0/R1/R2. |
| GROUND-TRUTH | `systematic-debugging` for a bug that won't reproduce | Thread newest first, in-flight or done work, `ticket-drift` over every name the ticket mentions, reproduction today, the repo's own rules, clean-room baseline. Verdict and lane. |
| SHAPE | `brainstorming`, `using-git-worktrees` | Your installed skills read and decided (`sdlc skills`); their checkable rules become S rows. The contract in the same message as the design. A drifted ticket opens with what changed. Native worktree and branch from the base after approval. |
| PLAN | `writing-plans` | Contract into Global Constraints, Review Focus and closing checks. Risk and lane re-checked. |
| BUILD | `test-driven-development` / `executing-plans` / `subagent-driven-development`, `systematic-debugging` | Chosen by lane. Rulings copied to the ledger. |
| VERIFY | `verification-before-completion` | Hygiene scan; `sdlc-verifier` in a clean room with the bite check; FULL lane adds `sdlc-security-reviewer` in parallel. One fix wave. |
| PUBLISH | `finishing-a-development-branch` | Ticket re-read; draft PR with the review brief. |
| CI | `systematic-debugging` | Background `gh pr checks --watch`; the host wakes the session. Draft-skipping CI and approval waits detected. |
| MERGE-READY | | Seven-point definition with evidence, branch protection named, time report. "Merge it?" |
| FEEDBACK | `receiving-code-review` | Review comments, moved base, changed ticket, the merge on your word, closing the ticket, follow-ups. |

## Install

Node 18 or later, git, and `gh` (signed in) for PRs and CI. Without a
remote the loop ends at a local branch with the PR body in the state
directory. Superpowers must already be installed (see the top).

**OpenCode V2** (2.0.4 or later). Add this to the `plugins` list of
`~/.config/opencode/opencode.json` and restart OpenCode:

```json
"ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
```

OpenCode fetches the repository itself. The plugin registers the skill,
the `sdlc-verifier` and `sdlc-security-reviewer` agents, the
`/ai-sdlc-superpowers` command and the guard; nothing is copied into your
config. To use a clone instead, put the clone's absolute path in place of
the `ai-sdlc@git+…` entry. To update, restart OpenCode; if it keeps an old
commit, clear its package cache, as for Superpowers.

**Claude Code** (2.1.275 or later). One command in a session:

```
/plugin install ai-sdlc-superpowers --marketplace ivopogace/ai-sdlc
```

(or `claude plugin install ai-sdlc-superpowers --marketplace ivopogace/ai-sdlc`
from a terminal). It adds this repository as the `ai-sdlc` marketplace.
Update with `/plugin marketplace update ai-sdlc`. The skill is its own
command: `/ai-sdlc-superpowers 42` (fully qualified,
`/ai-sdlc-superpowers:ai-sdlc-superpowers`).

**Another host.** Point it at `skills/ai-sdlc-superpowers/` and see
[references/hosts.md](skills/ai-sdlc-superpowers/references/hosts.md#without-hooks).

## Use

- `/ai-sdlc-superpowers 42` or `/ai-sdlc-superpowers https://github.com/o/r/issues/42`: start, or resume.
- `/ai-sdlc-superpowers 41 42 43`: a fleet. The session you typed it in triages all of them
  in parallel, starts one session per issue that can run now, and brings you
  every gate together.
- `/ai-sdlc-superpowers 42 go`: skip Gate 1 when the ticket is CURRENT, states its
  criteria and is R0 or R1 (the guard checks the verdict and tier itself).
  The contract is still posted. Gate 2 is never skipped.
- `/ai-sdlc-superpowers 42 full` (or `express`, `standard`): name the lane. R2 is always FULL.
- `/ai-sdlc-superpowers docs/bugs/login.md`: any file or pasted text works as the issue.
- Answer a gate by replying in the session. With several gates open at once
  (a fleet), start each answer with its key: `42: yes`. A gate passes only on
  a clear yes; anything else (a question, a change) is read and acted on, and
  the gate is asked again.
- Run `/ai-sdlc-superpowers 42` again after reviewers comment, CI changes, or to say "merge".

State lives in `<repo>/.superpowers/sdlc/<key>/` (git-ignored): `ledger.md`,
`issue.md`, `reality.md`, `contract.md`, `pr-body.md`, `evidence/`. The
ledger survives compaction and restarts, and `sdlc report <key>` turns
it into time per stage, time waiting on you, refused advances and nudges.

## Is it faster?

For one small issue, plain Superpowers is slower and costlier than just
asking an agent; that is why the loop has lanes. The gains come from not
building on stale tickets, from two gates instead of constant check-ins,
from several issues in flight at once, and from less rework after review.
Whether that nets out faster for you is a measurement, not a feeling (people
reliably overestimate their AI speed-up): the time report gives you the
numbers. Details and sources in [DESIGN.md](DESIGN.md#faster-or-slower).

## Files

```
skills/ai-sdlc-superpowers/             the same on every host
  SKILL.md                           the stage machine and the two gates
  references/hosts.md                each step on OpenCode, Claude Code, another host
  references/ground-truth.md         is the ticket still true? verdicts
  references/lanes.md                EXPRESS / STANDARD / FULL
  references/fleet.md                several issues in parallel sessions
  references/contract.md             how to write the contract
  references/skills.md               your own installed skills: rules, guidance, review
  references/risk.md                 R0 / R1 / R2
  references/verify.md               hygiene, verifier, clean room, bite check, fix wave
  references/publish.md              the review brief, push, CI watch
  references/feedback.md             re-entry, review comments, merge, cleanup
  references/ledger.md               ledger format and resuming
  scripts/engine.mjs                 the guard: stages, evidence checks, gates, refusals, nudges
  scripts/sdlc.mjs                   its command line, and the Claude Code hook entry
  scripts/ticket-drift               what moved in the code since the ticket
  scripts/clean-room                 run a command in a throwaway checkout; bite mode
agents/                              sdlc-verifier, sdlc-security-reviewer (Claude Code tool limits in the file; OpenCode's in the plugin)
.claude-plugin/plugin.json           this folder is the Claude Code plugin (the marketplace is ../.claude-plugin)
hooks/hooks.json                     the Claude Code guard hooks
hosts/opencode/index.js              the OpenCode plugin: registers skill, agents, command; prompt, permission and idle hooks
hosts/opencode/command.md            the OpenCode /ai-sdlc-superpowers command (in Claude Code the skill is the command)
test/guard.test.mjs                  unit tests for the engine and both adapters (node --test test/*.test.mjs)
evals/                               live scenarios on a real host, graded from git and the ledger (HOST=opencode|claude)
```

What was tested and what was not: [TESTING.md](TESTING.md). Why it looks
like this: [DESIGN.md](DESIGN.md).
