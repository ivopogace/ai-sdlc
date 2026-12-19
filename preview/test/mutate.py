"""Breaks one promise of preview.mjs at a time and expects the unit tests to
fail. A mutant that survives is a promise no test protects.
  python3 preview/test/mutate.py"""
import socket, subprocess, sys
from pathlib import Path

here = Path(__file__).resolve().parent
src = here.parent / "skills/ai-sdlc-preview/scripts/preview.mjs"
MUTANTS = [
    ("an app already on the expected port is handed over", "filter((p) => p && !before.has(p))", "filter(Boolean)"),
    ("IPv6 loopback is never tried", 'const LOOPBACK = ["127.0.0.1", "::1"]', 'const LOOPBACK = ["127.0.0.1"]'),
    ("OpenTunnel runs without the session's profile", '[...args, "--profile", profile, ', "[...args, "),
    ("two repos with one folder name share a tunnel", "const name = `${slug}-${hash}`", "const name = slug"),
    ("the old route stays when the app moves", 'if (!keep.has(old.route)) ot(s.profile, ["route", "remove", old.route])', ";"),
    ("--also drops the API's link on the next move", "const keep = new Set([route, ...(before.extra ?? []).map((e) => e.route)])", "const keep = new Set([route])"),
    ("down leaves the service running", 'const stopped = ot(s.profile, ["down"])', "const stopped = { ok: true }"),
    ("down leaves the tunnel and its hostname", 'const deleted = ot(s.profile, ["delete", "--yes"])', "const deleted = { ok: true }"),
    ("down leaves a route", 'map((r) => (ot(s.profile, ["route", "remove", r.route]), r.route))', "map((r) => r.route)"),
    ("down calls a live link dead", "dead = !code || code >= 500", "dead = true"),
    ("down keeps the session file", "fs.rmSync(s.file, { force: true })", ";"),
    ("the watchdog never closes", 'await down({ dir, why: "expired" })', "return"),
    ("up starts no watchdog", "if (life && !alive(before.reaper)) {", "if (false) {"),
    ("Vite's host block is not recognised", "[/Blocked request\\. This host .* is not allowed/i,", "[/zzz/,"),
    ("an unreachable app looks like an app error", "if (!status || status === 502", "if (status === -1"),
    ("a blocked network gets no advice", 'return "the network blocks OpenTunnel', 'return undefined; "'),
    ("Compose long syntax is ignored", "else if (long) current.ports.push(Number(long[1]))", ";"),
    ("Compose with 4-space indentation finds nothing", "indent ??= depth", "indent ??= 2"),
    ("stop leaves the app running", 'killGroup(pid, "SIGTERM")', ";"),
    ("down leaves the app running", "const app = await stopUnlocked({ dir })", "const app = { stopped: true }"),
    ("start runs on a port another app holds", "if (port && before.includes(port))", "if (false)"),
    ("start waits out the timeout on an app that exited", 'if (running && !running()) return', "if (false) return"),
    ("up points the link at a port the started app is not on", "if (app && !also && app.port !== wantPort)", "if (false)"),
    ("helper calls race", "  try {\n    return await fn()", "  fs.rmSync(lock, { recursive: true, force: true })\n  try {\n    return await fn()"),
    ("a failed start hides the log", 'return { ok: false, ...found, running: alive(child.pid), log, tail }', 'return { ok: false, ...found }'),
    ("check ignores the path the app is served under", "verdict = judge(fetchOutside(link), s)", "verdict = judge(fetchOutside(url), s)"),
    ("start forgets the path the app printed", "const at = pathInLog(read(log), found.port)", "const at = undefined"),
    ("a path given to check is not kept", 'if (at) save(f, { ...s, path: at.startsWith("/") ? at : `/${at}` })', ";"),
    ("an app's own 404 fails the check", 'if (status === 404) return { ok: true', 'if (false) return { ok: true'),
    ("a login wall fails the check", 'if (status === 401 || status === 403) return', 'if (false) return'),
    ("a docs URL is taken as the app's path", "&& !NOT_THE_APP.test(at)) return at", ") return at"),
    ("Spring's context path is not read", "const ctx = (text ?? \"\").match(", "const ctx = \"\".match("),
]
def ipv6():
    try:
        with socket.socket(socket.AF_INET6) as s:
            s.bind(("::1", 0))
        return True
    except OSError:
        return False
NEEDS_IPV6 = {"IPv6 loopback is never tried"}
original = src.read_text()
survivors = []
try:
    for name, old, new in MUTANTS:
        if name in NEEDS_IPV6 and not ipv6():
            print(f"skipped  {name} (no IPv6 loopback here)")
            continue
        if original.count(old) != 1:
            print(f"STALE  {name}: the text to break is not there once")
            survivors.append(name)
            continue
        src.write_text(original.replace(old, new))
        r = subprocess.run(["node", "--test", str(here / "preview.test.mjs")], capture_output=True, text=True, timeout=300)
        caught = r.returncode != 0
        print(f"{'caught' if caught else 'SURVIVED'}  {name}")
        if not caught:
            survivors.append(name)
finally:
    src.write_text(original)
print(f"{len(MUTANTS) - len(survivors)} of {len(MUTANTS)} caught")
sys.exit(1 if survivors else 0)
