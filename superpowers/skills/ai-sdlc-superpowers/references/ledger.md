# The ledger, and resuming

Part of ai-sdlc-superpowers. `ledger.md` in the state directory is the loop's
memory. Context compaction, a crashed server or a new session lose your
recollection; they do not lose the ledger, the branch or the PR.

## Format

`sdlc start <key>` creates it:

```markdown
# SDLC ledger: <key>
Stage: INTAKE
Started: <UTC timestamp>

## Log
- <UTC> stage INTAKE
```

`sdlc advance` rewrites the `Stage:` line and appends a log line, and
`sdlc gate` and the person's answer add the gate lines; those end in
`[guard]`, and `sdlc log` refuses to write them. Add everything else with
`sdlc log <key> "<line>"`, one line each, as it happens; it
puts the UTC time in front:

- `Risk: R1 — <reason>`, `Reality: CURRENT — <reason>`, `Lane: STANDARD — <reason>`
- `Baseline: <sha7> — suite pass` or the known failures
- `Base: main @ <sha7>` and `Branch: <name> @ <worktree path>`
- `Gate 1: asked`, `Gate 1: answered by person — "<their words>"`, or
  `Gate 1 skipped: go, CURRENT, R<n>` (the guard writes these)
- `Spec: <path>`, `Plan: <path>`, `SDD workspace: <path>`
- `Ruling: <what> — <why> — <cost if wrong>`
- `Deferred: <finding>`
- `Hygiene: clean` or what was fixed
- `VERIFY 1: <sha7> — 5/5 pass, suite pass, bites` or the failures
- `PR: #<n> <url>`, `CI 1: green <sha7>` or `CI 1: red — <check>`
- `Gate 2: asked`, `Gate 2: answered by person — "<quote>"`, `Merged: <sha7>`

Every log line starts with its UTC time. `sdlc report <key>` reads
them back: time per stage, time spent waiting on a person (from each
`asked` to the next line after it), fix and CI rounds. Write gate lines the
moment the question goes out and the moment the answer comes in, or the
report cannot tell work from waiting.

## Resuming

1. Read the whole ledger, `contract.md`, and `git log --oneline BASE..HEAD`
   on the branch.
2. If the stage is GROUND-TRUTH or SHAPE and the ticket's `updatedAt` is
   newer than `reality.md`, run GROUND-TRUTH again.
3. If the stage is BUILD, the executor has its own ledger (the SDD
   workspace line): load `subagent-driven-development` and follow its
   resuming rules with the same plan. Do not re-dispatch tasks the SDD
   ledger marks complete.
4. If the stage is VERIFY or later and HEAD differs from the last recorded
   `VERIFY` SHA, VERIFY again before anything else.
5. If a PR exists, go through `feedback.md` first: comments, CI or a merge
   may have happened while you were away.
6. Otherwise continue the stage the ledger names.

Never redo a gate your human partner already answered, and never treat a
gate as answered because the ledger is missing a line: ask again.
