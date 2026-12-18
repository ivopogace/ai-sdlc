# PUBLISH and CI

Part of ai-sdlc-superpowers.

## The pull request is a review brief

Agent-written pull requests are merged less often than people's and cost
reviewers more, mostly because the reviewer has to reconstruct what the
agent knew. The PR body hands that over. Write it for a reviewer with five
minutes who has not read the issue. Follow the repository's PR template if
it has one, mapping these sections onto its headings; otherwise use these:

```markdown
Closes #<n>

## What and why
<Two or three sentences in the issue's words: the problem, the change, who notices.>

## Contract
| # | Criterion | Check | Result |
|---|-----------|-------|--------|
| C1 | … | `…` | PASS (clean room, <sha7>) |
| C2 | … | manual | see below |
| S1 | … (from `<skill>`) | `…` | PASS (clean room, <sha7>) |

Your skills: <the review skills that ran and what they found; "Not used: n
skills had nothing for this change">.

Full suite: PASS. New tests fail without the change: yes (<test names>).

## Where to look
<The two or three places a careful reviewer should read, with file paths and
why: the riskiest logic, the decision most likely to be wrong, anything R2.>
<If the diff is over ~400 changed lines, the order to read the commits in.>

## How to verify by hand
<Each manual row as numbered steps, or "Nothing manual: every criterion has a command.">

## Decisions I made
<Every `Ruling:` line from the ledger, verbatim, in order. Or "None.">

## Deferred
<Every deferred minor and parked finding, verbatim. Or "None.">

## How this was made
Agent-written with <host and version> and the Superpowers skills
(<version or commit>), via ai-sdlc-superpowers. Design: `<design doc path>`.
Plan: `<plan path>`. Models: <controller / implementers / reviewers>.
```

Fill every section; "None." is an answer, a missing heading is not. Never
paste secrets, tokens, local absolute paths or private details from logs.

## Push and open

```bash
git push -u origin <branch>
gh pr create --draft --base <base> --title "<issue title, as a change>" --body-file <state>/pr-body.md
```

Record the PR number and URL. If the push is rejected because the remote
branch moved, fetch and merge it (never force-push), re-run VERIFY, then
push. With no remote or no `gh`, stop at a local branch, write the brief to
`<state>/pr-body.md`, and tell your human partner; that is the whole of
PUBLISH and CI for this repository.

## CI

Watch the checks in the **background**, then keep working or end your turn:

```
gh pr checks <n> --watch --fail-fast --interval 30 > <state>/evidence/ci-<round>.log 2>&1; echo exit=$?
```

run the way [hosts.md](hosts.md) says, so the host tells you when it exits. Do not poll, sleep, or call the watch again while it runs.

If the watch ends at once with "no checks reported", find out why before
concluding there is no CI: many workflows skip draft PRs (`if:
github.event.pull_request.draft == false`, or `types:` without
`ready_for_review`), filter on paths or branches, or wait for a maintainer
to approve a first-time contributor's run. Draft-skipping CI: mark the PR
ready (`gh pr ready <n>`) once VERIFY is clean, and watch again. Approval
needed: that is a wait on a person; say so at Gate 2. Record what you
found.

When it ends:

- **exit=0:** show the last lines of the log, record `CI: green <sha7>`,
  go to MERGE-READY.
- **Failure:** `gh run view <run-id> --log-failed > <state>/evidence/ci-<round>-failed.log`.
  Load `systematic-debugging`. Reproduce the failure locally when you can.
  Dispatch one fix subagent with the log path and your diagnosis, then
  re-run VERIFY's clean room for the affected checks, push, watch again.
- **A failure in code the diff cannot reach** (a flaky test elsewhere, an
  outage): re-run the failed jobs once
  (`gh run rerun <run-id> --failed`), and record a ruling. A second failure
  of the same job is not flaky; treat it as real.

Three rounds of fixes for the same failing check is the cap. After that it
is a stop condition: show the failure, what you tried and your best
diagnosis.

## What else blocks a merge

`gh pr view <n> --json mergeStateStatus,reviewDecision,statusCheckRollup`
before MERGE-READY. `BLOCKED` with green checks usually means a required
review, a required check that never ran, or a CODEOWNERS approval. Name the
exact missing thing at Gate 2 ("needs an approval from @team/payments")
instead of calling it merge-ready.

## The ticket moved

At PUBLISH and again at MERGE-READY, compare the ticket's `updatedAt` and
comments with what GROUND-TRUTH saw. A new comment that changes the ask,
new criteria, a close, or a new assignee is a stop: show the difference and
ask whether the contract changes. A comment that changes nothing is recorded
and ignored.

## Base branch moved

Before MERGE-READY, `gh pr view <n> --json mergeable,mergeStateStatus`. If the
base moved and the branch is behind or conflicting: `git fetch origin <base>`
and `git merge origin/<base>` (no rebase of a pushed branch), resolve
conflicts against the contract, re-run VERIFY and CI.
