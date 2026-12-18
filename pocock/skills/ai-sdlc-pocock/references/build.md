# BUILD: the frontier, in parallel

Part of ai-sdlc-pocock, after Matt Pocock's `implement-spec` (which no
skill may call): the slices are a task graph, the **frontier** is every
slice whose blockers are merged, and the whole frontier is built at once,
one fresh implementer per slice in its own worktree, communicating through
pointers, not pasted content. The guard enforces the graph.

You are in the issue's worktree on the issue branch: it is the integration
branch. First commit the glossary and ADR changes from the grilling, if
any.

## One slice

`sdlc frontier <key>` says so. Build it here yourself: load the skills on
its `Skills:` line, call the Skill tool with "tdd", and work through the
seams the contract names for its rows, one test, one minimal
implementation at a time. For a bug, call the Skill tool with
"diagnosing-bugs" and carry on from Phase 3: the Repro row is the loop it
needs. Run the rows' checks and the suite, commit.

## Several slices

1. `sdlc frontier <key>`. For each slice it lists as ready, run
   `sdlc slice <key> <id>`: the guard makes the slice's worktree and branch
   from the integration branch's tip and prints the brief. It refuses a
   blocked slice.
2. Start one `ai-sdlc-pocock-implementer` subagent per ready slice, **all
   in one message, in the background** ([hosts.md](hosts.md)). Its prompt
   is the printed brief, nothing more: worktree, branch, integration
   branch, contract path, slices path, the slice id, the skills to load.
3. End your turn and let the host wake you as each one reports. Do not do
   a running implementer's work, and do not poll.
4. As each reports: from the issue worktree, `git merge --no-edit <slice branch>`.
   On a conflict, start one general subagent as the **merger**, with both
   branches, the contract and the two slices, and the rule that it resolves
   against the contract, runs the affected rows' checks and commits. Then
   `git worktree remove <slice worktree>`, copy the implementer's rulings
   and deferred items into the ledger, and run `sdlc frontier <key>` again:
   start every slice that became ready, the same way.
5. When every slice is merged and every slice worktree is removed,
   `sdlc advance <key> VERIFY` from the issue worktree. It refuses while a
   slice is not merged, a slice worktree is left, the tree is dirty, or the
   contract differs from the one approved.

A host without subagents builds the slices one at a time in frontier order,
each on its own slice branch the same way; record that as a ruling.

## What a slice may not do

Add a test at a seam the contract does not name, change a check or a pass
condition, reach into another slice's scope, or add code no row needs: the
load-bearing check will name it in the PR.
