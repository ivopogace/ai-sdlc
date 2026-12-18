# Slices: tracer bullets with blocking edges

Part of ai-sdlc-pocock. Matt Pocock's `to-tickets` breaks work into
**tracer-bullet** tickets: each a narrow but complete path through every
layer, demoable or verifiable on its own, sized for one fresh context
window, each declaring the tickets that block it. `implement-spec` then
works them as a **task graph**, always building the whole **frontier** of
ready tickets at once. Both are user-invoked, so this loop writes the
slices itself, in the same shape, and the guard enforces the graph.

If the person already ran `to-tickets` for this work, the tickets are the
slices: carry them over (title, edges, criteria mapped to contract rows).

## Shape

`slices.md` in the state directory:

```markdown
# Slices: <key>

## 01: <short title>
Blocked by: none
Delivers: C1, C2
Skills: <guidance skills for its files, at most three, or none>

<What it builds, end to end, from the user's side. No file paths.>

- [ ] <its acceptance criteria, in the contract's words>

## 02: <title>
Blocked by: 01
Delivers: C3, K1
Skills: none
…
```

The guard reads the `## NN: title` headings and the three fields. It
refuses a slice that delivers no contract row, a row no slice delivers, an
edge to a slice that does not exist, and a cycle.

## Rules

- **Vertical, not horizontal.** A slice cuts through schema, logic,
  interface and tests for one behaviour. "All the models, then all the
  endpoints" is horizontal: refused at review, and usually by the graph
  (nothing delivers a row until the end).
- **Prefactor first.** "Make the change easy, then make the easy change":
  a preparatory refactor is its own first slice, with K rows that pin the
  behaviour it must keep.
- **Edges only where one slice really gates another.** Every needless edge
  costs parallelism.
- **Wide refactors are expand, migrate in batches, contract:** add the new
  form beside the old, move callers over in batches (each a slice blocked by
  the expand), then remove the old form in a slice blocked by every batch.
- **One slice is fine.** A small change is one slice, built in the issue
  worktree with no subagents. Do not split work to look thorough.
