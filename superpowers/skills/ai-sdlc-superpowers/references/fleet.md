# Fleet: several issues at once

Part of ai-sdlc-superpowers. Your human partner asked for several issues
(`/ai-sdlc-superpowers 41 42 43`, "take these three"). That request is their ask for
cross-session work. The time an agent saves is mostly lost if a person still
drives one issue at a time; it is won back by keeping several in flight, each
isolated, with the person seeing only gates. This session becomes the
**fleet session**: it triages, starts one session per issue, carries the
gates to your human partner in batches, and orders the merges. It writes no
code.

## 1. Triage, in parallel

For each issue: `sdlc start <key>`, save `issue.md`, and run INTAKE
and GROUND-TRUTH (`sdlc advance <key> …` each time). Do the GROUND-TRUTH reading in parallel: one
general-purpose subagent per issue, all dispatched in one message, each told to
follow `references/ground-truth.md` (give it the absolute path), write only
`reality.md` and `evidence/` in that issue's state directory, add ledger
lines only through `sdlc log` (absolute path), change nothing
in the repository, and return the verdict, risk tier, lane and the files the
change will most likely touch. Run the baseline suite once, here, not once
per issue, with `scripts/clean-room run` at the base SHA (not in the main
checkout, whose files may not match the base), and log it in every issue's
ledger.

Write `.superpowers/sdlc/board.md`:

```markdown
| Key | Verdict | Risk | Lane | Likely files | After | Session | Stage | Waiting on |
```

## 2. Decide what runs together

- A stop verdict (DONE, DUPLICATE, IN FLIGHT, CANNOT REPRODUCE) does not
  start; it goes in the first batch to your human partner.
- Two issues whose likely files overlap, or where one needs the other's
  result, run one **after** the other: the second starts once the first
  merges. Record it in the `After` column. Everything else runs at once.
- Machine limits decide how many at once, not a rule: each session runs
  builds and test suites. Start with three. If the suite needs something
  exclusive (one database, a fixed port, a device), either give each
  session its own (a port offset, a database name per key, if the project
  supports it) or run those issues one at a time; note which in the board.

## 3. Start one session per issue

For each issue that can start, start an independent session in the main
checkout with the brief below as its first prompt, the way
[hosts.md](hosts.md) says for your host (OpenCode: `session.create`;
Claude Code: a background `claude -p` per issue).

Independent sessions, not subagents: each one runs its own verifier and
implementers, which a subagent could not, and your human partner can open
any of them and talk to it directly. Record each session ID in the board.

The brief:

```
Use the ai-sdlc-superpowers skill and run it for <issue ref>.
GROUND-TRUTH is done: read <state dir>/ledger.md and reality.md, and resume at SHAPE.
You are part of a fleet coordinated by session <fleet session ID>.
At Gate 1, Gate 2 and any stop: open the gate with sdlc gate, write the full question
to <state dir>/gate.md, run `sdlc log <key> "Waiting: <Gate 1 | Gate 2 | stop>"`,
then, if you can message the fleet session (OpenCode: session.prompt), send it one line,
"[fleet] <key> <Gate 1 | Gate 2 | stop>: <state dir>/gate.md". Then end your turn.
Answers come back from the fleet session or from your human partner directly.
```

## 4. The gate inbox

When a session ends its turn at a gate (its ledger says `Waiting:` and
`sdlc status` shows the gate open), read that `gate.md`, update the board, and
bring every pending gate to your human partner together in one message,
and ask them to start each answer with its key ("42: yes", "43: make the
limit 50"). Lead with the stops and the Gate 1s, since those hold work
back. The guard records each answer against the key it names; an answer that names no key, while
several gates are open, answers none of them, so ask again. Then relay each
answer, verbatim, to its session so it wakes and reads it ([hosts.md](hosts.md):
OpenCode `session.prompt`; Claude Code `claude -p --resume <session id>`).

Between batches, end your turn. OpenCode wakes you when a session messages
you; with background `claude -p` runs, the host tells you when each one
exits. Do not poll.

## 5. Merge order

When two or more are merge-ready, check them against each other:
`git merge-tree --write-tree <branch A> <branch B>` for each pair. Propose
an order that merges the smallest and least conflicting first, and say which
ones will need an update after each merge. Merge only on your human
partner's words, one PR at a time. After each merge, tell the remaining
sessions, the same way you relay answers: "Base moved: <base> is now <sha7>. Update
per feedback.md." Start any issue whose `After` is now merged.

## 6. Close out

When every issue is merged, stopped or set aside, run
`sdlc report <key>` for each and post one summary: per
issue the lane, time from start to merge-ready, time waiting on a person,
fix rounds; and the fleet's total wall-clock against the sum of its
issues'. That last pair is how much the parallel run saved.
