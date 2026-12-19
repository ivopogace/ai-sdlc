# ai-sdlc

[![CI](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml/badge.svg)](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml)

The software-delivery cycle for coding agents, from "this feels wrong on my
phone" to a merged, proven fix, and back to your phone to see it.

```
  test-drive the app  ──►  findings as issues  ──►  a delivery loop  ──►  merge-ready PR
        ▲                                                                     │
        └─────────────────────────  drive it again  ◄─────────────────────────┘
```

- **Test drive** (`/ai-sdlc-testdrive`): your agent puts the running app on
  an unguessable public link. You use it like a user would, on any
  device. Every finding comes back reproduced, traced to `file:line`, called
  a bug, a design critique or not reproduced, with one recommendation, and
  written as an issue with a check that fails today. Then the link is
  closed for good.
- **Delivery loops** (`/ai-sdlc-superpowers`, `/ai-sdlc-pocock`): take one
  issue to a merge-ready pull request. The ticket is a claim to check, red
  is proven before green, gates wait for your yes, and a guard, not the
  model, decides when a stage is done.

Everything is agent-agnostic: the same skills and scripts run in OpenCode,
Claude Code, or any host that can run a shell command (and, for the
delivery loops' guards, call three hooks).

| Folder | What it does | Built on | Start it with |
|---|---|---|---|
| [testdrive](testdrive/README.md) | you drive the running app, the agent judges every finding | nothing; [OpenTunnel](https://github.com/anomalyco/opentunnel) is fetched on first use | `/ai-sdlc-testdrive` |
| [superpowers](superpowers/README.md) | delivery loop: issue to merge-ready PR | [Superpowers](https://github.com/obra/superpowers) 7.1+ | `/ai-sdlc-superpowers <issue>` |
| [pocock](pocock/README.md) | delivery loop whose guard runs every check itself | [Matt Pocock's skills](https://github.com/mattpocock/skills) 1.3+ | `/ai-sdlc-pocock <issue>` |

## Install

Each delivery loop needs the skill set it is built on, installed on the
same host first; it never installs that for you, and stops with a clear
message when it is missing. The test drive needs nothing.

OpenCode V2, in the `plugins` list of `~/.config/opencode/opencode.json`:

```json
"ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
```

That loads all three; to load only some, use
`{ "package": "ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git", "options": { "loops": ["testdrive", "pocock"] } }`.

Claude Code: `/plugin install <name> --marketplace ivopogace/ai-sdlc`, with
`ai-sdlc-testdrive`, `ai-sdlc-superpowers` or `ai-sdlc-pocock`. Details in
each folder's README.

Each one names its skill, command and state `ai-sdlc-<name>`, so they
install side by side without one triggering for another.
