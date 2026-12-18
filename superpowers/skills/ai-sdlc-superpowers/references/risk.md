# Risk tiers

Part of ai-sdlc-superpowers. The tier decides how much ceremony the issue gets.
Classify at INTAKE from the issue and the code it points at; re-classify at
PLAN from the plan's file map. A tier only rises. Record it in the ledger and
the contract with a one-line reason.

| Tier | What it covers | What changes in the loop |
|------|----------------|--------------------------|
| **R0** | No behavior change: docs, comments, typos, formatting, a test-only change, a config value with no runtime effect. | Usually the EXPRESS lane; contract may be a single row. Clean-room run of the full suite still required. |
| **R1** | Ordinary behavior change inside the application's own code. | EXPRESS or STANDARD by size, FULL for a plan of four or more tasks ([lanes.md](lanes.md)). |
| **R2** | Anything where a mistake is expensive or quiet (list below). | Always the FULL lane ([lanes.md](lanes.md)); Gate 1 is never skipped; the plan's file map is shown at Gate 1 when PLAN raises the tier; VERIFY adds the security reviewer; the PR brief names the exact places a human must read; Gate 2 asks for a named human reviewer's approval on GitHub before merge, not only a "yes" in chat. |

## R2 triggers

Any one makes the issue R2:

- Authentication, sessions, authorization, roles, ownership checks.
- Money: payments, refunds, prices, invoices, balances.
- Secrets, keys, tokens, cryptography, signing.
- Personal data: collecting, storing, exporting or deleting it.
- Schema migrations, data backfills, anything that deletes or rewrites
  stored data.
- Public API or wire format changes other people's code depends on.
- Deployment, infrastructure, CI configuration, release scripts, dependency
  additions or major upgrades.
- Concurrency, locking, retries, idempotency, caches that can serve stale
  data to the wrong user.
- The repository's own instructions (AGENTS.md, CONTRIBUTING.md, CODEOWNERS)
  marking the touched paths as sensitive.

When unsure between two tiers, pick the higher one and say why in a line.
