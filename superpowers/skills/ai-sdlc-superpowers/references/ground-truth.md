# GROUND TRUTH: is the ticket still true?

Part of ai-sdlc-superpowers. A ticket is a claim someone made about the code on
the day they wrote it. The code has moved since: files were renamed, part of
the work landed in another PR, a later comment changed the ask, someone else
picked it up, the bug was fixed by accident. Building from a stale ticket is
the most expensive way to be wrong, because everything after it (contract,
plan, code, review) is built correctly on the wrong thing.

So before SHAPE, check the ticket against the repository, and let what you
find decide how much brainstorming it needs. Write the result to
`reality.md` in the state directory. Most of this is reading; do it in one
pass, in this order.

## 1. Read the whole ticket, newest first

- `gh issue view <n> --json title,body,comments,labels,assignees,createdAt,updatedAt,state,milestone`
  and the timeline for linked work:
  `gh api repos/{owner}/{repo}/issues/<n>/timeline --paginate` (look for
  `cross-referenced` PRs and `referenced` commits).
- Later comments supersede the body. A maintainer's "actually, let's do X
  instead" is the ask now. Note every place the body and the latest word
  disagree.
- Linked or parent issues: read their state. A closed parent or a "won't
  do" on a sibling changes this one.

## 2. Is someone already on it, or is it already done?

- Open PRs or branches for it: the timeline, `gh pr list --state all --search "<n>"`,
  and this skill's `scripts/ticket-drift ... -i <n>` (commits and branches
  that mention it). An assignee other than your human partner, or an open
  PR by someone else, is a stop: ask before duplicating their work.
- Merged PRs or commits that reference it: read what they did.

## 3. Has the code moved under it?

List every concrete thing the ticket names: file paths, functions, classes,
endpoints, config keys, CLI flags, error messages, UI strings. Run
`bash scripts/ticket-drift -r <base ref> -s <createdAt date> -i <n> -- <term> <term> ...`.
For each term it says whether it still exists, where, and which commits
touched it since the ticket was written. A term that is MISSING or heavily
changed means the ticket describes code that is not there any more: find
what replaced it (the rename, the new module) before you design against it.

## 4. Does the problem still exist today?

- **Bug:** reproduce it on the current base, in a clean room
  (`scripts/clean-room run` at the base SHA). Paste the failing output. If
  it does not reproduce, load `systematic-debugging` and try the reporter's
  conditions (version, data, config) before concluding it is fixed.
- **Feature:** check whether the behavior, or part of it, already exists:
  the code, the docs, a flag that enables it.
- **Each acceptance criterion in the ticket:** mark it *still needed*,
  *already true* (with the evidence), *contradicted* (by current code, a
  later decision, an ADR, the docs) or *unclear*.

## 5. The repository's own rules

Read, if present: `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, the PR
template, `CODEOWNERS`, and any project skill or command that describes how
this repository does feature work. Where they differ from this skill (branch
names, commit style, required checks, who reviews, an SDLC of their own),
they win. Note what applies in `reality.md`.

## 6. The baseline

Run the full suite on the base SHA in a clean room before anything changes.
Record which tests already fail or are flaky (run a failure twice). Those are
not yours to fix and must not be blamed on the change later; list them in
the contract's "Always" section as known failures. Note what the suite needs
that this machine may not have (a database, Docker, network, secrets, a
port). A check that cannot run here is said at Gate 1, not discovered at
VERIFY.

## The verdict

End `reality.md` with one verdict, on a line of its own,
`Verdict: <VERDICT> — <one-line reason>`, and route on it (`sdlc advance`
reads that line; a stop verdict cannot move on to SHAPE):

| Verdict | Meaning | Route |
|---|---|---|
| **CURRENT** | The ticket matches today's code; nothing material changed. | SHAPE as normal. `go` may skip Gate 1 under its rules. |
| **DRIFTED** | The ask still makes sense, but the code it describes moved, or later comments changed it. | SHAPE runs full brainstorming (no one-message shortcut from `go`). Gate 1 is never skipped and opens with "What changed since the ticket", then the contract written against today's code. Offer the updated ticket text as a comment; post only on a yes. |
| **PARTLY DONE** | Some criteria are already true. | As DRIFTED; the contract covers only what is still needed, and lists the rest as "already true" with evidence. |
| **DONE** | Every criterion is already true. | Stop before SHAPE. Show the evidence (the commit or PR, the clean-room proof). Offer to close the ticket with a comment linking it; do so only on a yes. |
| **DUPLICATE** | Another ticket or PR covers the same ask. | Stop. Show both. Ask which one to keep. |
| **IN FLIGHT** | Someone else has an open PR, branch or assignment for it. | Stop. Show it. Ask. |
| **CANNOT REPRODUCE** | A bug that does not reproduce on today's base after trying the reporter's conditions. | Stop. Show what you tried. Offer to ask the reporter for details. |

Record `Reality: <verdict> — <one-line reason>` in the ledger. The verdict
and `reality.md` go to brainstorming as context, so its first question —
"what do you actually know?" — is answered from the code as it is today,
not from the ticket as it was.
