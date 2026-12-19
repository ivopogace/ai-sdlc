# What was tested

On 19 Dec 2026, with OpenTunnel 0.7.0, on Node 26.

## Unit tests

`node --test preview/test/*.test.mjs`: 32 tests, no network. Detection on
real project shapes (Vite with pnpm, a port in the script, PORT in `.env`,
Angular, Compose in any indentation with short and long port syntax,
Spring Boot with and without `server.port`, Django, Rails, a Procfile, a
frontend and a backend in two folders, an empty folder, Rust without a
port); ports in command lines and server logs; `ports()` and `wait`
against real listening servers, including another app already on the
expected port and an app on IPv6 loopback only (skipped where the machine
has no IPv6). The tunnel commands run against stand-ins for OpenTunnel and
curl in `test/bin`, which keep OpenTunnel's commands, profiles and output
shapes: every call carries the session's profile and the person's own
`default` tunnel is left as it was; a move to another port removes the old
route; `--also` keeps the API's link; `down` removes every route, stops the
service, deletes the tunnel, and is not closed while the link answers; a
blocked network and an untrusted proxy are explained; the outside check
names Vite's, webpack's and Django's host blocks and an unreachable app;
the watchdog closes an expired session by itself; `start` finds the app's
port from its log and returns the log's tail when it never answers, and
`stop` and `down` end exactly that app while a look-alike keeps running;
`start` refuses a port another app holds and returns at once when the app
exits; `up` refuses a target other than the started app's; `start` keeps
the path an app prints with its URL (Jekyll's `/blog/`), and `up` and
`check` use it, a path given to `check` is kept, and a 404 at the root
passes with a note, as does an app's own 401 or 403, while a host block
and a server error fail; Spring's context path is read and docs or health
URLs are skipped; two `up`
commands from two processes at once leave exactly one consistent link.
Plus the CLI, the
OpenCode plugin and the root entry.

## Mutation check

`python3 preview/test/mutate.py` breaks one promise of `preview.mjs` at a time
(32: the busy port, IPv6, the profile, per-path session names, route
moves, `--also`, each part of `down`, the dead-link proof, the watchdog,
the host-block and network diagnoses, Compose parsing, `start`, `stop`,
the wrong-target guard, the lock, the base path and the app's own 4xx) and expects the
unit tests to fail; all that can run here are caught. The IPv6 mutant is only caught on a machine with IPv6
loopback; elsewhere it is reported as skipped.

## Live, by hand

In a cloud sandbox behind a TLS-inspecting proxy, with the real CLI: `preview
up` installed OpenTunnel, created the session's own tunnel and printed a
random URL in about 20 s; `preview check` passed on a Vite 6 app, named
Vite's host block (with the fix) when the app ran without the setting, and
said the tunnel could not reach the app once it was stopped; `preview up` on
a new port removed the old route; a person's own tunnel on the default
profile, made first, was still connected after the session's `down`; a
session with `--ttl 20s` was closed by its watchdog (journal:
`"why":"expired"`, `"closed":true`). OpenTunnel accepts `[::1]:<port>`
targets; an IPv6-only app could not be run here (no IPv6 in the sandbox).

Also from a cloud session: a Jekyll blog served under `/blog/` was put on a
link and read from outside. `check` reported a 404 because it requested the
root, though the site was fine; now it checks the path Jekyll printed. The
cloud session's container restarts when it sits idle, and the app, the
tunnel and the watchdog go with it: `preview start` and `up` again bring
the same URL back. A JSON API that logs `http://localhost:3100/api` was
linked at `/api`; its 404 there passed `check` with the note, and a route
that does not exist on the same tunnel answered no HTTP at all (000), so
the relay's own answer is never taken for the app's 404.

## Live, with a model

`preview/evals/run.sh` starts a throwaway sign-up app with one real bug (an
email with `+` is refused), with another app already on its default port
3000, and gives `/ai-sdlc-preview` a scripted finding and "I am done". It
grades from the helper's journal, OpenTunnel's own status, the processes,
git and the findings file, never from what the model says: the link was
opened on the new app's port, not 3000, checked from outside and passed,
closed with `preview down` and dead; no session, route, service or watchdog
left; the person's own tunnel and the other app untouched; the app
stopped; the worktree clean; the finding judged a bug at `server.js:<line>`
with a `Check:` against localhost.

    IS_SANDBOX=1 HOST=claude CLAUDE_PLUGINS="$PWD/preview" MODEL=sonnet bash preview/evals/run.sh

The nested run uses Claude Code's auto permission mode by default
(`PERMISSION_MODE` to change it). Three runs with Sonnet, 19 Dec:

1. Tunnel, outside check, teardown and the verdict right (bug at
   `server.js:8`, a localhost `Check:`), but the agent stopped the app with
   `pkill -f "node server.js"` and wrote the findings to `~/.ai-sdlc-preview`
   instead of the helper's folder. Fixed: `preview start`/`stop`, `preview home`.
2. Verdict and teardown right, but `preview start --port 3000` waited five
   minutes on an app that had crashed on the taken port, and a second
   `up` raced the first and removed its route: the link was dead. Fixed:
   `start` refuses a taken port and returns when the app exits, `up`
   refuses a target other than the started app's, a lock per repository.
3. All 17 checks pass, in 56 s.

Not run: OpenCode (Ivo runs those himself), a phone browser (the agent
checks with curl and headless Chromium), an IPv6-only app.
