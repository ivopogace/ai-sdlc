// Tests for ai-sdlc-pair's helper: detection on real project shapes, port
// discovery against real listening servers, and the OpenCode plugin.
// node --test pair/test/*.test.mjs
import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as pair from "../skills/ai-sdlc-pair/scripts/pair.mjs"
import plugin from "../hosts/opencode/index.js"
import rootPlugin, { loops } from "../../index.js"

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const cli = path.join(here, "skills/ai-sdlc-pair/scripts/pair.mjs")
function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pair-"))
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), typeof text === "string" ? text : JSON.stringify(text))
  }
  return dir
}
const best = (dir) => pair.detect(dir).candidates[0]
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
  assert.equal(pair.detect(dir).decided, true)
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
  const result = pair.detect(dir)
  assert.equal(result.decided, false)
  assert.deepEqual(result.candidates.map((c) => c.cwd).sort(), ["frontend", "platform"])
})

test("an empty folder or one without a port is never decided", () => {
  assert.deepEqual(pair.detect(project({ "README.md": "hi" })), { decided: false, candidates: [] })
  assert.equal(pair.detect(project({ "Cargo.toml": "" })).decided, false)
})

test("ports in a command line and in a server log", () => {
  assert.equal(pair.portIn("vite --port 3001"), 3001)
  assert.equal(pair.portIn("serve -p 8000"), 8000)
  assert.equal(pair.portIn("vite"), undefined)
  assert.deepEqual(pair.portsInLog("  ➜  Local:   http://localhost:5174/\n  ➜  Network: use --host\n"), [5174])
  assert.deepEqual(pair.portsInLog("Tomcat started on port 8085 (http)"), [8085])
})

test("ports() sees a real listener, and wait finds it as a new one", async () => {
  const before = pair.ports()
  const server = await listen()
  const port = server.address().port
  try {
    assert.ok(pair.ports().includes(port))
    const found = await pair.wait({ since: before, timeout: 5 })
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
    assert.equal((await pair.wait({ log, timeout: 5 })).from, "log")
  } finally {
    server.close()
  }
  const none = await pair.wait({ port: 1, timeout: 1 })
  assert.equal(none.port, undefined)
  assert.match(none.error, /nothing answered/)
})

test("ca(): the proxy's bundle only when a proxy is set", () => {
  const bundle = path.join(project({ "ca.pem": "x" }), "ca.pem")
  assert.equal(pair.ca({ HTTPS_PROXY: "http://proxy:3128", NODE_EXTRA_CA_CERTS: bundle }), bundle)
  assert.equal(pair.ca({ NODE_EXTRA_CA_CERTS: bundle }), undefined)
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
  assert.equal(added.skills[0].id, "ai-sdlc-pair")
  assert.match(added.skills[0].description, /public link/)
  assert.equal(added.commands[0].name, "ai-sdlc-pair")
  await added.commands[0].execute({ sessionID: "s", prompt: { text: "3000" } })
  assert.match(prompts[0].text, /ai-sdlc-pair[\s\S]*3000/)
  assert.equal(loops.pair, plugin)
  assert.equal(typeof rootPlugin.setup, "function")
})
