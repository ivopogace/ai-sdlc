# ai-sdlc-pair

Pair testing on a public link. Your agent starts your app, however it
starts and on whatever port, puts it behind a public https link with
[OpenTunnel](https://github.com/anomalyco/opentunnel), checks the link from
outside, and hands it to you. You open it on your phone or laptop and
report what you find; for each finding the agent reproduces it on the same
link, finds the cause in the code, says whether it is a **bug**, a **design
critique** or **not reproduced**, and gives one recommendation. At the end
it stops the app, closes the link for good, and offers your findings as
issues, each with a check that fails today, ready for `/ai-sdlc-pocock` or
`/ai-sdlc-superpowers`.

```
/ai-sdlc-pair                 find how this repository starts
/ai-sdlc-pair frontend        start the app in that folder
/ai-sdlc-pair 3000            it is already running on 3000
```

Built on nothing else: the OpenTunnel CLI is installed on first use, into
`~/.ai-sdlc-pair/cli`, never into your project.

## Where it fits

The delivery loops start from an issue. pair is where good issues come
from: you use the app the way a user would, and every finding comes back
reproduced, explained (`file:line`), judged and written as an issue with a
check a loop can prove red before green. After a loop merges the fix, run
pair again and see it on the device where you found it.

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
really answers and was not taken before (so another app on the same port
is never handed over), on IPv4 or IPv6.

## The link, run by the helper

`pair.mjs start`, `up`, `check` and `down` run the app and OpenTunnel so
the agent does not have to get it right by hand:

- **Its own tunnel.** Every call uses a profile of this repository's own,
  so a tunnel you already run is never touched, and two repositories can
  be in pair sessions at once.
- **Checked from outside.** `check` requests the public URL and names the
  cause when it fails: a dev server's host check (Vite, webpack, Angular,
  Django, Rails, by their own error text) with the fix, an app the tunnel
  cannot reach, or an app error.
- **Exactly your app.** `start` runs it in its own process group with its
  log outside the project; `stop` and `down` end exactly that group, never
  a process that matches by name.
- **Closed for good, and proven.** `down` stops the app, removes every route, stops the
  service and its start at login, deletes the tunnel and its hostname, and
  requests the URL until it no longer answers.
- **Closes itself.** A session closes after four hours even if the agent
  stopped without cleaning up (`--ttl` to change it).

It also handles what breaks behind a tunnel: apps that need their public
URL, and a frontend and an API on two ports (`up --also`).

## Safety

The link is public to anyone who has it, behind a random, unguessable
route name. The agent uses test data and throwaway passwords only, asks
before starting against anything that is not local, prefers a build over a
dev server when you are not testing hot reload, and never runs
OpenTunnel's own `down` or `delete` without the session's profile.

## Network

In a sandbox with an outbound allowlist, allow `opentunnel.xyz`,
`api.opentunnel.xyz` and `*.opentunnel.xyz`; `up` says so when they are
blocked. Behind a TLS-inspecting proxy the helper passes the proxy's CA to
the CLI (`--ca-cert`); it never turns verification off.

## Install

OpenCode V2: the repository entry loads it with the other loops (or alone:
`"options": { "loops": ["pair"] }`). Claude Code:
`/plugin install ai-sdlc-pair --marketplace ivopogace/ai-sdlc`.

## Test

`node --test pair/test/*.test.mjs` (no network: a stand-in OpenTunnel and
curl). Live runs with a model: [evals](evals/run.sh), see
[TESTING.md](TESTING.md). Why it is built this way: [DESIGN.md](DESIGN.md).
