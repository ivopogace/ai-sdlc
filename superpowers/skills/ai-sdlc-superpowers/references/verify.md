# VERIFY: the contract, checked by someone else

Part of ai-sdlc-superpowers. The executor's reviews compared code with the plan.
VERIFY compares behavior with the contract, and three things make it worth
its cost:

- **Independent.** A verifier subagent that never saw the implementation
  runs the checks. Self-review rubber-stamps; a fresh reader does not.
- **Clean room.** It runs from a fresh checkout of the committed branch, so
  an uncommitted file, a stale build output or a local env tweak cannot make
  a check pass.
- **Tests that bite.** The new tests must fail with the change reverted.
  Tests the same agent wrote can pass while testing nothing.

## 1. Commit and record

Everything is committed (`git status --porcelain` empty apart from files the
finishing skill tells you to leave alone). Record `HEAD` as `VERIFY_SHA` in
the ledger.

## 2. Hygiene scan (you, before the verifier)

Cheap checks that catch what reviews skim past. Run them over
`git diff BASE..VERIFY_SHA` and fix anything they find before dispatching:

- **Secrets:** anything that looks like a key, token, password, private
  key block or connection string with credentials. The project's own
  scanner if it has one (`gitleaks`, a pre-commit hook), else a grep for the
  usual shapes. A real secret is a stop: it may already be in a pushed
  commit.
- **Leftovers:** debug prints, `debugger`, `.only`/`fit`/`skip` added to
  tests, commented-out code, TODOs without an issue, stray files (logs,
  dumps, editor files, large binaries).
- **Scope:** every changed file is one the plan's file map (or, in EXPRESS,
  the shown change) names, or the contract needs. Anything else is a finding:
  revert it or record a ruling for why it belongs.
- **The project's own gates:** its formatter, linter and type checker, as
  its CI or contributing guide runs them.
- **Docs that describe the changed behavior:** README sections, docs pages,
  CHANGELOG entries the repository keeps, help text, API schemas. Stale ones
  get updated in this change.

Record `Hygiene: clean` or what you fixed.

## 3. Dispatch the verifier

Start the `sdlc-verifier` subagent ([hosts.md](hosts.md) says how). If the
host does not know that agent (it is not installed, or it lives in an
uncommitted project folder that the worktree lacks), use the host's general
agent and put the agent file's rules into the prompt yourself; record that
as a ruling, since the host no longer enforces the verifier's read-only
tools. Only an agent named `sdlc-verifier` may write the report: the guard
refuses it from anyone else, you included. If the verifier is still running
when you would go on, end your turn and wait for it. Give it, as
file paths and short values, never pasted content:

- the contract path (its C rows and S rows are all checks to run),
- the repository root, `BASE` (the ledger's BASE SHA) and `VERIFY_SHA`,
- the full-suite command, and the baseline's known failures from
  `reality.md` (a test that failed on BASE and still fails is not a
  finding; a new failure is),
- the evidence directory (`<state>/evidence/verify-<n>/`, `n` counting
  rounds from 1),
- the absolute path of this skill's `scripts/clean-room`,
- which files are the change's source files and which are its tests
  (`git diff --name-only BASE VERIFY_SHA`, split by the project's test
  layout). Give the split; do not make it guess.

Ask for this report, written to `<evidence>/report.md`, with a short copy
returned. `sdlc advance` out of VERIFY reads the newest round's report: its
first line must name the commit it checked, every row must pass, every C and
S row whose check is a command must have a PASS row, and the bite row must
say BITES.

```
Commit: <VERIFY_SHA, full>
| Check | Result | Evidence |
| C1 | PASS / FAIL / CANNOT RUN | <log file>, <one line of output> |
...
| Full suite | PASS / FAIL | ... |
| Bite | BITES / DOES NOT BITE | ... |
Findings: <numbered, each with the criterion it breaks and the log line>
```

While it runs, do no work that touches the branch. When its report arrives,
show the table in this conversation.

## 4. Your human partner's review skills, in parallel

For each skill that `skills.md` marks `review`, start its reviewer in the
same message as the verifier, as [skills.md](skills.md) § VERIFY says, and
save its findings to `<evidence>/skill-<name>.md`. They join the fix wave
like the security reviewer's.

## 5. FULL lane: the security reviewer, in parallel

In the FULL lane, dispatch `sdlc-security-reviewer` in the same message as
the verifier: both are read-only on the branch, so they run side by side.
Give it the contract, the risk reason, and a review package (the
subagent-driven-development `scripts/review-package` over `BASE..VERIFY_SHA`
if you have that skill's path; otherwise `git log`, `git diff --stat` and
`git diff -U10` for the range redirected into `<evidence>/package.diff`).
It returns findings graded Critical, Important or Minor.

## 6. Manual checks

`manual:` rows are not the verifier's. List them in the PR brief under
"How to verify by hand", each with its exact steps; they are your human
partner's at Gate 2.

## 7. Findings: one fix wave, one re-verify

If anything failed (a check, the suite, the bite, a Critical or Important
security finding):

1. Load `systematic-debugging` before deciding anything about a failure you
   do not already understand.
2. Load `receiving-code-review` for the security and skill-review findings: verify each
   against the code before accepting it.
3. Dispatch **one** fix subagent (the general agent) with the full list of
   accepted findings, the evidence paths, the contract, and the rule that it
   commits and runs the failing checks before reporting. One fixer for the
   whole list, never one per finding.
4. Run VERIFY again from step 1 with `n + 1`.

Two rounds is the cap. After the second, anything still failing is a stop
condition: a contract you cannot meet as written. Stop and show your human
partner the failing row, the evidence and your proposal. Minor findings are
never a reason for a round: they go to the PR's "Deferred" list.

## When the bite check does not bite

A new test that still passes with the source change reverted is not testing
the change. Treat it as a finding against the test, not the code: the fix
subagent rewrites the test so it fails on BASE and passes on HEAD, and shows
both runs. A pure refactor (R0) is the one case with no bite: say so in the
ledger and the PR.
