# ai-sdlc

AI software-delivery loops: each takes issues to merge-ready pull requests
on top of one skill set, and each lives in its own folder with its own
install. They are agent-agnostic: the same skill and guard run in OpenCode,
Claude Code, or any host that can call three hooks.

| Loop | Built on | Start it with |
|---|---|---|
| [superpowers](superpowers/README.md) | [Superpowers](https://github.com/obra/superpowers) 7.1+ | `/ai-sdlc-superpowers <issue>` |

Each loop names its skill, command and state `ai-sdlc-<loop>`, so several
can be installed side by side without one triggering for another.
