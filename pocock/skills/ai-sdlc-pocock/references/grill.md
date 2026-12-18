# GRILL: to a shared understanding, and a contract

Part of ai-sdlc-pocock. Matt Pocock's answer to "the agent didn't do what I
want" is a grilling session. This stage is one, driven by his `grilling`
and `domain-modeling` skills (the same pair `/grill-with-docs` calls),
ending where his `to-spec` and `to-tickets` would: agreed seams, a
contract and tracer-bullet slices. Those two are user-invoked, so the loop
does their part itself, in the last round.

## 0. Before the first round

1. **Your human partner's skills.** `sdlc skills <key> [other repos …]`,
   then decide each row ([skills.md](skills.md)). Do it now: a skill's rules
   can raise questions, and its S rows belong in the contract.
2. Call the Skill tool twice, for "grilling" and "domain-modeling". Follow
   both for the rest of this stage. What this page adds is only how the
   rounds meet the guard and what the last one holds.

## 1. The design tree, from what you already know

`reality.md` answers the facts. Build the design tree from the decisions
the ticket leaves open, plus every conflict GROUND-TRUTH found: a term the
glossary defines differently, an ADR the ask contradicts, a later comment
against the body, a criterion that is unclear. A DRIFTED ticket's first
round opens with what changed since it was written.

A fact you still need is never a question for the person: dispatch a
subagent to look it up, as `grilling` says.

## 2. Rounds through the gate

Each round is the whole frontier, numbered, each question with your
recommended answer and worded so "yes" accepts it, in `grilling`'s format.
Then:

```
sdlc gate <key> 1 "round <n>: <topics>"
```

and end your turn. The person's next message is the answer, recorded by
the hook. A plain yes accepts every recommendation in the round. Anything
else (a changed answer, a question, "Q2: no, use 50") settles what it
settles; recompute the frontier and ask the next round. While answering,
`domain-modeling` updates `GLOSSARY.md` inline and offers an ADR only when
all three of its conditions hold; those files are the only ones the guard
lets you change before Gate 1.

A CURRENT ticket whose criteria are already precise can have an empty
frontier from the start: then the first round is the last one.

## 3. The last round: seams, contract, slices

When the frontier is empty, the final round puts three things in front of
the person, in this order, and its questions are only about them:

1. **The seams.** The public boundaries the tests will go through, in
   `codebase-design`'s vocabulary (call the Skill tool with
   "codebase-design" when where a seam belongs is itself in question).
   Prefer existing seams, as high as possible, as few as possible (one is
   ideal). One line each: what it catches, what it misses. `tdd` writes no
   test at a seam that was not agreed here.
2. **The contract** ([contract.md](contract.md)), in the glossary's words.
3. **The slices** ([slices.md](slices.md)), as `to-tickets` would quiz them:
   title, blocked by, what it delivers. Ask: is the granularity right, are
   the edges right, should any merge or split?

Before you ask it, run `sdlc red <key>`. The guard runs every criterion and
every must-not-change row at BASE in a clean room. Put its table in the
round: the person sees each criterion red today. If it refuses (a criterion
already passes, a must-not-change row fails, a bug's repro is not red), fix
the contract first: that is exactly the mistake it exists to catch before
any code.

Add, after the slices: "Not used: <n> of your skills had nothing for this
change. Skipped: <names> (they run their own process)." and any conflict
between a skill and the repository's own rules, as one question each.

The person's yes to this round passes Gate 1.

## 4. After the yes

`sdlc advance <key> BUILD`. It refuses unless the contract, the seams, the
slices, the skills and the red run all check out and the answer was a clear
yes. Then commit any glossary and ADR changes on the issue branch as the
first commit.

The contract is frozen from here: the guard remembers what was approved
and refuses to verify a different one. If BUILD or VERIFY shows a row is
wrong or impossible, stop, show the row, what you found and the
replacement, and go back to GRILL for one more round.
