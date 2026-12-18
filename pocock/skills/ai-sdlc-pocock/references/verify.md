# VERIFY: the guard runs it, two reviewers read it

Part of ai-sdlc-pocock. Agent-made changes fool themselves in four places:
the builder checks its own work, checks pass because of something left on
the machine, tests pass while testing nothing, and code nobody asked for
rides along. VERIFY closes each with code, not with another model's word,
and then spends model judgment only where judgment is needed.

## 1. `sdlc verify <key>` (in the background)

From the issue worktree, everything committed. The guard:

1. checks out HEAD in a throwaway worktree, runs the baseline's setup and
   build;
2. runs every C, K, S and A row and judges its pass condition in code
   (a failure is run once more; passing the second time is FLAKY, not a
   pass), and the suite;
3. puts every changed non-test file back to BASE, keeps the new tests, and
   runs the C and K rows again: each **C row must now fail** (it bites),
   each **K row must still pass**;
4. undoes each changed part of the source on its own (every diff hunk, and
   inside new code every block: a function, a branch, a loop) and runs the
   rows, then the suite, to see if anything notices. A part nothing notices
   is a **survivor**: code no check depends on;
5. scans the diff for secrets, `[DEBUG-…]` tags left by `diagnosing-bugs`,
   focused or skipped tests, debugger calls, conflict markers and large
   binaries.

It writes `evidence/verify-<n>/report.md` and `verify.log`, and keeps the
result in its own state, which is what `sdlc advance` reads. You cannot
write that report; the hooks refuse it.

Show the report's table in this conversation.

## 2. code-review, both axes

Call the Skill tool with "code-review". Its fixed point is BASE (the
ledger's base SHA). Its spec is `contract.md` together with `issue.md`.
Its standards sources are what it finds in the repository plus the
`SKILL.md` of every skill `skills.md` marks `review`. It runs its Standards
and Spec sub-agents in parallel; keep their reports apart, as it says.

Save its aggregated report as `evidence/verify-<n>/review.md`, beginning
with `Commit: <HEAD sha>`, with its `## Standards` and `## Spec` sections,
naming each `review` skill with its findings. Every `review:` row of the
contract is judged in the Spec section, by row id.

## 3. R2: the security reviewer, in parallel

Write `git diff --merge-base <BASE> HEAD` to `evidence/verify-<n>/package.diff`
and start `ai-sdlc-pocock-security` in the same message as `code-review`'s
sub-agents. Save its answer as `evidence/verify-<n>/security.md` (it starts
with `Findings:`).

## 4. Survivors

For each survivor the report names, decide:

- it is behaviour the contract wants: the slice's test at the agreed seam
  should notice it; that is a finding for the fix wave;
- it is speculative (Matt Pocock's smell baseline: Speculative Generality):
  delete it in the fix wave;
- it needs no test (a log line, a defensive guard the ADRs require):
  `sdlc log <key> "Survivor H<n>: <why it needs none>"`. It is named in the
  PR so the reviewer sees it.

## 5. One fix wave per round

Everything hard goes to **one** fix subagent (the general agent; for a
slice-shaped fix, `ai-sdlc-pocock-implementer`): failing or non-biting
rows, hygiene findings, survivors to test or delete, Standards violations
of a documented rule, Spec findings (missing, wrong, scope creep), Critical
and Important security findings. Verify each review finding against the
code before you accept it. Judgment-call smells and Minor findings never
cause a round: they go to the PR's Deferred list. The fixer commits; then
`sdlc verify` again, round `n + 1`.

`sdlc verify` refuses a fourth round after three without a pass: that is a
contract you cannot meet as written. Stop and show the person the failing
rows, the evidence and your proposal.

**When the contract itself is wrong** (a row cannot be met as written, or
checks the wrong thing), do not edit `contract.md` in place: the guard
froze it at Gate 1 and will not accept a verify of another contract. Run
`sdlc advance <key> GRILL "<why>"`, change the contract, `sdlc red` again,
and open Gate 1 for the change (one question, with your recommendation).
The commits stay. `go` does not skip this Gate 1: a contract reopened after
the build is always the person's call.

## 6. Leaving VERIFY

`sdlc advance <key> PUBLISH` (no remote: `MERGE-READY`) refuses unless the
last `sdlc verify` is for HEAD, passed, and ran the approved contract;
`review.md` is for HEAD with both axes and every `review` skill; R2 has
`security.md`; and every survivor has a test or a `Survivor` line.

`manual:` rows are the person's: list them in the brief under "How to
verify by hand".
