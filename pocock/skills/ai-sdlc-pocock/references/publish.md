# PUBLISH and CI

Part of ai-sdlc-pocock.

## The review brief

Agent-written pull requests cost reviewers most where the reviewer has to
reconstruct what the agent knew. Matt Pocock's `pr` skill answers that with
the smallest visual that makes the change clear, before/after evidence and
a merge-danger call. The loop has the evidence already, measured by the
guard: the criteria red at BASE (`evidence/red.log`) and green at HEAD,
each biting. Call the Skill tool with "pr", then write `pr-body.md` in the
state directory. Follow the repository's PR template if it has one, mapping
these sections onto it; `sdlc gate <key> 2` refuses a brief without the
first four headings or the `Door:` line.

```markdown
Closes #<n>

## Summary
<pr skill: the smallest view that makes the point: pseudocode, call tree,
component tree, file tree, Mermaid, or a diff-sketch. Glossary words.>

## Evidence
- **Before:** <the criteria at BASE, from sdlc red: C1 fails with "…">
  **After:** <the same rows at HEAD, from sdlc verify: pass; each bites>
- Load-bearing: <n of m changed parts are caught by a check>.
  Not caught by any test: <each survivor id, file:line, and its reason; or "none">.

## Merge Danger
**Door:** <one-way | two-way>
**Blast Radius:** <one word>
<what could break and for whom>

## Contract
| # | Criterion | Seam | Result (sdlc verify, <sha7>) |
|---|---|---|---|
| C1 | … | … | PASS, bites |
| K1 | … | … | PASS, holds |
| S1 | … (from `<skill>`) | — | PASS |

Your skills: <review skills that ran and what they found; "Not used: n
skills had nothing for this change">.

## Review
<code-review's one-line summary per axis; anything parked, with the ruling.>

## How to verify by hand
<manual rows as steps, or "Nothing manual: every criterion has a command.">

## Decisions I made
<every Ruling: line from the ledger, verbatim, in order; or "None.">

## Deferred
<every deferred item, verbatim; or "None.">

## How this was made
Agent-written with <host and version> on Matt Pocock's skills
(<version or commit>), via ai-sdlc-pocock: <n> grilling rounds, <n>
slices, <n> verify rounds. Models: <controller / implementers / reviewers>.
```

Fill every section; "None." is an answer, a missing heading is not. Never
paste secrets, tokens, local absolute paths or private details. On GitLab,
the same body is the merge request description.

## Push and open

```bash
git push -u origin <branch>
gh pr create --draft --base <base> --title "<the issue title, as a change>" --body-file <state>/pr-body.md
```

`sdlc log <key> "PR: #<n> <url>"`. A rejected push (the remote branch moved):
fetch, merge, `sdlc verify` again, push. Never force-push. No remote: the
branch is local, the brief is `pr-body.md`; go to MERGE-READY.

## CI

Watch in the **background**, then end your turn:

```
gh pr checks <n> --watch --fail-fast --interval 30 > <state>/evidence/ci-<round>.log 2>&1; echo exit=$?
```

- "no checks reported" at once: find out why before concluding there is no
  CI (workflows that skip drafts, path filters, a first-time contributor's
  run waiting for approval). Draft-skipping CI: `gh pr ready <n>` (the guard
  allows it once you are at CI) and watch again.
- **exit=0:** `sdlc log <key> "CI 1: green <sha7>"`, then MERGE-READY.
- **Failure:** `gh run view <run-id> --log-failed > <state>/evidence/ci-<round>-failed.log`,
  call the Skill tool with "diagnosing-bugs", one fix subagent, `sdlc verify`
  again, push, watch again. A failure the diff cannot reach (a flaky test
  elsewhere, an outage): re-run the failed jobs once and record a ruling; a
  second failure of the same job is real. Three rounds for the same check is
  a stop.

## What else blocks a merge

`gh pr view <n> --json mergeStateStatus,reviewDecision,statusCheckRollup`.
`BLOCKED` with green checks means a required review, a required check that
never ran, or a code owner. Name it at Gate 2 instead of calling it ready.

## The ticket moved

At PUBLISH and again at MERGE-READY, compare the ticket with what
GROUND-TRUTH saw. A comment that changes the ask, new criteria, a close or
a new assignee is a stop: show the difference and ask whether the contract
changes (another grilling round).
