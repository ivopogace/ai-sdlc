---
name: ai-sdlc-pair
description: Use when your human partner runs /ai-sdlc-pair, or asks for a pair-testing or smoke-testing session on a public link. Starts their app however it starts (any stack, any port), puts it behind a public https OpenTunnel link, checks the link from outside, then judges each finding they report on it (bug, design critique, or not reproduced) with one recommendation, and stops the tunnel at the end.
---

# Pair testing: your human partner tests, you judge

Your human partner opens the running app on their phone or laptop through a
public https link and reports what they find. For each finding you
reproduce it on the same link, find the cause, say whether it is a bug or a
design critique, and give the one change that makes it much better. You
never argue a finding away without trying it.

**The link is public to anyone who has it.** Test data and throwaway
passwords only. Never point the app at a production database, a real
payment account or a real mailbox. If the project's local configuration
reaches anything that is not on this machine, stop and ask before you
start it.

**Announce at start:** "I'm using ai-sdlc-pair to put <project> on a public
link for a pair-testing session."

The helper in this skill's `scripts/` is written `pair` below: run it as
`node <this skill's directory>/scripts/pair.mjs …`. How your host runs a
command in the background, or loads a skill, is in
[references/hosts.md](references/hosts.md).

Keep the session's values (the tunnel command, the URL, the port, the
server's process or task id, a throwaway password) in one file outside the
repository, `~/.ai-sdlc-pair/<repo name>.env`, and source it at the start of
every later command: shell variables do not survive between tool calls on
most hosts.

## 1. Find how the app starts

In this order, and stop at the first that answers:

1. **What the project says.** README ("run locally", "getting started",
   "development"), CONTRIBUTING, CLAUDE.md or AGENTS.md, a skill or script
   the project keeps for running itself (`scripts/dev*`, `bin/dev`, a smoke
   or demo script). A project's own recipe beats any guess, above all one
   that seeds test data.
2. **`pair detect`.** It reads package.json scripts and framework, Docker
   Compose published ports, a Procfile, Gradle or Maven (Spring Boot,
   Quarkus, Micronaut, and `server.port`), Django, FastAPI, Flask, Rails,
   Laravel, Go, Rust, .NET launch settings, a Makefile or justfile target,
   a static `index.html`, and monorepo folders one level down. It prints the
   candidates best first, each with its command, port, how sure it is and
   why. `"decided": true` means one candidate is clear.
3. **Ask, once.** When nothing is decided (several apps, no port, a
   frontend and a backend that need each other), ask your human partner in
   one message with the candidates as options and your recommendation
   first. A frontend that calls a separate backend needs both running and
   one origin for the tunnel: prefer the project's way of serving both from
   one port (a dev proxy, the backend serving the built frontend, a compose
   gateway); see [references/stacks.md](references/stacks.md).

Before starting it, read [references/stacks.md](references/stacks.md) for
the stack: most dev servers refuse a Host header they do not know, and many
apps need their public URL in their configuration.

## 2. Open the tunnel first

The app may need its public URL at start (absolute links, cookies, CSRF
origins, OAuth redirects), so the tunnel comes first. The full recipe,
including networks behind a TLS-inspecting proxy, is in
[references/tunnel.md](references/tunnel.md). In short:

```bash
npm install --silent --prefix ~/.ai-sdlc-pair/cli opentunnel
OT="$HOME/.ai-sdlc-pair/cli/node_modules/.bin/opentunnel"
$OT route add <port>          # add --ca-cert "$(node <skill>/scripts/pair.mjs ca | tr -d '"')" behind a proxy
```

Without `--name` the route gets a random 16-character name, so its URL
cannot be guessed; keep it that way. It prints
`https://<route>.<tunnel>.opentunnel.xyz`. Save it to the session file.

## 3. Start the app

1. `pair ports > ~/.ai-sdlc-pair/<repo>.ports` (what already listens).
2. Install dependencies if the checkout has none, then start the command in
   the background with its output to a log file, with the stack's host and
   public-URL settings from stacks.md and test data only.
3. `pair wait --port <port> --log <log> --since ~/.ai-sdlc-pair/<repo>.ports`.
   It returns the first port that answers HTTP: the expected one, one the
   log names (`Local: http://localhost:5173`), or any port that started
   listening since step 1. If it is not the port the route points at, run
   `$OT route add <that port>` and use the URL it prints.
4. If it times out, read the log, fix the cause (a missing `.env` copied
   from its example with test values, a database the compose file brings,
   a migration), and try again. Ask only when the fix needs something only
   your human partner has.

## 4. Check the link from outside

Before you hand it over, request the public URL, not localhost: from here
the request goes out to the relay and back, so it is an outside check.
`curl -sS -o /dev/null -w '%{http_code}' "$URL"` must be 2xx or 3xx; a 403
or "Blocked request. This host is not allowed" is a host check (stacks.md).
Then, with a browser tool if your host has one (or headless Playwright, see
tunnel.md), at a phone size: the first page renders, no 4xx/5xx response or
console error, and one main path works end to end (sign in with the test
account, if there is one). Fix what fails before handing over.

## 5. Hand over

One short message: the link, a test login if the app has sign-in (create
one with a throwaway password if needed), that the data is test data and
may be lost on restart, and what does not work here on purpose (a stubbed
payment, mail that goes nowhere). Then wait.

## 6. Each finding

1. **Reproduce it** on the same URL at your human partner's device size
   (theme, locale and signed-in state too, when they matter). Capture what
   you saw: a screenshot, the response, the log lines.
2. **Find the cause** in the code (`file:line`) and what it goes against:
   the project's spec, docs or tests, an issue, the accessibility floor
   (WCAG 2.2 AA), or plain correctness (a 500, lost input, a dead end).
3. **Give a verdict in one line:**
   - **Bug**: reproduced, and it breaks something named above.
   - **Design critique**: works as built, but the design is weak. Load any
     design, UX or copy skills your human partner has installed before
     answering, and say which you used.
   - **Not reproduced**: say exactly what you tried, and ask for the one
     detail that would let you.
4. **One recommendation**: the single change that makes it far better, not
   a list of patches.

Keep a running list (finding, verdict, evidence, recommendation) in
`~/.ai-sdlc-pair/<repo>-findings.md`, each entry written so it can be filed
as an issue as it stands.

## 7. Fixes

Do not fix during the session unless your human partner asks. When they
do, make the fix on a branch, restart the app on the same port (the route
and URL stay), check the finding again on the link, and say so. At the end,
offer to file the list as issues, one per finding, only on a yes; each one
is ready for a delivery loop such as `/ai-sdlc-pocock` or
`/ai-sdlc-superpowers`.

## 8. Stop

When your human partner is done, or the session ends:

1. Stop the app: its background task or process, `docker compose down` for
   compose, and revert any temporary host or URL setting you added to a
   tracked file (stacks.md says when one is needed; prefer flags and
   environment variables, which need no revert).
2. `$OT route remove <route>`, `$OT down` (stops the service and its start
   at login on a laptop) and `$OT delete --yes` (drops the tunnel and its
   hostname, so the URL is dead for good).
3. Check: `$OT status` shows no service, and the URL no longer answers.
   Say the link is closed.

Never leave a tunnel running after the session: on a laptop `opentunnel up`
starts at login until `down`.
