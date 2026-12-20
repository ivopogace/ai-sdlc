# Contributing

Thanks for helping with ai-sdlc. Questions and ideas go to
[Discussions](https://github.com/ivopogace/ai-sdlc/discussions), bugs and
feature requests to
[issues](https://github.com/ivopogace/ai-sdlc/issues/new/choose); pick the
template, and name the part (`ai-sdlc-preview`, `ai-sdlc-superpowers` or
`ai-sdlc-pocock`) and the host it ran on. For a larger change, open an issue
first so we can agree on the shape before you write it.

## A good issue

- One problem per issue, in your own words. A large, clearly AI-generated
  summary may get the issue closed.
- For a bug: the command you typed, what you answered at each gate, what
  the agent or the guard did, and what you expected. The host, its version,
  the ai-sdlc version and, for a delivery loop, the skill set it ran on.
- For a delivery loop, the relevant lines of its ledger say more than a
  description of them. Remove anything private (paths, repository names,
  tokens) before you paste.
- A finding from `/ai-sdlc-preview` already comes back written as an issue
  for your own app. Open one here only when the preview itself got
  something wrong.

## Before you start

- Each part's `README.md` says what it does, `DESIGN.md` why it looks like
  that, and `TESTING.md` what was tested and how to run it:
  [preview](preview/README.md), [superpowers](superpowers/README.md),
  [pocock](pocock/README.md).
- Every part stays agent-agnostic: the same skill and scripts on OpenCode,
  Claude Code and any host that can run a shell command. A delivery loop
  never installs the skill set it is built on.
- Each part names its skill, command and state `ai-sdlc-<name>`.

## A pull request

- Put `Closes #N` in the body.
- CI passes locally: `node .github/check-plugins.mjs` and
  `node --test superpowers/test/*.test.mjs pocock/test/*.test.mjs preview/test/*.test.mjs`.
- A change to a guard rule comes with a unit test, and the part's
  `test/mutate.py` still catches the rule when it is broken.
- A change to a skill or a model-facing string is run on a real host with
  the part's `evals/run.sh` (see its `TESTING.md`); a maintainer does that if
  you have no API key.
- Keep the change to what the issue needs, and update the part's README
  where its behaviour changes.
- Describe what was wrong, what you changed and why it works, in your own
  words.

A maintainer reviews and merges.

## License

By contributing you agree that your contribution is licensed under the
[MIT License](LICENSE).
