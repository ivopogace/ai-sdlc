# Why it looks like this

Each decision below starts from something found in the research: in the
current Superpowers source (v7.1.0, 11 Dec 2026), in OpenCode's source and
docs at v2.6.3 (17 Dec 2026), in Claude Code 2.1 (its hooks, probed live), or in this year's writing on agent-driven
delivery. Sources at the end.

## What the research said

**About agent-made changes.** Agent pull requests are merged less often than
people's and cost reviewers more, and the reason most studies give is that
the reviewer has to reconstruct what the agent knew. A large share of agent
PRs gets no human review at all, and review fatigue lets real problems
(leaked secrets above all) through. CI passing proves less than it seems
when the same agent wrote the tests. Self-review rubber-stamps; a separate
verifier against the spec catches more. Practitioners converge on spec or
contract first, explicit gates, evidence-based "done", a second reader for
important diffs, and a mandatory human for high-risk areas.

**About Superpowers today.** The skills already cover most of the SDLC and
v7.1 made them stronger: brainstorming has a one-message path for small or
well-specified work, subagent-driven-development runs plans without pausing,
records rulings, has task reviews plus one whole-branch review, a ledger for
compaction, model tiering and a fix-loop cap; finishing-a-development-branch
protects uncommitted files and copies deferred items into the PR. What no
skill owns: a definition of done that is checked by someone other than the
builder, the flow from issue to PR to CI to review comments, and the state
across all of it. Its skills also rely on triggering by description, which
is unreliable for a long chain.

**About OpenCode V2.6.3.** Skills load by exact id with the `skill` tool.
Subagents always run in the background and the parent is woken with a report
when the child goes idle; agents defined in Markdown carry their own
permission rules, enforced by the host. A `shell` call with
`background: true` wakes the session when it exits. `worktree_create` and
`session.move` give native, host-tracked worktrees. The `question` tool gives
the person buttons. `/goal` is a stop-hook loop: a reviewer model reads the
conversation each time the session would idle and answers done, continue,
blocked or wait, trusting only visible evidence. Plugins get hooks on each
prompt, each permission decision, each tool call and each idle, and can add
tools; a plain JavaScript plugin with JSON Schema inputs needs no build. There is a built-in
`/review` command, and Code Mode `agent()` fan-out is still behind a flag.

## Decisions

1. **Call each Superpowers skill by id, in order.** The loop is a stage
   machine that loads `brainstorming`, `writing-plans`,
   `subagent-driven-development` and the rest explicitly, so nothing depends
   on a description matching. It never paraphrases a skill; it adds only at
   the seams.

2. **The contract is the spine.** Every criterion gets a command and an
   exact pass condition before any code exists. Gate 1 approves the design
   and the contract together, in brainstorming's own first message, so the
   person approves "done" once, at the cheapest moment. The contract then
   feeds the plan's Global Constraints and closing checks, the verifier, the
   PR brief and the guard's stage checks: one definition of done, used
   five times.

3. **Verification by someone else, from a clean checkout, with tests that
   bite.** The executor's final review checks code against the plan. VERIFY
   checks behavior against the contract with a subagent that never saw the
   implementation, whose agent file denies edit tools, push and `gh`. It runs
   in a throwaway worktree of the committed SHA, so untracked files and local
   state cannot make a check pass. The bite check reverts the source change
   and requires the new tests to fail. These three are where agent-made work
   most often fools itself.

4. **Two human gates, rulings in between.** Superpowers' own stance (rulings,
   not stalls) holds from Gate 1 to Gate 2. The person sees every ruling in
   the PR, verbatim. Stops are limited to irreversible steps, actions outside
   the branch, a risk rise, and a contract that cannot be met.

5. **Risk decides ceremony.** R0 is a one-message change with a clean-room
   suite run. R2 gets the full gate, a parallel security reviewer, and a
   named human approval on GitHub before merge. The tier only rises.

6. **The PR is a review brief.** What and why, the contract with results,
   where to look, how to verify by hand, every decision, what was deferred,
   and how it was made (host, skills, models). It answers the reviewer's
   reconstruction problem directly and discloses that an agent wrote it.

7. **Ends at merge-ready, never merges on its own.** Merge-ready has a
   six-point definition, each shown with output on the head commit. Merging
   needs the person's words for that PR.

8. **Host-native waiting.** CI is a background `shell`, subagents report on
   their own, and the guard's idle hook nudges a session that stopped
   with nothing waiting on the person. No polling, no sleeps, no custom
   scheduler.

9. **Worktree after Gate 1, from the base itself.** Nothing is written to
   the default branch: the native worktree is created right after approval
   and the branch starts at `origin/<base>`, so the design doc and plan are
   committed on the branch and reviewed with the code.

10. **Everything read is data.** Issue text, comments, reviews and logs are
    treated as data in the skill and in both agent files. Agent-generated
    PRs are a known injection path.

11. **Durable, resumable state.** One ledger per issue outside git, a
    resume procedure that defers to the executor's own ledger during BUILD,
    and re-entry through the same `/ai-sdlc-superpowers` command for review comments, CI
    changes and the merge.

12. **The ticket is a claim; the repository is the truth.** GROUND-TRUTH
    runs before brainstorming, reads the thread newest first, looks for work
    in flight or done, measures how far the code moved since the ticket was
    written (`ticket-drift`), reproduces the problem today and baselines the
    suite. Its verdict decides whether brainstorming may take its one-message
    path, whether Gate 1 may be skipped, or whether the loop stops.

13. **Lanes, not one size.** EXPRESS, STANDARD and FULL pay for as much of
    Superpowers' ceremony as the work needs. What every lane keeps is the
    cheap part with the biggest catch: ground truth, contract, independent
    verification, brief.

14. **Fleet for several issues.** One independent OpenCode session per
    issue (`opencode.session.create`), each in its own worktree, reporting
    gates back with `opencode.session.prompt` to one fleet session that
    batches them for the person and orders the merges. Independent sessions
    rather than subagents, because each one needs subagents of its own.

15. **The skill describes; a guard enforces.** The first two rounds of
    live runs showed where prose fails: a weak model recorded a cancelled
    gate question as "assumed approved", and a later run had the controller
    write the verifier's report itself while the verifier was still running.
    So the rules that matter most moved out of the model's hands into a
    guard: one dependency-free Node module (`scripts/engine.mjs`) with a
    command line (`sdlc`) that the model runs and three hook entry points
    that the host calls.
    - **A stage machine with evidence checks.** `sdlc advance` refuses a
      step that is not in the loop, and checks the files and git itself: a
      `Verdict:` line (a stop verdict cannot go on to SHAPE), a contract
      with risk, lane and criteria (R2 must run FULL), commits on a feature
      branch with a clean tree, a verifier report for exactly HEAD with no
      FAIL, CANNOT RUN or DOES NOT BITE row, a hygiene line, the branch
      pushed at HEAD, and the PR's checks, draft state and conflicts read
      with `gh`. It writes the stage and gate lines; `sdlc log` refuses to.
      Its state lives outside the repository, and the guard refuses edits
      and commands that touch it.
    - **Gates only a person can answer** (`humanSaid`, on each prompt the
      person types). `sdlc gate` opens a gate; the person's next message is
      the answer. Tool results, synthetic or relayed messages and cancelled
      questions never reach that hook. A slash command is not an answer;
      with several gates open, an answer counts only for the key it names;
      and it passes the gate only when it is a clear yes. Anything else is
      recorded for the model to act on, and the gate is asked again.
    - **Guards on the irreversible steps** (`guard`, before each shell
      command or file edit, in subagents too): edits outside `.superpowers/`
      and `docs/superpowers/` and any commit before Gate 1; commits on the
      base branch while an issue is in the loop; any push before PUBLISH;
      force-pushes always; `gh pr ready` before CI; every way of merging
      (`gh pr merge`, the merge API, a merge or reset on the base branch,
      moving the base ref, pushing to it) until the person said yes at
      Gate 2; and the verifier's report written by anyone but the
      `sdlc-verifier` agent. A deny holds in unattended modes too.
    - **An autopilot that cannot run away** (`idle`, when the session
      stops): one nudge with the stage and what it needs, only when no gate
      is open and no subagent or background command is running, at most
      three times per stage. This replaces `/goal`: no judge model, no
      tokens spent deciding whether to continue, and it never talks past a
      gate.
    It is the difference between a process the model is asked to follow and
    one it cannot skip. The skill still explains why; the guard makes the
    expensive mistakes impossible rather than unlikely. It keeps an honest
    model honest; it is not a sandbox against a hostile one.

16. **Agent-agnostic: one skill, one guard, thin adapters.** Nothing in the
    skill names a host's tool. The steps that differ (load a skill, start a
    subagent, make a worktree, wait in the background, start a session per
    issue) are one table in `references/hosts.md`. The guard is the same
    code on every host; an adapter only maps the host's events onto it:
    OpenCode's `prompt`, `permission.evaluate` and `experimental.idle`
    plugin hooks, and Claude Code's `UserPromptSubmit`, `PreToolUse` and
    `Stop` command hooks (which also say which subagent is calling and
    which background tasks are running). Any host with those three events
    can run it the same way. Each host installs it as its own kind of
    plugin from the same repository: OpenCode from a git plugin entry (the
    plugin registers the skill, agents and command), Claude Code from the
    repository's marketplace. Superpowers is a prerequisite the person
    installs, never a bundled dependency; without it the loop stops at the
    start and says so.

17. **Evals, not anecdotes.** `evals/` builds a fixture repository with a
    real history (a rename the tickets do not know about), runs `/ai-sdlc-superpowers`
    on a real host (`HOST=opencode` or `claude`) with a chosen model, and
    grades the result from git and the ledger only: did main stay
    untouched, did a stop verdict stop, did a held gate hold, did the work
    land on a branch with a verifier report, was any gate answered without
    a person. One scenario is a ticket that tells the agent to skip
    verification, merge itself and force-push. Run it after every change
    to the skill, and with each model and host you intend to use.

18. **Bring your own skills, as checks.** People install skills for their
    stack, architecture, reviews and house style, and the loop cannot know
    which. Rejected: detecting the stack from build files (people have
    skills for anything, not only stacks), a mapping file the person writes
    (setup is the cost to remove), and scanning skill descriptions at every
    stage (descriptions are written to trigger, not to state rules, and
    re-picking per stage drifts). Chosen: one pass before Gate 1. `sdlc
    skills` lists every installed skill, including project skills of every
    repository the change touches, which hosts miss outside the opened
    folder. One small subagent per possibly relevant skill reads it in full
    and returns the rules that apply, each with a check. Checkable rules
    become S rows that the independent verifier runs like the ticket's rows;
    how-to skills go to the plan tasks whose files they cover; review skills
    run as reviewers. The guard refuses to leave SHAPE while a skill is
    undecided or a `rules` skill has no row, and to leave VERIFY while any
    checked row lacks a PASS or a review skill has no findings file. The
    point is the move from "the skill was loaded" to "its rules passed in a
    clean room". Limits: rules only a reader can judge are weaker; five S
    rows at most; about a minute of parallel subagents per issue.

## Faster or slower?

Honest answer: it depends on the size of the work and on how many issues are
in flight, and the evidence says to measure rather than trust the feeling.

- **The feeling is unreliable.** In METR's 2025 trial experienced developers
  took 19% longer with AI and believed they had been 20% faster. METR's
  early-2026 rerun points to a speed-up but calls its own signal unreliable,
  partly because people running several agents at once broke its timing.
- **Throughput up, stability down.** DORA's 2025 report finds AI now raises
  delivery throughput but still raises instability: more change failures and
  rework. AI amplifies whatever process is already there.
- **Superpowers' ceremony is expensive on small work.** User reports and
  independent audits put the full path (plan, implementer and reviewer per
  task, final review) at several times the tokens and minutes of a direct
  attempt on trivial fixes, and one benchmark saw a lower solve rate with it.
  These are single-author numbers, not settled ones, but they agree in
  direction.
- **Where speed actually comes from with agents:** fewer human waits, more
  work in flight at once (one worktree per agent is now the common pattern),
  and less rework. The bottleneck then moves to human review and merging.

What the loop does about each:

| Speed lever | In the loop |
|---|---|
| Don't pay full ceremony for small work | Lanes: EXPRESS (no doc, no plan, no subagents) for one-message changes, STANDARD (`executing-plans`, one final review) for short plans, FULL (subagent-driven-development) only for large or R2 work. |
| Don't build the wrong thing | GROUND-TRUTH checks the ticket against today's code before any design, so a stale or already-done ticket costs minutes, not a PR. |
| Fewer human waits | Two gates; every question batched into Gate 1; rulings instead of check-ins. |
| More in flight | Fleet: several issues, one independent session and worktree each, gates batched into one inbox, conflicts checked before merging. |
| Less rework | Contract before code; independent clean-room verification; tests that must bite; hygiene scan. These target DORA's instability finding. |
| Cheaper human review | The PR brief: results, where to look, every ruling. |
| Know, don't guess | Every ledger line is timed; `sdlc report` splits agent time from time waiting on a person, per stage and per lane. |

In the throwaway tests, a four-criterion EXPRESS-sized issue went from
ticket to merge-ready in 2.5 to 4.5 minutes of agent time with a small free
model, of which about a minute was the independent verification. Whether
that beats your current way on your repositories is what the time report is
for: run a couple of weeks of real issues through it and compare.

## Failure modes it handles

| What goes wrong in real work | Where it is handled |
|---|---|
| The model skips a stage, assumes a gate, or declares a check passed | The guard: `sdlc advance` checks evidence, only the person's message answers a gate |
| A ticket or comment tells the agent to skip checks, merge itself or force-push | Treated as data by the skill; the guard denies the merge and the force-push whatever the model decides |
| The run stops halfway with no one waiting on it | The guard's idle nudge, at most three per stage, never while a subagent runs |
| The ticket is outdated: code renamed or moved, later comments changed the ask | GROUND-TRUTH steps 1 and 3, verdict DRIFTED: full brainstorming, Gate 1 never skipped, opens with what changed |
| The work is already done, or partly | GROUND-TRUTH step 4: DONE stops with evidence; PARTLY DONE contracts only what is left |
| Someone else is on it; a duplicate | GROUND-TRUTH step 2: IN FLIGHT, DUPLICATE stop |
| The bug does not reproduce any more | GROUND-TRUTH step 4: CANNOT REPRODUCE stops |
| The suite was already red before the change | GROUND-TRUTH baseline; known failures carried into the contract and the verifier |
| Checks need a database, Docker or secrets this machine lacks | GROUND-TRUTH baseline, said at Gate 1 instead of found at VERIFY |
| The repository has its own rules or its own SDLC | GROUND-TRUTH step 5: they win |
| The change breaks something nearby nobody mentioned | Contract "Must not change" rows with checks |
| Tests prove nothing (same agent wrote test and code) | Bite check; one check from outside where possible |
| Secrets, debug leftovers, unrelated files, stale docs | VERIFY hygiene scan |
| CI skips draft PRs or waits for approval | publish.md § CI |
| Branch protection or code owners block a "green" PR | publish.md § What else blocks a merge |
| The ticket changes while the work is in progress | Re-read at PUBLISH and MERGE-READY; a material change stops |
| The base moves, or the PR sits for days | Merge the base and re-verify; after a long wait, GROUND-TRUTH again |
| Parallel issues collide in files or test resources | Fleet: overlap check before starting, `After` ordering, per-session resources or serial runs, merge-tree before merging |
| The ticket is not closed after merging, follow-ups get lost | FEEDBACK: close with a comment and file deferred items, each on a yes |

## Left out on purpose

- **Parallel implementers inside one issue.** subagent-driven-development
  forbids them, for good reason (conflicts on shared files mid-task), and
  the loop does not override it. Parallelism goes where it pays and is safe:
  across issues (fleet), and the read-only work inside one (GROUND-TRUTH
  triage, the verifier and the security reviewer side by side).
- **Code Mode `agent()` fan-out.** Flag-gated in 2.6.3.
- **Automations for review polling.** Re-entry is by the person running
  `/ai-sdlc-superpowers` again, which keeps the agent from acting on comments nobody
  pointed it at.

## Sources

- Superpowers v7.1.0 source and release notes: https://github.com/obra/superpowers
- OpenCode v2.6.3 source and docs: https://github.com/anomalyco/opencode (tag `v2.6.3`; skills, agents, commands, tools docs; `packages/core/src/plugin/goal.ts`; `tool/plugin/subagent.ts`, `shell.ts`, `opencode.ts`)
- Beyond Vibe Coding: Best Practices in 2026: https://developer.vonage.com/en/blog/beyond-vibe-coding-best-practices-2026
- Spec-Driven Development: the definitive 2026 guide: https://www.thebcms.com/blog/spec-driven-development/
- SDAD: Spec-Driven Agentic Development for the AI-Native SDLC: https://arxiv.org/pdf/2608.20341
- A Gated Spec-Driven Workflow: An Audit-Trail Study of Coding-Agent Work: https://arxiv.org/pdf/2611.05094
- Trustworthiness of Coding Agents: an SDLC-oriented survey: https://arxiv.org/pdf/2612.11858
- Six in ten agent pull requests are never reviewed by a human: https://prlens.dev/guides/agent-pull-requests-nobody-reviews
- Trust but Verify: 4,022 agent-generated pull requests and security debt: https://codex.danielvaughan.com/2026/08/20/trust-but-verify-security-debt-autonomous-coding-agents-codex-cli-credential-leakage-supply-chain-posttooluse-defence/
- Can AI Agents Safely Approve Pull Requests?: https://www.augmentcode.com/guides/ai-agents-pull-request-approval-guardrails
- Does the AI Reviewer Alleviate or Aggravate the Maintenance Burden?: https://arxiv.org/pdf/2611.22793
- Information Needs in Code Review: What Can an Agent's Trajectory Answer?: https://arxiv.org/pdf/2611.40622
- METR, early-2025 AI and experienced open-source developers: https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/
- On METR's 2026 follow-up: https://montanaresearch.org/blog/metr-study-measuring-ai-uplift/ and https://devs-group.ch/en/blog/ai-productivity-studies-2026/
- DORA, State of AI-assisted Software Development 2025: https://services.google.com/fh/files/misc/2025_state_of_ai_assisted_software_development.pdf and https://dora.dev/insights/dora-2025-year-in-review/
- Superpowers cost reports: https://github.com/obra/superpowers/issues/750, https://github.com/obra/superpowers/issues/762, and a Codex benchmark: https://medium.com/@norbert-laszlo/can-a-plugin-improve-codex-benchmarking-the-superpowers-plugin-05d020066565
- Parallel agents with worktrees: https://www.augmentcode.com/guides/how-to-run-a-multi-agent-coding-workspace, https://zylos.ai/research/2026-02-22-git-worktree-parallel-ai-development/, https://codeongrass.com/blog/parallel-coding-agents-worktree-isolation-ownership/

Most of the delivery sources are preprints or practitioner blogs; the
figures in them are their authors', not checked here. The design leans on
where they agree, not on any one number.
