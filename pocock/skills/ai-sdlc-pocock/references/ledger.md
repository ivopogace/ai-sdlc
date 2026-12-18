# The ledger, and resuming

Part of ai-sdlc-pocock. `ledger.md` in the state directory is the loop's
memory; the guard's own state (outside the repository) holds what the
model must not be able to change: stages, gates, the baseline, the red run,
every verify result, the approved contract's fingerprint.

## Lines

The guard writes the stage, gate, baseline, red, slice and verify lines
(they end in `[guard]`; `sdlc log` refuses to write them). Add the rest
with `sdlc log <key> "<line>"`, one line each, as it happens; it puts the
UTC time in front:

- `Risk: R1 — <reason>`, `Reality: CURRENT — <reason>`
- `Ruling: <what> — <why> — <cost if wrong>`
- `Deferred: <item>`
- `Survivor H3: <why it needs no test>`
- `PR: #<n> <url>`, `CI 1: green <sha7>` or `CI 1: red — <check>`
- `Merged: <sha7>`

`sdlc report <key>` reads them back: time per stage, time waiting on a
person, grilling rounds, slices, verify and CI rounds, rulings, refusals,
nudges, the load-bearing line, and which of your skills caught something.

## Resuming

1. `sdlc status <key>`, the whole ledger, `contract.md`, `slices.md`, and
   `git log --oneline <base sha>..HEAD` in the issue worktree.
2. GROUND-TRUTH or GRILL, and the ticket changed since `reality.md`: run
   GROUND-TRUTH again.
3. BUILD: `sdlc frontier <key>`. A slice that is `building` has a worktree:
   read its `git log`; if its implementer is gone, start a new one with the
   same brief (`sdlc slice` prints it again).
4. VERIFY or later and HEAD differs from the last verify: `sdlc verify`.
5. A PR exists: [feedback.md](feedback.md) first.

Never redo a gate your human partner already answered, and never treat a
gate as answered because a line is missing: ask again.
