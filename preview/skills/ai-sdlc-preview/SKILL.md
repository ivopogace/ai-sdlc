---
name: ai-sdlc-preview
description: Use when your human partner runs /ai-sdlc-preview, or asks to preview, try out, explore or smoke-test their app on a public link. Starts their app however it starts (any stack, any port), puts it behind a public https OpenTunnel link, checks the link from outside, then judges each finding they report on it (bug, design critique, or not reproduced) with one recommendation, and stops the tunnel at the end.
---

# Preview: your localhost on a public link, your human partner tries it, you judge what they find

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

**Announce at start:** "I'm using ai-sdlc-preview to put <project> on a public
link for a preview."

The helper in this skill's `scripts/` is written `preview` below: run it as
`node <this skill's directory>/scripts/preview.mjs …`. How your host runs a
command in the background, or loads a skill, is in
[references/hosts.md](references/hosts.md).

The helper owns the tunnel: `preview up`, `preview check` and `preview down` run
OpenTunnel on a profile of this repository's own, so a tunnel your human
partner already runs is never touched, and the helper keeps the session's
state itself (`preview status` prints it again, since shell variables do not survive
between tool calls on most hosts). Keep the rest outside the repository in
the helper's folder, `~/.ai-sdlc-preview/` (`$AI_SDLC_PREVIEW_HOME` when set;
`preview home` prints it): the findings and a throwaway password. Start
with `H=$(preview home)` in every command that writes there; below,
`$H` means that folder.

## 1. Find how the app starts

In this order, and stop at the first that answers:

1. **What the project says.** README ("run locally", "getting started",
   "development"), CONTRIBUTING, CLAUDE.md or AGENTS.md, a skill or script
   the project keeps for running itself (`scripts/dev*`, `bin/dev`, a smoke
   or demo script). A project's own recipe beats any guess, above all one
   that seeds test data.
2. **`preview detect`.** It reads package.json scripts and framework, Docker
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

**An API alone has nothing to open on a phone.** When the only thing that
starts is a backend (JSON answers, no pages), say so plainly before
starting anything, and offer what can be tried instead: its frontend if
the repository has one, or the API's own docs page (Swagger, ReDoc) when
it serves one. Never hand over a link to a page that shows only JSON or a
404 as if it were the app.

Before starting it, read [references/stacks.md](references/stacks.md) for
the stack: most dev servers refuse a Host header they do not know, and many
apps need their public URL in their configuration.

## 2. Start the app

1. Install dependencies if the checkout has none.
2. `preview start [--port <port>] [--cwd <folder>] -- <command>`, with the
   stack's host setting from stacks.md in front of the command
   (`__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.opentunnel.xyz npm run dev`)
   and test data only. It starts the app in the background in its own
   process group, logs to the helper's folder, and waits for the first
   port that answers HTTP and was not listening before: the expected one,
   one the log names (`Local: http://localhost:5174`), or any new
   listener. It prints `target`, what the tunnel must point at
   (`[::1]:<port>` for an app that listens on IPv6 only, as Vite often does
   on macOS), and `busy` when the expected port belonged to another app.
   When the expected port is already taken it starts nothing and says so:
   start this one on a free port (the stack's port flag or `PORT`, with
   `--port` to match) rather than stopping something that is not yours.
3. If the app exits or never answers, it returns at once with the log's
   last lines: fix the cause (a missing
   `.env` copied from its example with test values, a database the compose
   file brings, a migration), `preview stop`, and start again. Ask only when
   the fix needs something only your human partner has.

`preview stop` ends exactly that app and its children. Never stop an app by
name (`pkill`, `killall`): another one of your human partner's may match.
For Docker Compose, start with `docker compose up -d --build` the same
way, and run `docker compose down` yourself in step 8. An app that is
already running (`/ai-sdlc-preview 3000`) is not started or stopped: `preview
wait --port 3000` gives its target.

## 3. Open the link

`preview up <target>`, with the `target` that `preview start` printed, puts the
app on a random route of this repository's own tunnel and prints the URL; the first run installs the OpenTunnel CLI
into `~/.ai-sdlc-preview/cli` and waits for the tunnel's certificate (under a
minute). Run it again with the new target whenever the app moves to
another port: the old route is removed and a new URL printed. It refuses a
target that is not where `preview start` found the app, so the link never
points at another app. Run helper commands one at a time, in the
foreground: each waits for the one before it. If it fails,
its `why` says what to tell your human partner (an outbound allowlist, a
TLS-inspecting proxy); see [references/tunnel.md](references/tunnel.md),
and never work round a blocked network.

The link closes itself after four hours (`--ttl 2h`, `--ttl 0` for never),
even if this session ends without step 8. Running `preview up` again restarts
the clock.

An app that needs its public URL at start (absolute links, cookies, CSRF
origins, OAuth redirects): run `preview up <the port it will use>` first,
then start it with the URL in its setting (stacks.md), since the route and
URL stay the same for the same target. If `preview start` then finds it on
another port, `preview up` that target and use the new URL.

## 4. Check the link from outside

`preview check` requests the public URL, not localhost: the request goes out
to the relay and back, so it is an outside check. `"ok": true` means the
link reaches the app. When the app answered 401, 403 or 404 there (a page
behind sign-in, an API's base path, a site under another path), it still
passes, and its `note` says what the app answered and what to do. It fails
on a dev server's host check (named by its own error text), an app the
tunnel cannot reach, or a server error, each with the fix. Fix and check
again until it passes.

It checks the path the app printed with its local URL at start (Jekyll's
`/blog/`, Vite's `base`, Angular's `baseHref`, Spring's context path; docs
and health URLs are skipped), and `up` prints that full link as `open`:
hand that one over, not the bare URL. For an app served under a path it
did not print, give it once: `preview check /app/`; later checks keep it.

Then, with a browser tool if your host has one (or headless Playwright, see
tunnel.md), at a phone size: the first page renders, no 4xx/5xx response or
console error, and one main path works end to end (sign in with the test
account, if there is one). Fix what fails before handing over.

## 5. Hand over

Keep it to this, filled in, with nothing the person has to decode (no
ports, no JSON, no command names):

```
Your app is live: <the open link>
Open it on your phone and use it like a stranger would. When something
bugs you, just tell me in plain words ("the sign-up button does nothing").
Say "done" when you're finished, and I'll close the link.

Test login: <email> / <throwaway password>   (only if the app has sign-in)
Not real here: <a stubbed payment, mail that goes nowhere>   (only if any)
The data is test data. The link closes by itself at <local time>.
This link is for you only: whoever opens it sends their IP address to
the OpenTunnel relay. Read the privacy section in the README before
sharing it.
```

Then wait.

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

Keep a running list in `$H/<repo>-findings.md`, one entry
per finding, each written so it can be filed as an issue as it stands and
picked up by a delivery loop without asking again:

```markdown
## <one-line title: what goes wrong, where>
Verdict: bug | design critique | not reproduced
Seen on: <device size, browser, signed in as the test user, …>
Steps: <numbered, from the first page>
Expected / actual: <one line each>
Evidence: <screenshot path, response, log lines>
Cause: <file:line, and what it goes against>
Recommendation: <the one change>
Check: <a command that fails today and passes once fixed, with its pass condition: `exit 0`, `output contains "…"`>
```

The check is what lets `/ai-sdlc-pocock` or `/ai-sdlc-superpowers` prove
red before green: make it a test or a `curl` against localhost, never the
public link, which is gone after the session. A design critique gets one
only when the recommendation can be checked (a label present, a contrast
ratio, a tap target size); otherwise say "Check: by eye".

## 7. Fixes

Do not fix during the session unless your human partner asks. When they
do, make the fix on a branch, restart the app on the same port (the route
and URL stay; `preview up` again if it moved), check the finding again on the
link, and say so. At the end,
offer to file the list as issues, one per finding, only on a yes; each one
is ready for a delivery loop such as `/ai-sdlc-pocock` or
`/ai-sdlc-superpowers`.

## 8. Stop

When your human partner is done, or the session ends:

1. Revert any temporary host or URL setting you added to a tracked file
   (stacks.md says when one is needed; prefer flags and environment
   variables, which need no revert); `docker compose down` for compose.
   `git status` shows nothing of yours.
2. `preview down`. It stops the app `preview start` started, removes every route, stops the service (and its start
   at login on a laptop), deletes the tunnel so its hostname is gone for
   good, and requests the URL until it no longer answers. `"closed": true`
   means all of that held; anything else, read `leftovers` and `note`, fix
   it, and run it again.
3. Say the link is closed, and offer the findings as issues (step 7).

Never leave a link open after the session, and never run OpenTunnel's own
`down` or `delete` yourself: without this repository's profile they act on
your human partner's own tunnel.
