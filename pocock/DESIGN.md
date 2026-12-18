# Why ai-sdlc-pocock is built this way

## Starting point

Matt Pocock's skills (checked at 1.3.2, December 2026) come in two kinds.
The flow skills (`grill-with-docs`, `to-spec`, `to-tickets`, `implement`,
`implement-spec`, `triage`, `setup-matt-pocock-skills`, ...) carry
`disable-model-invocation`: only a person can start them, and both Claude
Code and OpenCode honour that. The building blocks (`grilling`,
`domain-modeling`, `codebase-design`, `tdd`, `diagnosing-bugs`,
`code-review`, `pr`, `prototype`, `research`) are for a model to call.

So a loop cannot simply chain `/to-spec → /to-tickets → /implement-spec`.
Reading those skills' files and following them from inside another skill
would go around their author's choice, so this loop does not. It runs its
own grilling, slicing and building, shaped after the flow skills (design
tree and frontier rounds, tracer-bullet slices with blocking edges,
parallel implementers over the ready frontier, review at the end), calls
the building blocks by name, and picks up anything the person already made
with the flow skills: a spec, tickets, an agent brief from `triage`.

## The decision that matters most: the guard runs the checks

In the Superpowers loop the guard checks that evidence exists and has the
right shape (a verifier report for the exact HEAD with PASS rows and a
BITES line), and a verifier subagent runs the commands and writes that
report. That is far better than trusting the builder, but the report is
still a model's account of what it ran.

Here the guard runs everything itself, in a throwaway worktree of the
committed commit, and judges the result in code:

- **Pass conditions are a small grammar** (`exit 0`, `exit non-zero`,
  `output contains "…"`, `output lacks "…"`, `output matches /…/`, joined
  with `and`), so "it passed" is computed, never read from prose.
- **Results live in the guard's state**, outside the repository, where the
  hooks refuse edits. The evidence folder holds logs and the report for
  people; the model may add only `review.md`, `security.md` and CI logs.
- **Red before green is proven before Gate 1.** `sdlc red` runs every row
  at the base commit: criteria must fail, must-not-change rows must pass, a
  bug's repro must fail for the right reason (a missing command does not
  count). A criterion that already passes is either done or cannot tell the
  change apart, and the person sees that before approving.
- **Bite after green.** Source files go back to the base with the tests
  kept; every criterion must fail again and every must-not-change row must
  still pass.
- **Load-bearing parts.** Each changed hunk, and each block inside new code
  with its closing line, is undone alone; the rows and the suite run again.
  A part nothing notices is a survivor. It is not a failure (dead-code
  guards and logging survive honestly), but it must be tested or explained
  in the ledger, and the PR names it. This is mutation testing at the
  granularity of the change, which a reviewer cannot do by reading.
- **The contract is frozen at Gate 1** by hash. A verify of a different
  contract does not count; changing the contract means another grilling
  round.

## Other choices

- **Seams before tests.** `codebase-design` and `tdd` both say tests go
  through agreed seams. The contract lists them, and each criterion names
  one, so "a test here would be easier" is a new grilling round, not a
  silent change.
- **Slices are a graph the guard reads.** `slices.md` holds each slice's
  deliveries and blocking edges; the guard refuses cycles, criteria no
  slice delivers, starting a blocked slice, and verifying before every
  slice is merged and its worktree removed. One slice is built in the issue
  worktree; several get one worktree and one implementer each.
- **Doors.** The `pr` skill's one-way and two-way doors feed risk: a
  one-way door is R2, which adds a read-only security reviewer and forbids
  skipping Gate 1.
- **Your own skills.** Same idea as the Superpowers loop's, kept on
  purpose: a person should not have to configure anything for their own
  skills to count. Rules become S rows the guard runs; review skills join
  `code-review`'s Standards axis and must show their findings in
  `review.md`; how-to skills go to the slice that needs them.
- **One worktree per issue from the start**, created by `sdlc start`, so
  the person's checkout is never touched, and several issues run side by
  side with one inbox for their gates.

## Where it beats the Superpowers loop, and where it does not

Better:

- No result the loop relies on comes from a model. Red at the base, bite,
  load-bearing parts, hygiene and S rows are all run and judged by the
  guard.
- Red-before-green is proven before the contract is approved, not only
  after the build.
- The load-bearing check finds untested parts of the change, which neither
  a bite check nor a reviewer finds reliably.
- Parallel slices with a dependency graph the guard enforces, instead of a
  plan the model follows.

Not better, or not yet known:

- **More ceremony for tiny changes.** Every criterion needs a command and
  a pass condition the grammar can judge; a one-line typo fix still goes
  through red and verify. The Superpowers loop's EXPRESS lane is lighter.
- **Slower verify on large changes.** Each part is undone and the rows and
  suite run again: with a slow suite that is minutes per part. It is capped
  at 40 parts (`SDLC_HUNK_LIMIT`); the rest are listed as unchecked.
- **Commands only.** Behaviour that no shell command can observe (a UI
  look, a manual flow) is a `manual:` row the person checks; the guard
  cannot help there, and neither loop can.
- **Live runs are fewer.** The Superpowers loop has more live runs behind
  it; this one has unit tests, a mutation check of its rules, and the
  Claude Code runs in [TESTING.md](TESTING.md). OpenCode live runs are
  yours to do.
- **It depends on the person running `/setup-matt-pocock-skills`** once per
  repository, an extra step the Superpowers loop does not have.
