# Several issues at once

Part of ai-sdlc-pocock. `/ai-sdlc-pocock 41 42 43` asks for these together.
The time an agent saves is mostly lost if the person still drives one issue
at a time, so: one session, every issue in its own worktree and branch,
their questions in one message, and every ready slice of every issue built
at once.

1. **Triage in parallel.** `sdlc start <key> "<title>"` for each (each gets
   its own worktree). Run INTAKE yourself, then one general subagent per
   issue, all in one message, for GROUND-TRUTH: each follows
   [ground-truth.md](ground-truth.md) (absolute path), works only in its
   issue's worktree, writes only `reality.md` and evidence there, logs only
   through `sdlc log`, runs `sdlc baseline` for its key, and returns the
   verdict, risk, door, likely files and the open decisions.
2. **Overlap.** Two issues whose likely files overlap, or where one needs
   the other, run one after the other: the second starts grilling once the
   first is merged. Say so in the first round.
3. **One grilling message.** Each round asks every issue's frontier,
   grouped by key (`42 Q1`, `43 Q1`), each with its recommendation. Open it
   with `sdlc gate 41,42,43 1 "<summary>"`. A plain yes answers every issue
   in that message; an answer that names a key (`42: use 50`) goes to that
   key only. Stop verdicts lead the message.
4. **One build.** Treat every issue's frontier as one: start an implementer
   for every ready slice of every issue in one message, merge each into its
   own issue branch.
5. **Verify and publish per issue.** `sdlc verify` per key (one at a time:
   they share the machine), one `code-review` per issue, one PR per issue.
6. **Merge order.** `git merge-tree --write-tree <branch A> <branch B>` for
   each pair; propose merging the smallest, least conflicting first; Gate 2
   per PR, opened together. After each merge, the others merge the new base
   and verify again.
7. **Close out.** `sdlc report <key>` for each, and one summary: per issue
   the time to merge-ready and the wait on a person; overall wall-clock
   against the sum.

More than about five at once fills one session's context. Then ask the
person to start a second session for the rest.
