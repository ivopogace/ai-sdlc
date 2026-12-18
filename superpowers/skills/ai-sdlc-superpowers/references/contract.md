# The acceptance contract

Part of ai-sdlc-superpowers. The contract is what "done" means for this issue,
written so a machine can check most of it and a person can check the rest in
minutes. Your human partner approves it at Gate 1. Everything after argues
from it: the plan's Global Constraints, the verifier's checklist, the PR's
review brief, and the guard's checks at each stage. Keep the header
lines exactly as shown: `sdlc advance` reads `Risk:`, `Lane:` and `Base:`
from them, the criteria rows from the lines that start `| C<n> |`, and the
rows from your human partner's skills from the lines that start `| S<n> |`.

The design doc says how. The contract says what must be true when it is
finished, and how anyone can see that it is.

## Shape

Save it as `contract.md` in the state directory, in this form:

```markdown
# Contract: <issue key> <issue title>

Risk: R<0|1|2> (<one-line reason>)
Reality: <verdict> (<one line from reality.md>)
Lane: <EXPRESS|STANDARD|FULL>
Base: <base branch> @ <sha7>

## What changed since the ticket
<Only for DRIFTED or PARTLY DONE: what the ticket assumed, what is true
today, and how that changes the ask. Omit for CURRENT.>

## Criteria

| # | When … | then … | Check | Pass when |
|---|--------|--------|-------|-----------|
| C1 | <situation, in the issue's words> | <observable result> | `<command>` | <exit 0 / output contains "…" / file … equals …> |
| C2 | … | … | manual: <what a person does, in under two minutes> | <what they see> |

## From your skills

| # | Rule for this change | Check | Pass when | Skill |
|---|----------------------|-------|-----------|-------|
| S1 | <one rule from the skill, as it applies here> | `<command>` | <exact pass condition> | <skill name from skills.md> |

<Only when skills.md marks a skill `rules` (see [skills.md](skills.md)). At
most five rows; the last column names the skill exactly as skills.md does.
Omit the section when no skill applies.>

## Already true

<PARTLY DONE only: the ticket's criteria that today's code already meets,
each with the evidence (commit, PR, check output). Not rebuilt.>

## Must not change

- <behavior other code or users rely on near this change, with the check
  that pins it: an existing test, a call site, a public output>

## Edge cases

- <input or condition the issue does not mention but a user will meet> → <expected behavior>

## Non-goals

- <what this change deliberately leaves alone>

## Always

- Full suite: `<test command>` passes, apart from the baseline's known
  failures: <list from reality.md, or "none">.
- New tests fail with the change reverted (checked in VERIFY).
- Hygiene scan clean (checked in VERIFY).
```

## Writing good criteria

- **One observable result per row.** "Login works" is not a criterion.
  "Given an expired session, opening /account redirects to /login with
  `?next=/account`" is.
- **Use the issue's words for the situation**, so your human partner
  recognises their request in the table.
- **Every row has a check.** Prefer a command that exercises the behavior
  from outside: a test that names the criterion (`-t "C1 …"`), a CLI call, a
  `curl` against the dev server, a script in the state directory. A
  `manual:` check is allowed only when no command can observe the result
  (visual layout, a third-party UI); keep those few, and say exactly what to
  look at.
- **At least one check from outside, where you can.** If every check is a
  unit test the implementer writes, the same mind wrote the requirement's
  proof and its code. Where the behavior is reachable from outside (a CLI
  call, an HTTP request, a script against the built package), make one row
  check it that way.
- **Look for who depends on it.** Search the call sites, public outputs and
  documented behavior around the change. What must keep working goes under
  "Must not change", each with the check that pins it.
- **Checks you will write count.** A row's check may name a test that does
  not exist yet; the plan must then create it, and the plan's task that owns
  it names the row.
- **Pass conditions are exact.** Exit codes, literal strings, counts. Not
  "looks right".
- **Edge cases come from the reader's side.** Empty input, the second time,
  the wrong user, the slow network, the old data that is already in
  production. Pick the few most likely to bite; each becomes a test in the
  plan's Review Focus.
- **Non-goals stop scope creep both ways.** They tell the implementer what
  not to touch and tell the reviewer what not to ask for.

## For a bug

The first criterion reproduces the bug: its check fails today. GROUND-TRUTH
already ran it on the base; paste that failing output under the table. A
bug with no reproduction never reaches this point: GROUND-TRUTH stops it as
CANNOT REPRODUCE.

## Changing the contract later

The contract changes only at a gate. If BUILD or VERIFY shows a criterion is
wrong or impossible, stop (it is one of the stop conditions), show the row,
what you found, and your proposed replacement, and wait. A ruling may refine
how a criterion is checked; it never changes what the criterion demands.
