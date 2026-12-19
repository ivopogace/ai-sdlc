# ai-sdlc

[![CI](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml/badge.svg)](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml)

AI software-delivery loops, each in its own folder and agent-agnostic: the
same skill and guard run in OpenCode, Claude Code, or any host that can
call three hooks.

- **Delivery loops** take an issue to a merge-ready pull request on top of
  one skill set: superpowers and pocock.
- **pair** comes before them: you test the running app on a public link,
  the agent judges each finding (bug, design critique, not reproduced),
  and each finding becomes an issue with a failing check, ready for a
  delivery loop. After the merge, run it again to see the fix on a phone.

| Loop | Built on | Start it with |
|---|---|---|
| [superpowers](superpowers/README.md) | [Superpowers](https://github.com/obra/superpowers) 7.1+ | `/ai-sdlc-superpowers <issue>` |
| [pocock](pocock/README.md) | [Matt Pocock's skills](https://github.com/mattpocock/skills) 1.3+ | `/ai-sdlc-pocock <issue>` |
| [pair](pair/README.md) | nothing; [OpenTunnel](https://github.com/anomalyco/opentunnel) is fetched on first use | `/ai-sdlc-pair` |

Each delivery loop needs the skill set it is built on, installed on the same host
first; a loop never installs it, and stops with a clear message when it is
missing. Then install the loop as a plugin. OpenCode V2, in the `plugins`
list of `~/.config/opencode/opencode.json`:

```json
"ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
```

That loads every loop; to load only some, use
`{ "package": "ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git", "options": { "loops": ["pocock"] } }`.

Claude Code: `/plugin install ai-sdlc-<loop> --marketplace ivopogace/ai-sdlc`,
for example `ai-sdlc-superpowers`, `ai-sdlc-pocock` or `ai-sdlc-pair`.
Details in each loop's README.

Each loop names its skill, command and state `ai-sdlc-<loop>`, so several
can be installed side by side without one triggering for another.
