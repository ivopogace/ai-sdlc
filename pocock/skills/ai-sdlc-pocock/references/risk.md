# Risk and the door

Part of ai-sdlc-pocock. Two numbers decide the ceremony: the risk tier
(how bad a quiet mistake is) and the door (whether the merge can be walked
back), the second from Matt Pocock's `pr` skill. Classify at INTAKE,
re-check after grilling and after BUILD. Both only rise.

| Tier | What it covers | In the loop |
|---|---|---|
| **R0** | No behaviour change: docs, comments, formatting, test-only, a config value with no runtime effect. `Type: docs` or `refactor`. | Usually one slice. The guard skips the bite and load-bearing checks for refactor and docs; every row must still pass, and must-not-change rows pin the behaviour. |
| **R1** | Ordinary behaviour change in the application's own code. | The default. |
| **R2** | A mistake is expensive or quiet (list below), or the door is one-way. | Gate 1 never skipped; the security reviewer runs in VERIFY; the brief names where a human must read; Gate 2 asks for a named human approval on GitHub before the merge, not only a yes in chat. |

**Door.** Two-way: cheap to roll back (a revert undoes it). One-way: a
migration that rewrites data, a deletion, a published API or wire format,
a message sent to users, a release. A one-way door is R2; the guard
refuses a contract or a brief that says one-way at a lower tier.

## R2 triggers

Authentication, sessions, authorization, ownership checks; money; secrets,
keys, crypto, signing; personal data; schema migrations and backfills;
public API or wire formats others depend on; deployment, infrastructure,
CI, release scripts, new dependencies or major upgrades; concurrency,
locking, retries, idempotency, caches that can serve the wrong user;
anything the repository's own instructions mark sensitive.

When unsure between two tiers, pick the higher one and say why in a line.
