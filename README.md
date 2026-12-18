# ai-sdlc

[![CI](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml/badge.svg)](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml)

AI software-delivery loops: each takes issues to merge-ready pull requests
on top of one skill set, and each lives in its own folder. They are agent-agnostic: the same skill and guard run in OpenCode,
Claude Code, or any host that can call three hooks.

| Loop | Built on | Start it with |
|---|---|---|
| [superpowers](superpowers/README.md) | [Superpowers](https://github.com/obra/superpowers) 7.1+ | `/ai-sdlc-superpowers <issue>` |

Each loop needs the skill set it is built on, installed on the same host
first; a loop never installs it, and stops with a clear message when it is
missing. Then install the loop as a plugin. OpenCode V2, in the `plugins`
list of `~/.config/opencode/opencode.json`:

```json
"ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
```

Claude Code: `/plugin install ai-sdlc-superpowers --marketplace ivopogace/ai-sdlc`.
Details in each loop's README.

Each loop names its skill, command and state `ai-sdlc-<loop>`, so several
can be installed side by side without one triggering for another.
