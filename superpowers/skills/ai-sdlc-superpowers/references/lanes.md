# Lanes: ceremony sized to the work

Part of ai-sdlc-superpowers. Superpowers' full path (design doc, plan, a fresh
implementer per task, a reviewer per task, a whole-branch review) is worth
its cost on a change that is large or risky. On a small one it is not:
independent measurements put the full ceremony at several times the tokens
and wall-clock time of a direct attempt on trivial fixes, with no better
result. The lane decides how much of it this issue pays for. What every lane
keeps, because it is cheap and catches the most: GROUND-TRUTH, the contract,
the clean-room verifier with the bite check, and the review brief.

| Lane | When | SHAPE | PLAN | BUILD | VERIFY extras |
|---|---|---|---|---|---|
| **EXPRESS** | R0 or R1, verdict CURRENT, and the whole change fits in one message (roughly: one or two files, under ~60 changed lines, no new module) | brainstorming's one-message path: show the change and the contract | none | `test-driven-development`, inline | none |
| **STANDARD** | R1, a plan of one to three tasks | brainstorming, short design doc | `writing-plans` | `executing-plans` (inline, one final review) | none |
| **FULL** | R2, or a plan of four or more tasks, or tasks that need different expertise | brainstorming, full design doc | `writing-plans` | `subagent-driven-development` (fresh implementer and reviewer per task) | security reviewer |

Rules:

- Choose at the end of GROUND-TRUTH from what you know then; record
  `Lane: <lane> — <reason>`.
- Re-check after PLAN from the task count, and after BUILD if the diff came
  out much larger than the lane assumed. A lane only moves up. Moving up
  after Gate 1 needs no new gate unless the tier rose to R2.
- A DRIFTED or PARTLY DONE ticket is never EXPRESS: the conversation it
  needs is the point.
- Your human partner can name a lane (`/ai-sdlc-superpowers 42 full`); theirs wins, except
  that R2 is always FULL.

## Why not always the fullest

Speed with agents comes from three places, and ceremony only helps the
third: fewer human waits (two gates, everything else decided and recorded),
more work in flight at once (several issues in parallel, see `fleet.md`),
and less rework (a contract checked independently before a human looks).
Per-task subagent reviews on a three-line fix buy nothing on the third and
cost on the first two. The ledger's time report (`sdlc report`) shows
what each lane actually cost on this repository; if STANDARD issues keep
coming back from review, move the line, and if FULL ones never find
anything at task review, move it the other way.
