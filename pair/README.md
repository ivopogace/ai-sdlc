# ai-sdlc-pair

Pair testing on a public link. Your agent starts your app, however it
starts and on whatever port, puts it behind a public https link with
[OpenTunnel](https://github.com/anomalyco/opentunnel), checks the link from
outside, and hands it to you. You open it on your phone or laptop and
report what you find; for each finding the agent reproduces it on the same
link, finds the cause in the code, says whether it is a **bug**, a **design
critique** or **not reproduced**, and gives one recommendation. At the end
it stops the app and deletes the tunnel, and offers your findings as
issues, each ready for `/ai-sdlc-pocock` or `/ai-sdlc-superpowers`.

```
/ai-sdlc-pair                 find how this repository starts
/ai-sdlc-pair frontend        start the app in that folder
/ai-sdlc-pair 3000            it is already running on 3000
```

Built on nothing else: the OpenTunnel CLI is installed on first use, into
`~/.ai-sdlc-pair/cli`, never into your project.

## How it finds your app

The project's own instructions first (README, CONTRIBUTING, CLAUDE.md or
AGENTS.md, a run or demo script). Then `pair.mjs detect`, which reads
package.json scripts and frameworks (Next.js, Vite, Angular, SvelteKit,
Nuxt, Astro, Remix, CRA, Vue CLI, Express, NestJS and more), Docker Compose
published ports, a Procfile, Gradle and Maven (Spring Boot with its
`server.port`, Quarkus, Micronaut), Django, FastAPI, Flask, Rails, Laravel,
Go, Rust, .NET launch settings, a Makefile or justfile target and a static
site, in monorepo folders too. When it is not sure, the agent asks you once
with the options. After the start, `pair.mjs wait` finds the port that
really answers: the expected one, one the server's log prints, or any port
that began listening since.

It also handles what breaks behind a tunnel: dev servers' host checks
(allowing `.opentunnel.xyz` only), apps that need their public URL, and a
frontend and an API on two ports.

## Safety

The link is public to anyone who has it, behind a random, unguessable
route name. The agent uses test data and throwaway passwords only, refuses
to start against anything that is not local without asking you, and
removes the route, the service and the tunnel at the end.

## Network

In a sandbox with an outbound allowlist, allow `opentunnel.xyz`,
`api.opentunnel.xyz` and `*.opentunnel.xyz`. Behind a TLS-inspecting proxy
the agent passes the proxy's CA to the CLI (`--ca-cert`); it never turns
verification off.

## Install

OpenCode V2: the repository entry loads it with the other loops (or alone:
`"options": { "loops": ["pair"] }`). Claude Code:
`/plugin install ai-sdlc-pair --marketplace ivopogace/ai-sdlc`.

## Test

`node --test pair/test/*.test.mjs`
