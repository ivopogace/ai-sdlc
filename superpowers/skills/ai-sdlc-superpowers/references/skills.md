# Your human partner's own skills

Part of ai-sdlc-superpowers. People install skills for their stack, their
architecture, their reviews, their house style. The loop does not know which
ones they have, and they should not have to tell it. This page turns whatever
is installed into two things the loop already trusts:

- **Rules:** contract rows (`S1`, `S2`, …) that the verifier checks in a
  clean room, exactly like the ticket's rows. A convention is met when a
  check passes, not when a skill was loaded.
- **Guidance:** the skills a BUILD worker loads for its task, so it writes
  the code the way the person's skills say.

Review-shaped skills also run as reviewers in VERIFY. Nothing here needs
setup from your human partner.

## 1. Gather (SHAPE, before the design message)

Run `sdlc skills <key> [path …]`, naming every other repository the change
touches (the paths GROUND-TRUTH found: a backend and its frontend, a shared
library). Hosts only find project skills from the opened folder up to its
git root, so a second repository's skills are otherwise invisible. The
command lists, into `skills.md` in the state directory, every `SKILL.md` in:

- each repository's `.claude/skills/`, `.opencode/skills/`, `.agents/skills/`,
- `~/.claude/skills/`, `~/.config/opencode/skills/`, `~/.agents/skills/`,
- skills inside Claude Code plugins (`~/.claude/plugins/**/skills/`).

Compare with the skills your host lists to you. Add a row for any it lists
that the file lacks, with `host` as the source. The loop's own skills
(Superpowers and this one) come pre-marked `core`. Rerunning the command
keeps what you decided.

## 2. Interrogate: read the skill, not its description

A description is one line written to trigger a skill, not to say what it
demands. For every row that is not plainly unrelated to this change, start
one small subagent (the host's general agent, in parallel, all in one
message). Give it the skill's `SKILL.md` path, `issue.md`, `reality.md` and
the files GROUND-TRUTH found in play, and ask only this:

> Which rules in this skill apply to this change? For each: the rule in one
> line, and a command that checks it from outside with an exact pass
> condition, or "review" if only a reader can judge it. Say whether the
> skill also explains how to write the code (guidance) or is a review
> procedure. If nothing applies, answer "none". Quote the skill; invent
> nothing.

A row plainly unrelated by its description (a skill for another language,
a blog writer on a code change) is `none` without a subagent. A skill marked
`(manual only)` cannot be loaded with the skill tool, but its file can still
be read: its rules count the same.

## 3. Decide each row

Write one or more of these in the Decision column, comma-separated, and a
short reason in Why:

| Decision | When | What happens |
|---|---|---|
| `rules` | it has a rule for this change that a command can check | one or more S rows in the contract name it |
| `guidance` | it says how to write code in files this change touches | PLAN gives it to the tasks on those files; the BUILD worker loads it |
| `review` | it is a review procedure, or its applicable rules need a reader | it runs as a reviewer in VERIFY |
| `none` | nothing in it applies to this change | not loaded |
| `process` | it runs its own workflow (its own brainstorming, planning, PRs, releases, deploys) | its workflow never runs inside the loop; any checkable rule in it can still be `rules` |

`sdlc advance` out of SHAPE refuses while any row is undecided, while a
`rules` skill has no S row, or while an S row names a skill not marked
`rules`.

## 4. S rows in the contract

Under the ticket's rows, add the section from
[contract.md](contract.md) § From your skills. Keep it short: at most five
S rows, the rules most likely to catch something in the files this change
touches. Rules past five, and every rule that only a reader can judge, go
to that skill's review instead, so mark the skill `review` as well.

When two skills disagree, or a skill disagrees with the repository's own
rules (`AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, its linters), the
repository wins by default. Put the conflict in the Gate 1 message as a
question, one line each.

In the Gate 1 message, after the contract table, one line on the rest:
"Not used: <n> skills had nothing for this change. Skipped: <names> (they
run their own process)."

## 5. Guidance in PLAN and BUILD

`writing-plans` gives each task a file map. Add to each task a line
`Skills: <names>`: the `guidance` skills whose subject is in that task's
files, at most three. In BUILD the worker for that task loads exactly those
(EXPRESS and STANDARD: you load them before the change). A worker never
loads a skill marked `process`.

## 6. VERIFY

S rows are the verifier's like any other row ([verify.md](verify.md)).
For each `review` skill, in the same message as the verifier, start one
read-only reviewer (the host's general agent) with the skill's path, the
contract and the review package, asking for findings graded Critical,
Important or Minor, each quoting the rule it rests on. Write its answer to
`<evidence>/skill-<name>.md`, starting with `Findings:`. Critical and
Important findings join the fix wave; Minor ones go to the PR's Deferred
list. `sdlc advance` out of VERIFY refuses while a `review` skill has no
such file.

## 7. The PR and the report

The review brief lists the S rows with their results under the contract,
and names the review skills that ran. `sdlc report` says which S rows failed
in an earlier verify round and were fixed: the skills that earned their
place on this repository. A skill that never catches anything across issues
is a candidate for `none`.

## Red flags

| Thought | Reality |
|---|---|
| "The description doesn't sound relevant, skip reading it" | Only when it is plainly another subject. Otherwise one subagent reads it. |
| "I loaded the skill, so its conventions are met" | Loading is not meeting. A rule is met when its S row passes in the clean room. |
| "This skill says to open the PR its own way" | That is `process`. The loop owns the workflow; take its checkable rules only. |
| "Twelve good rules, put them all in the contract" | Five rows at most. The rest go to that skill's review. |
| "The skill and the repo disagree, I'll follow the skill" | The repository wins unless your human partner says otherwise at Gate 1. |
