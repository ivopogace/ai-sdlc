# GROUND-TRUTH: is the ticket still true?

Part of ai-sdlc-pocock. A ticket is a claim someone made about the code on
the day they wrote it. Building from a stale one is the most expensive way
to be wrong, because everything after it is built correctly on the wrong
thing. It is also where Matt Pocock's grilling rule starts: finding facts
is your job, never the person's. Do it here, in one pass, before the first
question, and write it to `reality.md`. You are in the issue's worktree, at
the base: what you read is what is true today.

## 1. Read the whole ticket, newest first

- The tracker the way `docs/agents/issue-tracker.md` says. GitHub:
  `gh issue view <n> --json title,body,comments,labels,assignees,createdAt,updatedAt,state`
  and `gh api repos/{owner}/{repo}/issues/<n>/timeline --paginate` for
  linked PRs and commits. Local: the file, and its `## Comments`.
- Later comments supersede the body. An **Agent Brief** comment (written by
  `triage` when it moved the issue to `ready-for-agent`) is the
  authoritative ask: its acceptance criteria are where the contract starts.
- **The person's own Pocock flow.** If the issue is a spec published by
  `to-spec`, or has tickets from `to-tickets` (sub-issues on GitHub, or
  `.scratch/<feature>/issues/NN-*.md` locally) with blocking edges, those
  tickets are the slices: carry them over as they are (titles, edges,
  criteria) instead of slicing again. Their decisions are settled; grill
  only what drifted since.
- Linked or parent issues: a closed parent or a "won't do" on a sibling
  changes this one.

## 2. Already on it, or already done?

Open PRs or branches for it (the timeline, `gh pr list --state all --search "<n>"`,
`scripts/ticket-drift … -i <n>`). An assignee other than your human partner
or someone else's open PR: verdict IN FLIGHT. Merged work that references
it: read what it did.

## 3. Has the code moved under it?

List every concrete thing the ticket names (paths, functions, types,
endpoints, config keys, flags, messages, UI strings) and run
`bash scripts/ticket-drift -r <base> -s <createdAt date> -i <n> -- <term> …`.
A term that is MISSING or heavily changed means the ticket describes code
that is not there any more: find what replaced it before you grill on it.

## 4. The project's language and decisions

Read `GLOSSARY.md` (or `GLOSSARY-MAP.md` and the glossaries it points to)
and the ADRs under `docs/adr/` that touch this area, as
`docs/agents/domain.md` says. Note every term the ticket uses that the
glossary defines differently or avoids, and every ADR the ask would
contradict. They become grilling questions, not silent choices. If none of
these files exist, proceed silently.

## 5. Does the problem exist today?

- **Bug:** call the Skill tool with "diagnosing-bugs" and do Phase 1 and
  Phase 2 only (stop before hypotheses): one tight, red-capable,
  deterministic command that shows the reporter's symptom on today's base,
  minimised. Keep it runnable from a clean checkout: a test command, or a
  script you save in the state directory and call by its absolute path. It
  becomes the contract's `Repro:` row, and `sdlc red` will run it at BASE
  and refuse a repro that is not red or whose command is not there. If no
  loop can be built after a real effort: verdict CANNOT REPRODUCE, with what
  you tried.
- **Feature:** does the behaviour, or part of it, already exist (code,
  docs, a flag)?
- **Each acceptance criterion:** *still needed*, *already true* (evidence),
  *contradicted* (by code, a later decision, an ADR) or *unclear*.

## 6. The repository's own rules

`AGENTS.md`, `CLAUDE.md` (its `## Agent skills` block), `CONTRIBUTING.md`,
`CODING_STANDARDS.md`, the PR template, `CODEOWNERS`. Where they differ
from this skill they win. They are also `code-review`'s standards sources.

## 7. The baseline

`sdlc baseline <key> [--setup "<install deps>"] [--build "<build>"] -- <suite command>`.
The guard runs it at BASE in a throwaway checkout. If the suite is red,
deselect the known failures in the suite command itself (`--deselect`,
`-k "not …"`, an exclude pattern), name them in `reality.md`, and baseline
again: the suite command must be green at BASE, so that red later means
the change. If nothing can run the suite here (it needs a database or
secrets this machine lacks), `sdlc baseline <key> --none "<why>"` and say so
in the first round. The setup and build you give are reused for every
clean room after.

## The verdict

End `reality.md` with `Verdict: <VERDICT> — <one-line reason>`:

| Verdict | Meaning | Route |
|---|---|---|
| **CURRENT** | Matches today's code. | GRILL. `go` may skip Gate 1 under its rules. |
| **DRIFTED** | The ask stands, but the code moved or later comments changed it. | GRILL; the first round opens with what changed. Never skipped. |
| **PARTLY DONE** | Some criteria already true. | As DRIFTED; the contract covers only what is left. |
| **DONE** | Every criterion already true. | Stop. Show the evidence; offer to close the ticket with a comment, only on a yes. |
| **DUPLICATE** | Another ticket or PR covers it. | Stop. Show both. Ask. |
| **IN FLIGHT** | Someone else is on it. | Stop. Show it. Ask. |
| **CANNOT REPRODUCE** | A bug with no red-capable loop on today's base. | Stop. Show what you tried; offer to ask the reporter. |

`sdlc log <key> "Reality: <verdict> — <reason>"`. A stop verdict goes to
DONE (`sdlc advance <key> DONE`); the guard removes the untouched worktree.
