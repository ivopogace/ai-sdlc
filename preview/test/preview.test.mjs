// Tests for ai-sdlc-preview's helper: detection on real project shapes, port
// discovery against real listening servers, and the OpenCode plugin.
// node --test preview/test/*.test.mjs
import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as td from "../skills/ai-sdlc-preview/scripts/preview.mjs"
import plugin from "../hosts/opencode/index.js"
import rootPlugin, { loops } from "../../index.js"

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const cli = path.join(here, "skills/ai-sdlc-preview/scripts/preview.mjs")
function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "td-"))
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), typeof text === "string" ? text : JSON.stringify(text))
  }
  return dir
}
const best = (dir) => td.detect(dir).candidates[0]
const listen = () =>
  new Promise((resolve) => {
    const server = http.createServer((_, res) => res.end("ok")).listen(0, "127.0.0.1", () => resolve(server))
  })

test("Vite dev script: default port, the package manager from the lockfile, Vite's host check", () => {
  const dir = project({ "package.json": { scripts: { dev: "vite" }, devDependencies: { vite: "6" } }, "pnpm-lock.yaml": "" })
  const c = best(dir)
  assert.equal(c.command, "pnpm run dev")
  assert.equal(c.port, 5173)
  assert.equal(c.hostCheck, "vite")
  assert.equal(td.detect(dir).decided, true)
})

test("a port in the script beats the framework default, and PORT in .env beats it too", () => {
  assert.equal(best(project({ "package.json": { scripts: { dev: "next dev -p 4001" }, dependencies: { next: "15" } } })).port, 4001)
  assert.equal(best(project({ "package.json": { scripts: { start: "node server.js" }, dependencies: { express: "5" } }, ".env": "PORT=3456\n" })).port, 3456)
})

test("npm start is npm start; an Angular app is on 4200 with Angular's host check", () => {
  const c = best(project({ "package.json": { scripts: { start: "ng serve" }, dependencies: { "@angular/core": "22" } } }))
  assert.equal(c.command, "npm start")
  assert.equal(c.port, 4200)
  assert.equal(c.hostCheck, "angular")
})

test("Compose: the web-like service's published host port", () => {
  const c = best(project({ "compose.yaml": "services:\n  db:\n    image: postgres\n    ports:\n      - \"5433:5432\"\n  web:\n    build: .\n    ports:\n      - \"8081:80\"\n" }))
  assert.equal(c.port, 8081)
  assert.equal(c.command, "docker compose up -d --build")
})

test("Spring Boot reads server.port, and falls back to 8080", () => {
  const gradle = { "build.gradle.kts": 'plugins { id("org.springframework.boot") }', gradlew: "" }
  assert.equal(best(project({ ...gradle, "src/main/resources/application.properties": "server.port=9090\n" })).port, 9090)
  const c = best(project(gradle))
  assert.equal(c.port, 8080)
  assert.equal(c.command, "./gradlew bootRun")
})

test("Django, Rails and a Procfile", () => {
  assert.equal(best(project({ "manage.py": "" })).hostCheck, "django")
  assert.equal(best(project({ Gemfile: "gem 'rails'\n" })).port, 3000)
  assert.equal(best(project({ Procfile: "web: gunicorn app:app\n" })).command, "PORT=5000 gunicorn app:app")
})

test("a frontend and a backend in two folders: nothing is decided, both are offered", () => {
  const dir = project({
    "frontend/package.json": { scripts: { start: "ng serve" }, dependencies: { "@angular/core": "22" } },
    "platform/build.gradle.kts": 'plugins { id("org.springframework.boot") }',
  })
  const result = td.detect(dir)
  assert.equal(result.decided, false)
  assert.deepEqual(result.candidates.map((c) => c.cwd).sort(), ["frontend", "platform"])
})

test("an empty folder or one without a port is never decided", () => {
  assert.deepEqual(td.detect(project({ "README.md": "hi" })), { decided: false, candidates: [] })
  assert.equal(td.detect(project({ "Cargo.toml": "" })).decided, false)
})

test("ports in a command line and in a server log", () => {
  assert.equal(td.portIn("vite --port 3001"), 3001)
  assert.equal(td.portIn("serve -p 8000"), 8000)
  assert.equal(td.portIn("vite"), undefined)
  assert.deepEqual(td.portsInLog("  ➜  Local:   http://localhost:5174/\n  ➜  Network: use --host\n"), [5174])
  assert.deepEqual(td.portsInLog("Tomcat started on port 8085 (http)"), [8085])
})

test("ports() sees a real listener, and wait finds it as a new one", async () => {
  const before = td.ports()
  const server = await listen()
  const port = server.address().port
  try {
    assert.ok(td.ports().includes(port))
    const found = await td.wait({ since: before, timeout: 5 })
    assert.equal(found.port, port)
    assert.equal(found.from, "new listener")
  } finally {
    server.close()
  }
})

test("wait finds the port a log names, and gives up with an error", async () => {
  const server = await listen()
  const port = server.address().port
  const log = path.join(project({}), "server.log")
  fs.writeFileSync(log, `ready on http://localhost:${port}\n`)
  try {
    assert.equal((await td.wait({ log, timeout: 5 })).from, "log")
  } finally {
    server.close()
  }
  const none = await td.wait({ port: 1, timeout: 1 })
  assert.equal(none.port, undefined)
  assert.match(none.error, /nothing answered/)
})

test("ca(): the proxy's bundle only when a proxy is set", () => {
  const bundle = path.join(project({ "ca.pem": "x" }), "ca.pem")
  assert.equal(td.ca({ HTTPS_PROXY: "http://proxy:3128", NODE_EXTRA_CA_CERTS: bundle }), bundle)
  assert.equal(td.ca({ NODE_EXTRA_CA_CERTS: bundle }), undefined)
})

test("the CLI prints JSON and fails on an unknown command", () => {
  const dir = project({ "package.json": { scripts: { dev: "vite" }, devDependencies: { vite: "6" } } })
  const out = JSON.parse(execFileSync("node", [cli, "detect", dir], { encoding: "utf8" }))
  assert.equal(out.candidates[0].port, 5173)
  assert.throws(() => execFileSync("node", [cli, "nope"], { stdio: "ignore" }))
})

test("the OpenCode plugin registers the skill and the command, and the root entry loads it", async () => {
  const added = { skills: [], commands: [] }
  const prompts = []
  const ctx = {
    session: { prompt: async (p) => prompts.push(p), hook: async () => {} },
    skill: { transform: async (fn) => fn({ add: (s) => added.skills.push(s) }) },
    command: { transform: async (fn) => fn({ add: (c) => added.commands.push(c) }) },
  }
  await plugin.setup(ctx)
  assert.equal(added.skills[0].id, "ai-sdlc-preview")
  assert.match(added.skills[0].description, /public link/)
  assert.equal(added.commands[0].name, "ai-sdlc-preview")
  await added.commands[0].execute({ sessionID: "s", prompt: { text: "3000" } })
  assert.match(prompts[0].text, /ai-sdlc-preview[\s\S]*3000/)
  assert.equal(loops.preview, plugin)
  assert.equal(typeof rootPlugin.setup, "function")
})

// ── wait: the bugs a review found ──────────────────────────────────────────

test("wait never hands over an app that was already running on the expected port", async () => {
  const old = await listen()
  const busy = old.address().port
  const before = td.ports()
  const fresh = await listen()
  const log = path.join(project({}), "server.log")
  fs.writeFileSync(log, `Port ${busy} is in use, trying another one...\n  ➜  Local:   http://localhost:${fresh.address().port}/\n`)
  try {
    const found = await td.wait({ port: busy, log, since: before, timeout: 5 })
    assert.equal(found.port, fresh.address().port)
    assert.equal(found.target, `127.0.0.1:${fresh.address().port}`)
    assert.match(found.busy, new RegExp(`${busy} was already in use`))
    fresh.close()
    const none = await td.wait({ port: busy, since: [...before, fresh.address()?.port].filter(Boolean), timeout: 1 })
    assert.equal(none.port, undefined)
    assert.match(none.busy, /already in use/)
  } finally {
    old.close()
    fresh.close()
  }
})

test("an app that listens on IPv6 loopback only is found, with a [::1] target for the tunnel", async (t) => {
  const server = http.createServer((_, res) => res.end("ok"))
  const ok = await new Promise((resolve) => server.once("error", () => resolve(false)).listen(0, "::1", () => resolve(true)))
  if (!ok) return t.skip("no IPv6 loopback on this machine")
  try {
    const port = server.address().port
    const found = await td.wait({ port, timeout: 5 })
    assert.equal(found.host, "::1")
    assert.equal(found.target, `[::1]:${port}`)
  } finally {
    server.close()
  }
})

test("Compose: any indentation, long port syntax, a host address, comments", () => {
  const four = "services:\n    db:\n        image: postgres\n        ports:\n            - 5432:5432\n    web:  # the app\n        build: .\n        ports:\n            - target: 80\n              published: \"8088\"\nvolumes:\n    data:\n"
  assert.deepEqual(td.composeServices(four), [{ name: "db", ports: [5432] }, { name: "web", ports: [8088] }])
  assert.equal(best(project({ "docker-compose.yml": four })).port, 8088)
  assert.deepEqual(td.composeServices("services:\n  ui:\n    ports:\n      - \"127.0.0.1:3005:3000\"\n      - \"9229\"\n")[0].ports, [3005])
})

// ── the tunnel: one profile per repository, never the person's own ─────────

const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), "bin")
function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "td-ot-"))
  const env = { AI_SDLC_PREVIEW_HOME: path.join(root, "home"), AI_SDLC_PREVIEW_OT: path.join(bin, "opentunnel"), AI_SDLC_PREVIEW_CURL: path.join(bin, "curl"), FAKE_OT_DIR: path.join(root, "ot") }
  fs.mkdirSync(env.FAKE_OT_DIR)
  const saved = {}
  for (const [k, v] of Object.entries(env)) (saved[k] = process.env[k]), (process.env[k] = v)
  delete process.env.HTTPS_PROXY
  delete process.env.https_proxy
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v)
  }
  const calls = () => fs.readFileSync(path.join(env.FAKE_OT_DIR, "calls.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l))
  const profileState = (p) => JSON.parse(fs.readFileSync(path.join(env.FAKE_OT_DIR, `${p}.json`), "utf8"))
  return { env, restore, calls, profileState, repo: project({ "package.json": { scripts: { dev: "vite" } } }) }
}

test("session names are valid OpenTunnel profiles, and two repos with one folder name stay apart", () => {
  const a = td.session(project({}))
  const b = td.session(path.join(project({}), "."))
  assert.match(a.profile, /^[a-z0-9-]+$/)
  assert.notEqual(a.profile, "default")
  assert.notEqual(a.name, b.name)
  assert.match(td.session(path.join(project({ "My App_2/x": "" }), "My App_2")).name, /^my-app-2-[0-9a-f]{6}$/)
})

test("up, a move to another port, and down: every call on the session's profile, the person's own tunnel untouched", async () => {
  const box = sandbox()
  try {
    execFileSync(box.env.AI_SDLC_PREVIEW_OT, ["route", "add", "9999"], { env: process.env }) // the person's own tunnel, default profile
    const first = await td.up({ dir: box.repo, to: 5173, ttl: "0" })
    assert.equal(first.ok, true)
    assert.match(first.url, /^https:\/\/[a-z0-9]{16}\.[a-z0-9]+\.opentunnel\.xyz$/)
    assert.equal(first.target, "127.0.0.1:5173")
    const moved = await td.up({ dir: box.repo, to: "[::1]:5174" })
    assert.notEqual(moved.route, first.route)
    assert.deepEqual(box.profileState(moved.profile).routes, { [moved.route]: "[::1]:5174" }, "the old route is removed")
    assert.equal(td.status({ dir: box.repo }).url, moved.url)

    const closed = await td.down({ dir: box.repo })
    assert.equal(closed.closed, true)
    assert.equal(closed.dead, true)
    assert.deepEqual(closed.removed, [moved.route])
    const own = box.calls().filter((c) => !c.includes("--profile") || c[c.indexOf("--profile") + 1] === "default")
    assert.equal(own.length, 1, "only the person's own setup call ran without the session's profile")
    assert.ok(box.calls().some((c) => c[0] === "delete" && c.includes("--yes")))
    assert.ok(box.calls().some((c) => c[0] === "down"))
    assert.deepEqual(Object.values(box.profileState("default").routes), ["9999"])
    assert.equal(box.profileState("default").service, "connected")
    assert.equal(td.status({ dir: box.repo }).open, false)
    const log = fs.readFileSync(path.join(box.env.AI_SDLC_PREVIEW_HOME, "log.jsonl"), "utf8")
    assert.match(log, /"event":"down".*"closed":true/)
  } finally {
    box.restore()
  }
})

test("down is not closed while the link still answers", async () => {
  const box = sandbox()
  try {
    await td.up({ dir: box.repo, to: 3000, ttl: "0" })
    process.env.FAKE_CURL_CODE = "200"
    const t0 = Date.now()
    const result = await td.down({ dir: box.repo, tries: 1 })
    assert.equal(result.dead, false)
    assert.equal(result.closed, false)
    assert.ok(Date.now() - t0 < 10_000)
  } finally {
    delete process.env.FAKE_CURL_CODE
    box.restore()
  }
})

test("a tunnel that will not come up says why, in words the person can act on", async () => {
  const box = sandbox()
  try {
    process.env.FAKE_OT_FAIL = "Error: proxy CONNECT to api.opentunnel.xyz:443 failed: 403 Forbidden"
    const r = await td.up({ dir: box.repo, to: 3000 })
    assert.equal(r.ok, false)
    assert.match(r.why, /allow opentunnel\.xyz, api\.opentunnel\.xyz and \*\.opentunnel\.xyz/)
    process.env.FAKE_OT_FAIL = "Error: invalid peer certificate: UnknownIssuer"
    assert.match((await td.up({ dir: box.repo, to: 3000 })).why, /CA bundle/)
    assert.equal(td.status({ dir: box.repo }).open, false)
  } finally {
    delete process.env.FAKE_OT_FAIL
    box.restore()
  }
})

test("the outside check names a dev server's host block, an unreachable app, and passes a 2xx", async () => {
  assert.deepEqual(td.judge({ status: 302, body: "" }), { ok: true, status: 302 })
  const vite = td.judge({ status: 403, body: 'Blocked request. This host ("x.y.opentunnel.xyz") is not allowed.' })
  assert.equal(vite.cause, "host check")
  assert.match(vite.fix, /__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=\.opentunnel\.xyz/)
  assert.equal(td.judge({ status: 400, body: "Invalid Host header" }).stack, "webpack")
  assert.equal(td.judge({ status: 400, body: "DisallowedHost at /" }).stack, "django")
  assert.match(td.judge({ status: 502, body: "" }, { target: "127.0.0.1:5173" }).fix, /127\.0\.0\.1:5173[\s\S]*\[::1\]/)
  const box = sandbox()
  try {
    await td.up({ dir: box.repo, to: 5173, ttl: "0" })
    process.env.FAKE_CURL_CODE = "403"
    process.env.FAKE_CURL_BODY = 'Blocked request. This host ("a.b.opentunnel.xyz") is not allowed.'
    const r = await td.check({ dir: box.repo, tries: 1 })
    assert.equal(r.ok, false)
    assert.equal(r.stack, "vite")
  } finally {
    delete process.env.FAKE_CURL_CODE
    delete process.env.FAKE_CURL_BODY
    box.restore()
  }
})

test("durations, and the watchdog closes an expired session on its own", async () => {
  assert.equal(td.duration("90m"), 90 * 60_000)
  assert.equal(td.duration("2"), 2 * 3600_000)
  assert.equal(td.duration("0"), 0)
  assert.throws(() => td.duration("soon"))
  const box = sandbox()
  process.env.AI_SDLC_PREVIEW_REAP_POLL_MS = "200"
  try {
    const r = await td.up({ dir: box.repo, to: 5173, ttl: "1s" })
    assert.ok(td.status({ dir: box.repo }).reaperAlive)
    const end = Date.now() + 15_000
    while (td.status({ dir: box.repo }).open && Date.now() < end) await new Promise((res) => setTimeout(res, 200))
    assert.equal(td.status({ dir: box.repo }).open, false, "the watchdog closed it")
    assert.deepEqual(box.profileState(r.profile).routes, {})
    assert.match(fs.readFileSync(path.join(box.env.AI_SDLC_PREVIEW_HOME, "log.jsonl"), "utf8"), /"why":"expired"/)
  } finally {
    delete process.env.AI_SDLC_PREVIEW_REAP_POLL_MS
    box.restore()
  }
})

test("--also adds a second link (an API) that survives the app's move, and down closes both", async () => {
  const box = sandbox()
  try {
    assert.equal((await td.up({ dir: box.repo, to: 8080, also: true })).ok, false, "needs the app's link first")
    await td.up({ dir: box.repo, to: 5173, ttl: "0" })
    const api = await td.up({ dir: box.repo, to: 8080, also: true })
    const moved = await td.up({ dir: box.repo, to: 5174 })
    assert.deepEqual(Object.values(box.profileState(moved.profile).routes).sort(), ["127.0.0.1:5174", "127.0.0.1:8080"])
    assert.equal(td.status({ dir: box.repo }).extra[0].url, api.url)
    const closed = await td.down({ dir: box.repo })
    assert.equal(closed.removed.length, 2)
    assert.equal(closed.closed, true)
  } finally {
    box.restore()
  }
})

// ── the app, started and stopped by the helper ─────────────────────────────

const serverCommand = (word) => `node -e "const s=require('http').createServer((q,r)=>r.end('${word}')).listen(0,'127.0.0.1',()=>console.log('  Local: http://localhost:'+s.address().port+'/'))"`

test("start runs the app in its own group, finds its port from the log; stop ends exactly it, not a look-alike", async () => {
  const box = sandbox()
  const twin = spawnTwin()
  try {
    const started = await td.start({ dir: box.repo, command: serverCommand("mine"), timeout: 10 })
    assert.equal(started.ok, true, JSON.stringify(started))
    assert.equal(started.from, "log")
    assert.ok((await td.answers(started.port))?.status)
    assert.match(fs.readFileSync(started.log, "utf8"), /Local:/)
    assert.ok(started.log.startsWith(box.env.AI_SDLC_PREVIEW_HOME))
    assert.equal((await td.start({ dir: box.repo, command: "true" })).ok, false, "one app per session")
    const stopped = await td.stop({ dir: box.repo })
    assert.equal(stopped.stopped, true)
    assert.equal(await td.answers(started.port, 500), undefined)
    assert.ok((await td.answers(twin.port))?.status, "the look-alike still runs")
  } finally {
    twin.kill()
    box.restore()
  }
})

test("down stops the app too, and a start that never answers comes back with the log's tail", async () => {
  const box = sandbox()
  try {
    const started = await td.start({ dir: box.repo, command: serverCommand("mine"), timeout: 10 })
    await td.up({ dir: box.repo, to: started.target, ttl: "0" })
    const closed = await td.down({ dir: box.repo })
    assert.equal(closed.appStopped, true)
    assert.equal(closed.closed, true)
    assert.equal(await td.answers(started.port, 500), undefined)
    const broken = await td.start({ dir: box.repo, command: "echo 'Error: Cannot find module vite'; sleep 30", timeout: 2 })
    assert.equal(broken.ok, false)
    assert.match(broken.tail, /Cannot find module vite/)
    await td.stop({ dir: box.repo })
  } finally {
    box.restore()
  }
})

function spawnTwin() {
  const child = spawn("node", ["-e", "const s=require('http').createServer((q,r)=>r.end('twin')).listen(0,'127.0.0.1',()=>console.log(s.address().port))"], { stdio: ["ignore", "pipe", "ignore"] })
  const twin = { kill: () => child.kill() }
  child.stdout.once("data", (d) => (twin.port = Number(String(d).trim())))
  execFileSync("sleep", ["0.5"])
  return twin
}

test("start refuses a port another app holds, and gives up as soon as the app exits", async () => {
  const box = sandbox()
  const other = await listen()
  try {
    const busy = await td.start({ dir: box.repo, port: other.address().port, command: serverCommand("mine") })
    assert.equal(busy.ok, false)
    assert.match(busy.busy, /already in use by another app[\s\S]*never stop the other one/)
    assert.equal(td.status({ dir: box.repo }).app, undefined, "nothing was started")
    const t0 = Date.now()
    const crashed = await td.start({ dir: box.repo, command: "echo 'Error: listen EADDRINUSE'; exit 1", timeout: 60 })
    assert.equal(crashed.ok, false)
    assert.match(crashed.error, /exited/)
    assert.match(crashed.tail, /EADDRINUSE/)
    assert.ok(Date.now() - t0 < 10_000, "no five-minute wait on a dead app")
  } finally {
    other.close()
    box.restore()
  }
})

test("up refuses a target that is not the app preview start found, and two ups at once leave one consistent link", async () => {
  const box = sandbox()
  try {
    const started = await td.start({ dir: box.repo, command: serverCommand("mine"), timeout: 10 })
    const wrong = await td.up({ dir: box.repo, to: 3000, ttl: "0" })
    assert.equal(wrong.ok, false)
    assert.match(wrong.error, new RegExp(`found the app on ${started.target.replace(/[[\]]/g, "\\$&")}`))
    const right = await td.up({ dir: box.repo, to: started.target, ttl: "0" })
    assert.equal(right.ok, true)
    assert.equal((await td.down({ dir: box.repo })).closed, true)
    // Two up commands at once, from two processes, for an app that was already running: the lock keeps them in turn.
    const env = { ...process.env, FAKE_OT_DELAY: "150" }
    const run = (port) => new Promise((resolve) => spawn("node", [cli, "up", String(port), "--ttl", "0", "--dir", box.repo], { env, stdio: ["ignore", "pipe", "ignore"] }).on("exit", resolve))
    await Promise.all([run(5173), run(5174)])
    const open = td.status({ dir: box.repo })
    const routes = box.profileState(open.profile).routes
    assert.deepEqual(Object.keys(routes), [open.route], "exactly the session's route is live")
    assert.equal(routes[open.route], open.target)
    assert.equal((await td.down({ dir: box.repo })).closed, true)
  } finally {
    box.restore()
  }
})

test("a self-hosted relay (OPENTUNNEL_API) works: the URL on its own domain is used", async () => {
  const box = sandbox()
  process.env.FAKE_OT_DOMAIN = "tunnel.example.eu"
  process.env.OPENTUNNEL_API = "https://api.tunnel.example.eu"
  try {
    const r = await td.up({ dir: box.repo, to: 5173, ttl: "0" })
    assert.equal(r.ok, true)
    assert.match(r.url, /^https:\/\/[a-z0-9]{16}\.[a-z0-9]+\.tunnel\.example\.eu$/)
    assert.equal((await td.down({ dir: box.repo })).closed, true)
  } finally {
    delete process.env.FAKE_OT_DOMAIN
    delete process.env.OPENTUNNEL_API
    box.restore()
  }
})

test("a site under a path: start keeps the path the app printed, up and check use it, and check takes one", async () => {
  assert.equal(td.pathInLog("    Server address: http://127.0.0.1:4000/blog/\n", 4000), "/blog/")
  assert.equal(td.pathInLog("  ➜  Local:   http://localhost:5173/app/", 5173), "/app/")
  assert.equal(td.pathInLog("  Local: http://localhost:5173/", 5173), undefined)
  assert.equal(td.pathInLog("http://localhost:3000/docs/ http://localhost:4000/", 4000), undefined, "another port's path is not this app's")
  assert.equal(td.withPath("https://r.t.opentunnel.xyz/", "blog/"), "https://r.t.opentunnel.xyz/blog/")
  const box = sandbox()
  const urls = path.join(box.env.FAKE_OT_DIR, "urls.log")
  process.env.FAKE_CURL_URLS = urls
  try {
    const cmd = `node -e "const s=require('http').createServer((q,r)=>r.end('x')).listen(0,'127.0.0.1',()=>console.log('    Server address: http://127.0.0.1:'+s.address().port+'/blog/'))"`
    const started = await td.start({ dir: box.repo, command: cmd, timeout: 10 })
    assert.equal(started.path, "/blog/", JSON.stringify(started))
    const up = await td.up({ dir: box.repo, to: started.target, ttl: "0" })
    assert.equal(up.open, `${up.url}/blog/`)
    process.env.FAKE_CURL_CODE = "200"
    const r = await td.check({ dir: box.repo, tries: 1 })
    assert.equal(r.ok, true)
    assert.equal(r.url, `${up.url}/blog/`)
    assert.equal(fs.readFileSync(urls, "utf8").trim().split("\n").at(-1), `${up.url}/blog/`)
    await td.check({ dir: box.repo, path: "/docs/", tries: 1 })
    assert.equal((await td.check({ dir: box.repo, tries: 1 })).url, `${up.url}/docs/`, "a path given once is kept")
    await td.down({ dir: box.repo, tries: 1 })
  } finally {
    delete process.env.FAKE_CURL_URLS
    delete process.env.FAKE_CURL_CODE
    box.restore()
  }
})

test("an app's own 401, 403 or 404 means the link works, with a note; a server error does not", async () => {
  const login = td.judge({ status: 401, body: '{"error":"unauthorized"}' })
  assert.equal(login.ok, true)
  assert.match(login.note, /login/)
  assert.equal(td.judge({ status: 403, body: "Forbidden" }).ok, true)
  const none = td.judge({ status: 404, body: '{"message":"Not Found"}' })
  assert.equal(none.ok, true)
  assert.match(none.note, /API[\s\S]*frontend[\s\S]*preview check \//)
  assert.equal(td.judge({ status: 500, body: "" }).ok, false)
  assert.equal(td.judge({ status: 403, body: 'Blocked request. This host ("a.b.opentunnel.xyz") is not allowed.' }).ok, false, "a host block is not the app's own 403")
  const box = sandbox()
  try {
    await td.up({ dir: box.repo, to: 5173, ttl: "0" })
    process.env.FAKE_CURL_CODE = "404"
    const r = await td.check({ dir: box.repo, tries: 1 })
    assert.equal(r.ok, true)
    assert.match(r.note, /404/)
  } finally {
    delete process.env.FAKE_CURL_CODE
    box.restore()
  }
})

test("the app's path from its log: an API's, Spring's context path; docs and health URLs are not the app", () => {
  assert.equal(td.pathInLog("Listening on http://localhost:3000/api", 3000), "/api")
  assert.equal(td.pathInLog("Tomcat started on port 8080 (http) with context path '/api'", 8080), "/api")
  assert.equal(td.pathInLog("Tomcat started on port 8080 (http) with context path ''", 8080), undefined)
  assert.equal(td.pathInLog("Swagger UI: http://localhost:3000/api-docs", 3000), undefined)
  assert.equal(td.pathInLog("Docs: http://localhost:8000/docs\nApp: http://localhost:8000/app/", 8000), "/app/")
  assert.equal(td.pathInLog("health on http://localhost:8000/healthz", 8000), undefined)
  assert.equal(td.pathInLog("see http://localhost:8080/actuator/health", 8080), undefined)
})
