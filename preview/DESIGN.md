# Why ai-sdlc-preview is built this way

## Where it sits

The delivery loops (superpowers, pocock) start from an issue and treat it
as a claim to check. preview is where those issues come from when a person
uses the app: it turns "this looks wrong on my phone" into a reproduced,
explained, judged finding with a check that fails today, which a delivery
loop can prove red before green and then green. It has no gates, because
it ships nothing: it never commits, pushes or merges, and fixes during a
session only on the person's ask, on a branch.

## The decision that matters most: the helper owns the tunnel

The first version told the agent to run OpenTunnel commands by hand and to
clean up at the end. Three things went wrong in review, all from that:

- **The wrong app could be handed over.** `wait` took the expected port
  first, even when another app already listened there (Vite moves to 5174
  when 5173 is taken; the old app still answers on 5173).
- **Cleanup could delete the person's own tunnel.** OpenTunnel's commands
  act on the `default` profile unless told otherwise, and the last step
  ran `down` and `delete --yes`. Two repositories previewing at once
  would also have shared and closed one tunnel.
- **Cleanup depended on the agent remembering it.** A session that ended
  early (a crash, a closed laptop, a context limit) left a public link
  open, on a laptop starting again at every login.

So, as in the pocock loop where the guard runs every check itself, the
helper does the parts that must not be left to a model's care, and judges
them in code:

- `preview up` runs every OpenTunnel call with a profile of this repository's
  own (`ai-sdlc-preview-<folder>-<hash of its path>`), keeps one route per
  link (the old one is removed when the app moves), installs the CLI
  outside the project, passes the proxy's CA, and explains a blocked
  network or an untrusted proxy in words the person can act on.
- `preview wait` never returns a port that listened before the start, and
  says when the expected one was taken; it tries IPv4 and IPv6 loopback
  and prints the target the tunnel must use (`[::1]:<port>`).
- `preview check` requests the public URL from outside, at the path the app
  is served under (from its start log, or given once). It answers one
  question, does the link reach the app: the app's own 401, 403 or 404
  passes with a note (a login wall, an API's base path), and it recognises each
  dev server's host block by its own error text, with the fix.
- `preview down` is closed only when the routes are gone, the service is
  stopped, the tunnel is deleted and the URL no longer answers; it says
  which of those failed otherwise.
- `preview start` runs the app in its own process group with its log in the
  helper's folder, and `preview stop` ends exactly that group. In the first
  live eval the agent stopped the app with `pkill -f "node server.js"`,
  which would also have hit any other app of the person's with the same
  command; now `down` stops the app itself.
- In the second live eval the agent chained `start; up 3000; check` while
  3000 belonged to another app: the start waited five minutes on an app
  that had crashed, and meanwhile a second `up` raced the first and
  removed its route, so the link handed over was dead. Now `start` refuses
  a taken port before starting anything and returns as soon as the app
  exits, `up` refuses a target other than the one `start` found, and
  every command takes a per-repository lock.
- A watchdog started by `up` runs `down` when the session expires (four
  hours by default), polling the wall clock so a laptop that slept still
  closes on time.
- Every `up`, `check` and `down` goes to `~/.ai-sdlc-preview/log.jsonl`, which
  is also what the evals grade.

## What stays with the agent

Finding how the app starts (the project's own recipe first), the stack's
host and URL settings, the browser check at a phone size,
and the judging: reproduce on the same link, find the cause at
`file:line`, call it a bug (against a named rule: spec, docs, tests, WCAG
2.2 AA, plain correctness), a design critique (with the person's design
skills loaded) or not reproduced (with what was tried), and one
recommendation. Each finding is written as an issue with a `Check:` line
in the delivery loops' pass-condition form, run against localhost, since
the link is gone after the session.

## Safety

The link is public to anyone who has it. The route name is random (16
characters) and never chosen; test data and throwaway passwords only; the
agent asks before starting against anything that is not on the machine;
a build is preferred to a dev server when hot reload is not under test,
since a dev server serves the source tree; host checks are opened for
`.opentunnel.xyz` only, never every host (Create React App, which cannot,
gets a build instead).
