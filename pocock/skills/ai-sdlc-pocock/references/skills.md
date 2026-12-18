# Your human partner's own skills

Part of ai-sdlc-pocock. People install skills for their stack, their
architecture, their reviews, their house style. The loop does not know
which ones they have, and they should not have to tell it. This page turns
whatever is installed into what the loop already trusts:

- **Rules:** contract rows (`S1`, `S2`, …) that the guard itself runs in the
  clean room. A convention is met when its row passes, not when a skill was
  loaded.
- **Guidance:** the skills a slice's implementer loads before writing code
  in the files it covers.
- **Review:** extra standards sources for `code-review`'s Standards axis,
  so their judgment rules are applied by the same independent reviewer
  that applies the repository's own standards.

Nothing here needs setup from your human partner.

## 1. Gather (GRILL, before the first round)

`sdlc skills <key> [path …]`, naming every other repository the change
touches (a backend and its frontend, a shared library). Hosts only find
project skills from the opened folder up, so a second repository's skills
are otherwise invisible. It lists into `skills.md` every `SKILL.md` in:

- each repository's `.claude/skills/`, `.opencode/skills/`, `.agents/skills/`,
- `~/.claude/skills/`, `~/.config/opencode/skills/`, `~/.agents/skills/`,
- Claude Code plugins (`~/.claude/plugins/**/skills/`), one level of
  grouping folders included.

Compare with the skills your host lists to you and add a row for any it
lacks, with `host` as the source. Matt Pocock's skills and this one come
pre-marked `core`; other `ai-sdlc-*` loops `process`. Rerunning keeps what
you decided.

## 2. Read the skill, not its description

A description is written to trigger a skill, not to say what it demands.
For every row not plainly unrelated to this change, start one small
subagent (the host's general agent, all in one message, in parallel) with
the skill's `SKILL.md` path, `issue.md`, `reality.md` and the files in
play, and ask only:

> Which rules in this skill apply to this change? For each: the rule in one
> line, and a shell command that checks it from the root of a clean
> checkout with a pass condition of the form `exit 0`, `output contains
> "…"`, `output lacks "…"` or `output matches /…/`, or "review" if only a
> reader can judge it. Say whether the skill also explains how to write the
> code (guidance) or is a review procedure. If nothing applies, answer
> "none". Quote the skill; invent nothing.

A row plainly unrelated by its description (another language, a writing
skill on a code change) is `none` without a subagent. A `(manual only)`
skill cannot be loaded, but its file can be read for rules.

## 3. Decide each row

One or more of these in the Decision column, comma-separated, and a short
reason in Why:

| Decision | When | What happens |
|---|---|---|
| `rules` | it has a rule for this change a command can check | one or more S rows name it |
| `guidance` | it says how to write code in files this change touches | slices on those files list it under `Skills:` |
| `review` | it is a review procedure, or its rules need a reader | it is a standards source for `code-review` |
| `none` | nothing in it applies | not loaded |
| `process` | it runs its own workflow (planning, PRs, releases) | never run inside the loop; its checkable rules can still be `rules` |

`sdlc advance` out of GRILL refuses while a row is undecided, a `rules`
skill has no S row, or an S row names a skill not marked `rules`.

## 4. S rows

Under the contract's "From your skills": at most five, the rules most
likely to catch something in the files this change touches. Rules past
five and every rule only a reader can judge go to that skill's review, so
mark it `review` as well. When a skill disagrees with the repository's own
rules (`AGENTS.md`, `CLAUDE.md`, `CODING_STANDARDS.md`, its linters), the
repository wins by default; put the conflict in the last round as a
question.

## 5. Guidance in BUILD

Each slice's `Skills:` line names the `guidance` skills whose subject is in
its files, at most three. Its implementer loads exactly those first. A
worker never loads a `process` skill.

## 6. Review in VERIFY

`code-review` searches the repository for its standards sources. Add every
`review` skill's `SKILL.md` to that list, so its Standards sub-agent reads
them with the rest and cites them per finding. The guard refuses to leave
VERIFY while a `review` skill's name is missing from `review.md`: the
Standards section names each one with its findings, or "nothing found".

## 7. The PR and the report

The brief lists the S rows with the guard's results and names the review
skills. `sdlc report` says which S rows failed in an earlier round and were
fixed: the skills that earned their place on this repository. One that
never catches anything across issues is a candidate for `none`.

## Red flags

| Thought | Reality |
|---|---|
| "The description doesn't sound relevant" | Only when plainly another subject. Otherwise a subagent reads it. |
| "I loaded the skill, so its conventions are met" | Loading is not meeting. Its S rows pass in the clean room, or they don't. |
| "Twelve good rules, put them all in" | Five rows at most; the rest go to review. |
| "This skill wants its own planning and PR flow" | `process`. The loop owns the workflow. |
