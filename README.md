# ai-sdlc

AI software-delivery loops: each takes issues to merge-ready pull requests
on top of one skill set, and each lives in its own folder. They are agent-agnostic: the same skill and guard run in OpenCode,
Claude Code, or any host that can call three hooks.

| Loop | Built on | Start it with |
|---|---|---|
| [superpowers](superpowers/README.md) | [Superpowers](https://github.com/obra/superpowers) 7.1+ | `/ai-sdlc-superpowers <issue>` |

Install a loop as a plugin, next to the skill set it runs on, which you
install yourself (a loop stops and says so when it is missing). OpenCode V2, in `~/.config/opencode/opencode.json`:

```json
{ "plugins": [
  "superpowers@git+https://github.com/obra/superpowers.git",
  "ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
] }
```

Claude Code, with Superpowers installed:
`/plugin install ai-sdlc-superpowers --marketplace ivopogace/ai-sdlc`. Details in each loop's README.

Each loop names its skill, command and state `ai-sdlc-<loop>`, so several
can be installed side by side without one triggering for another.
