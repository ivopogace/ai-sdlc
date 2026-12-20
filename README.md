# ai-sdlc

[![CI](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml/badge.svg)](https://github.com/ivopogace/ai-sdlc/actions/workflows/ci.yml)

**From "huh, that's broken" on your phone to a merged, proven fix, and back
to your phone to watch it work.** The whole delivery cycle, for any coding
agent.

```
     preview the app  ──►  findings as issues  ──►  a delivery loop  ──►  merge-ready PR
        ▲                                                                     │
        └─────────────────────────  preview it again  ◄───────────────────────┘
```

- **Preview** (`/ai-sdlc-preview`): your localhost on your phone in one
  command. Use it like a stranger would and say what bugs you. The agent
  reproduces every complaint, finds the line, calls it bug or design
  critique, and hands you issues ready for a loop. Then the link dies.
- **Delivery loops** (`/ai-sdlc-superpowers`, `/ai-sdlc-pocock`): take one
  issue to a merge-ready pull request. The ticket is a claim to check, red
  is proven before green, gates wait for your yes, and a guard, not the
  model, decides when a stage is done.

Everything is agent-agnostic: the same skills and scripts run in OpenCode,
Claude Code, or any host that can run a shell command (and, for the
delivery loops' guards, call three hooks).

| Folder | What it does | Built on | Start it with |
|---|---|---|---|
| [preview](preview/README.md) | your localhost on your phone in one command; every complaint comes back as a ready issue | nothing; [OpenTunnel](https://github.com/anomalyco/opentunnel) is fetched on first use | `/ai-sdlc-preview` |
| [superpowers](superpowers/README.md) | delivery loop: issue to merge-ready PR | [Superpowers](https://github.com/obra/superpowers) 7.1+ | `/ai-sdlc-superpowers <issue>` |
| [pocock](pocock/README.md) | delivery loop whose guard runs every check itself | [Matt Pocock's skills](https://github.com/mattpocock/skills) 1.3+ | `/ai-sdlc-pocock <issue>` |

## Install

Each delivery loop needs the skill set it is built on, installed on the
same host first; it never installs that for you, and stops with a clear
message when it is missing. The preview needs nothing.

OpenCode V2, in the `plugins` list of `~/.config/opencode/opencode.json`:

```json
"ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
```

That loads all three; to load only some, use
`{ "package": "ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git", "options": { "loops": ["preview", "pocock"] } }`.

Claude Code: `/plugin install <name> --marketplace ivopogace/ai-sdlc`, with
`ai-sdlc-preview`, `ai-sdlc-superpowers` or `ai-sdlc-pocock`. Details in
each folder's README.

Each one names its skill, command and state `ai-sdlc-<name>`, so they
install side by side without one triggering for another.

## Contributing

Questions go to [Discussions](https://github.com/ivopogace/ai-sdlc/discussions),
bugs and feature requests to [issues](https://github.com/ivopogace/ai-sdlc/issues/new/choose).
Pull requests are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
