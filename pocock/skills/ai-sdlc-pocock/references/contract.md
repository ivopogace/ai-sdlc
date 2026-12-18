# The contract

Part of ai-sdlc-pocock. The contract is what "done" means, written so the
guard can check almost all of it in code and a person can check the rest
in minutes. The person approves it in the last grilling round. The guard
then runs it three times: at BASE before Gate 1 (`sdlc red`: every
criterion red), at HEAD after the build, and at HEAD with the source put
back to BASE (`sdlc verify`: every criterion bites). Keep the header lines
exactly as shown; the guard reads them.

## Shape

Save as `contract.md` in the state directory:

```markdown
# Contract: <key> <title>

Type: <feature | bug | refactor | docs>
Risk: R<0|1|2> (<reason>)
Door: <two-way | one-way> (<why, from the pr skill's merge danger>)
Reality: <verdict> (<one line>)
Base: <base branch> @ <sha7>
Repro: C1                                  (bug only: the row that reproduces it)
Tests: <globs, only if the test layout is unusual>   (optional)
Hygiene allow: <globs> — <why>             (optional: fixtures with fake keys)

## What changed since the ticket
<DRIFTED or PARTLY DONE only.>

## Seams
- <seam name>: <what tests through it catch; what they miss>

## Criteria

| # | When … | then … | Seam | Check | Pass when |
|---|---|---|---|---|---|
| C1 | <situation, in the glossary's words> | <observable result> | <seam name> | `<command>` | exit 0 and output contains "…" |
| C2 | … | … | … | manual: <what a person does, under two minutes> | <what they see> |
| C3 | … | … | … | review: <what a reader judges> | <the rule> |

## Must not change

| # | What keeps working | Check | Pass when |
|---|---|---|---|
| K1 | <behaviour others rely on> | `<command>` | exit 0 |

## From your skills

| # | Rule for this change | Check | Pass when | Skill |
|---|---|---|---|---|
| S1 | <one rule, as it applies here> | `<command>` | exit 0 | <skill name from skills.md> |

## Always

| # | Gate | Check | Pass when |
|---|---|---|---|
| A1 | <the project's linter or type check, as CI runs it> | `<command>` | exit 0 |

## Already true
<PARTLY DONE only: criteria already met, with evidence.>

## Edge cases
- <input or condition> → <expected behaviour> (each one a C row or a test in its slice)

## Non-goals
- <what this change leaves alone>
```

## Rows

| Kind | Must pass at HEAD | With the source put back to BASE | At BASE before Gate 1 |
|---|---|---|---|
| **C** criterion | yes | must **fail** (it bites) | must fail (red) |
| **K** must not change | yes | must still pass | must pass |
| **S** from your skills | yes | not run | not run |
| **A** always (lint, types) | yes | not run | not run |

A K row pins named behaviour (named tests, or a command), never the whole
suite: the guard runs the suite itself, and with the source put back the
new tests in it fail by design. The guard refuses a K row that is the
suite command.

For `Type: refactor` and `docs`, C rows are not expected to bite or be red
(behaviour is meant to stay the same) and the load-bearing check is
skipped; K rows carry the weight.

**Check** is a command in backticks, run with `bash -c` from the root of a
clean checkout (after the baseline's setup and build), or `manual:` or
`review:`. Write `\|` for a pipe inside a table cell. A script you need can
live in the state directory: call it by its absolute path.

**Pass when** is one of these, joined with `and`, judged in code against
the exit code and the combined output:

- `exit 0`, `exit <n>`, `exit non-zero`
- `output contains "<text>"`, `output lacks "<text>"`
- `output matches /<regex>/<flags>`

Anything else is refused at GRILL. "Looks right" is not a pass condition.

**Seam** names one of the `## Seams` entries; the guard refuses a C row
tested through a seam nobody agreed.

## Writing good criteria

- **One observable result per row**, in the issue's and the glossary's
  words, so the person recognises their request.
- **Check through the seam, from outside where you can:** a CLI call, an
  HTTP request, a test that names the row (`-k C1`). If every check is a
  unit test the implementer writes, the same mind wrote the proof and the
  code; the bite and load-bearing checks catch much of that, an outside
  check catches more.
- **A check may name a test that does not exist yet.** Its slice creates
  it. At BASE it fails for that reason, which is fine for a feature; a
  bug's Repro row must fail for the bug's reason instead.
- **Look for who depends on it.** What must keep working near the change
  gets a K row with a check that passes today.
- **Keep `manual:` rows few** and exact. `review:` rows go to
  `code-review`'s Spec axis.
- **S rows:** at most five, from [skills.md](skills.md).
- **A rows:** the project's own gates (format, lint, types) as its CI or
  contributing guide runs them.
