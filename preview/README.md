# ai-sdlc-preview

**Your localhost, on your phone, in one command.**

Type `/ai-sdlc-preview`. Within a minute you have a link. Open it on your
phone, on the couch, on the train, and use your app like a stranger would.
Say what bugs you, in plain words ("the sign-up button does nothing").

Your agent takes it from there. It reproduces what you saw on the same
link, finds the line that causes it, and tells you straight: **bug**,
**design critique**, or **couldn't reproduce, here's what I tried**. Then
it gives you the one change that fixes it properly.

When you're done, the link dies for good, and every finding is waiting as
a ready-to-file issue with a check that fails today. Hand it to
`/ai-sdlc-pocock` or `/ai-sdlc-superpowers` and get a merge-ready fix back.

That is the whole thing to learn:

1. Type `/ai-sdlc-preview`.
2. Open the link on your phone.
3. Say what bugs you.
4. Say "done".

No deploy, no staging server, no config. It works for any stack on any
port, and it never touches your project's dependencies.

```
/ai-sdlc-preview                 find how this repository starts
/ai-sdlc-preview frontend        start the app in that folder
/ai-sdlc-preview 3000            it is already running on 3000
```

The link runs on [OpenTunnel](https://github.com/anomalyco/opentunnel). Its CLI
is installed on first use, into `~/.ai-sdlc-preview/cli`, never into your
project.

## Where it fits

The delivery loops turn an issue into a fix. The preview is where the
issues come from, and they come from real use on a real device. Each one
arrives reproduced, explained and judged, and written so a loop can prove
it red before green. After the merge, preview again and watch the fix work
on the phone where you found the problem.

## How it finds your app

The project's own instructions first (README, CONTRIBUTING, CLAUDE.md or
AGENTS.md, a run or demo script). Then `preview.mjs detect`, which reads
package.json scripts and frameworks (Next.js, Vite, Angular, SvelteKit,
Nuxt, Astro, Remix, CRA, Vue CLI, Express, NestJS and more), Docker Compose
published ports, a Procfile, Gradle and Maven (Spring Boot with its
`server.port`, Quarkus, Micronaut), Django, FastAPI, Flask, Rails, Laravel,
Go, Rust, .NET launch settings, a Makefile or justfile target and a static
site, in monorepo folders too. When it is not sure, the agent asks you once
with the options. After the start, `preview.mjs wait` finds the port that
really answers and was not taken before (so another app on the same port
is never handed over), on IPv4 or IPv6.

A backend on its own (an API with JSON answers and no pages) has nothing
to open on a phone: the agent says so and offers its frontend, or its docs
page if it serves one. An app under a path (`/blog/`, `/api`, Spring's
context path) is linked and checked there.

## The link, run by the helper

`preview.mjs start`, `up`, `check` and `down` run the app and OpenTunnel so
the agent does not have to get it right by hand:

- **Its own tunnel.** Every call uses a profile of this repository's own,
  so a tunnel you already run is never touched, and two repositories can
  preview at once.
- **Checked from outside.** `check` requests the public URL and names the
  cause when it fails: a dev server's host check (Vite, webpack, Angular,
  Django, Rails, by their own error text) with the fix, an app the tunnel
  cannot reach, or a server error. A login wall or an API's 404 still
  counts as reached, with a note saying what the app answered. A site
  served under a path (`/blog/`, a `base` or `baseHref`) is checked there,
  and handed over with it.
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

## Privacy, GDPR (DSGVO) and the relay

Read this before you share a link with anyone but yourself. It is what the
OpenTunnel project documents (checked 19 Dec 2026), not legal advice.

**What the relay can and cannot see.** TLS ends on your machine, so the
hosted relay never sees page content, form input or cookies. It does see
every visitor's IP address, the link's hostname, and when and how much
data flows. Its docs say visitor addresses are kept as rate-limit keys
(pruned every five minutes) and that usage analytics are sent in batches.
They state no retention period for logs or analytics.

**Who runs it, and where.** The hosted service runs on Fly.io (regions in
Europe and elsewhere), with its database on AWS us-east-1 (PlanetScale) and
Cloudflare in front of the main domain. The project publishes no operator
company or country, no privacy policy, no terms and no data processing
agreement (DPA).

**What that means under the GDPR.** An IP address is personal data. When
only you open the link with test data, the data in play is your own.
Sharing the link with anyone else (a colleague, a tester, a client) sends
their IP address to a US-hosted service that has no DPA and no stated
transfer safeguard. If you test for a company or a client, that makes you
or your employer the controller, without the Art. 28 contract or the
Chapter V transfer basis the GDPR expects. So:

- **Fine:** you, on your own devices, with test data.
- **Check first** with your data protection officer or your client: other
  people opening the link, especially for work.
- **Never:** real customer or personal data in the app (a production copy,
  real accounts, real mail). The skill refuses this anyway.
- **Need it EU-only?** Self-host the relay
  ([server docs](https://github.com/anomalyco/opentunnel/blob/dev/docs/server.md#self-hosting))
  and set `OPENTUNNEL_API` to it before running `/ai-sdlc-preview`; every
  helper command passes it to the CLI. Dev servers' host settings then
  allow your relay's domain instead of `.opentunnel.xyz`.

**Other risks to know.**

- **A link is not a login.** Anyone who has the URL can reach the app until
  it closes. Don't paste it into public chats or tickets.
- **A dev server shows your source.** It serves the project's files, source
  maps included. When you are not testing hot reload, prefer a build, which
  the skill already does.
- **Your machine's network comes along.** The app can reach whatever your
  laptop reaches: a company VPN, a local database, internal APIs. Visitors
  can't open those directly, but a bug in the app can expose them.
- **Company policy.** Many companies forbid tunnels from work machines.
  Check yours.
- **Third-party scripts still run.** Analytics, fonts and chat widgets in
  the app call their own servers from the visitor's browser, as they do in
  production.

## Network

In a sandbox with an outbound allowlist, allow `opentunnel.xyz`,
`api.opentunnel.xyz` and `*.opentunnel.xyz`; `up` says so when they are
blocked. Behind a TLS-inspecting proxy the helper passes the proxy's CA to
the CLI (`--ca-cert`); it never turns verification off.

## Install

OpenCode V2: the repository entry loads it with the other loops (or alone:
`"options": { "loops": ["preview"] }`). Claude Code:
`/plugin install ai-sdlc-preview --marketplace ivopogace/ai-sdlc`.

## Test

`node --test preview/test/*.test.mjs` (no network: a stand-in OpenTunnel and
curl). Live runs with a model: [evals](evals/run.sh), see
[TESTING.md](TESTING.md). Why it is built this way: [DESIGN.md](DESIGN.md).
