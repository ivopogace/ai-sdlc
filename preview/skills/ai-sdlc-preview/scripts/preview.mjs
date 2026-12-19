#!/usr/bin/env node
// ai-sdlc-preview's helper: finds how a project starts and on which port, lists
// the ports listening on this machine, and waits for the app to answer.
//   preview.mjs detect [dir]                    candidates, best first, as JSON
//   preview.mjs ports                           listening TCP ports, as JSON
//   preview.mjs wait [--port N] [--log FILE] [--since PORTS] [--timeout S]
//                                            the first port that answers HTTP
//   preview.mjs start [--port N] [--cwd D] -- <command>
//                                            start the app in the background, log in the helper's folder, wait for it
//   preview.mjs stop                            stop exactly that app and its children
//   preview.mjs up <port|host:port> [--ttl 4h] [--also]
//                                            a public link on this session's own tunnel (--also: a second one, for an API)
//   preview.mjs check [/path]                   the link from outside, with the cause when it fails
//                                            (at the path the app printed, or the one given: a site under /blog/)
//   preview.mjs down                            stop the app, close the routes, the service and the tunnel; prove the link is dead
//   preview.mjs status                          the open session, if any
//   preview.mjs home                            the helper's folder, for the findings and notes
//   preview.mjs ca                              the CA bundle a TLS-inspecting proxy needs, if any
import fs from "node:fs"
import path from "node:path"
import http from "node:http"
import os from "node:os"
import { createHash } from "node:crypto"
import { execFileSync, spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

const read = (file) => {
  try {
    return fs.readFileSync(file, "utf8")
  } catch {
    return undefined
  }
}
const exists = (file) => fs.existsSync(file)
const json = (file) => {
  const text = read(file)
  if (text === undefined) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// A port named in a command line: --port 4000, --port=4000, -p 4000, PORT=4000, :4000 after a host.
export function portIn(command) {
  if (!command) return undefined
  const patterns = [/--port[= ](\d{2,5})\b/, /(?:^|\s)-p[= ]?(\d{2,5})\b/, /\bPORT=(\d{2,5})\b/, /\b(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b/]
  for (const re of patterns) {
    const m = command.match(re)
    if (m) return Number(m[1])
  }
  return undefined
}

function envPort(dir) {
  for (const name of [".env.local", ".env.development", ".env"]) {
    const m = read(path.join(dir, name))?.match(/^\s*PORT\s*=\s*["']?(\d{2,5})/m)
    if (m) return { port: Number(m[1]), evidence: `PORT in ${name}` }
  }
  return undefined
}

function packageManager(dir) {
  if (exists(path.join(dir, "pnpm-lock.yaml"))) return "pnpm"
  if (exists(path.join(dir, "yarn.lock"))) return "yarn"
  if (exists(path.join(dir, "bun.lockb")) || exists(path.join(dir, "bun.lock"))) return "bun"
  return "npm"
}

// Default dev ports, most specific first. `hostCheck` names what a framework needs to accept a tunnel's Host header.
const NODE_FRAMEWORKS = [
  { dep: "@angular/core", name: "Angular", port: 4200, hostCheck: "angular" },
  { dep: "next", name: "Next.js", port: 3000, hostCheck: "next" },
  { dep: "nuxt", name: "Nuxt", port: 3000, hostCheck: "vite" },
  { dep: "@sveltejs/kit", name: "SvelteKit", port: 5173, hostCheck: "vite" },
  { dep: "astro", name: "Astro", port: 4321, hostCheck: "vite" },
  { dep: "@remix-run/dev", name: "Remix", port: 5173, hostCheck: "vite" },
  { dep: "gatsby", name: "Gatsby", port: 8000 },
  { dep: "react-scripts", name: "Create React App", port: 3000, hostCheck: "webpack" },
  { dep: "@vue/cli-service", name: "Vue CLI", port: 8080, hostCheck: "webpack" },
  { dep: "vite", name: "Vite", port: 5173, hostCheck: "vite" },
  { dep: "parcel", name: "Parcel", port: 1234 },
  { dep: "webpack-dev-server", name: "webpack-dev-server", port: 8080, hostCheck: "webpack" },
  { dep: "@nestjs/core", name: "NestJS", port: 3000 },
  { dep: "express", name: "Express", port: 3000 },
  { dep: "fastify", name: "Fastify", port: 3000 },
  { dep: "hono", name: "Hono", port: 3000 },
]

function node(dir) {
  const pkg = json(path.join(dir, "package.json"))
  if (!pkg) return []
  const scripts = pkg.scripts ?? {}
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  const framework = NODE_FRAMEWORKS.find((f) => deps[f.dep])
  const pm = packageManager(dir)
  const out = []
  for (const script of ["dev", "start", "serve", "develop"]) {
    const body = scripts[script]
    if (!body) continue
    const named = portIn(body)
    const env = envPort(dir)
    const port = named ?? env?.port ?? framework?.port
    const run = pm === "npm" && script === "start" ? "npm start" : `${pm} run ${script}`
    out.push({
      how: framework ? `${framework.name} (${script} script)` : `package.json ${script} script`,
      command: run,
      install: `${pm} install`,
      port,
      portFrom: named ? `the ${script} script` : env ? env.evidence : framework ? `${framework.name}'s default` : undefined,
      hostCheck: framework?.hostCheck,
      confidence: script === "dev" || script === "start" ? (port ? "high" : "medium") : "medium",
      evidence: `package.json scripts.${script}: ${body}`,
    })
  }
  return out
}

// Compose: the first service that publishes a port; web-like names first.
// Any indentation, short ("8080:80", "127.0.0.1:8080:80") and long (published: 8080) port syntax.
export function composeServices(text) {
  const services = []
  let indent // the services' own indentation, learned from the first one
  let current
  let portsIndent // indentation of the current ports: key, while inside it
  let inServices = false
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, "")
    if (!line.trim() || /^\s*#/.test(line)) continue
    const depth = line.match(/^ */)[0].length
    if (depth === 0) {
      inServices = /^services:\s*$/.test(line)
      current = undefined
      continue
    }
    if (!inServices) continue
    indent ??= depth
    if (depth === indent) {
      const svc = line.match(/^\s*([\w.-]+):\s*$/)
      current = svc ? { name: svc[1], ports: [] } : undefined
      if (current) services.push(current)
      portsIndent = undefined
      continue
    }
    if (!current) continue
    if (portsIndent !== undefined && depth <= portsIndent) portsIndent = undefined
    if (/^\s*ports:\s*$/.test(line)) {
      portsIndent = depth
      continue
    }
    if (portsIndent === undefined) continue
    const short = line.match(/^\s*-\s*["']?(?:[\d.]+:|\[[\da-f:]+\]:)?(\d{2,5})(?:-\d+)?:(\d{2,5})/i)
    const long = line.match(/^\s*(?:-\s*)?published:\s*["']?(\d{2,5})/)
    if (short) current.ports.push(Number(short[1]))
    else if (long) current.ports.push(Number(long[1]))
  }
  return services
}

function compose(dir) {
  const file = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"].find((f) => exists(path.join(dir, f)))
  if (!file) return []
  const services = composeServices(read(path.join(dir, file)))
  const webby = /^(web|app|frontend|front|site|ui|nginx|proxy|gateway|server|api)$/
  const published = services.filter((s) => s.ports.length)
  published.sort((a, b) => Number(webby.test(b.name)) - Number(webby.test(a.name)))
  const pick = published[0]
  if (!pick) return []
  return [{
    how: `Docker Compose (service ${pick.name})`,
    command: "docker compose up -d --build",
    stop: "docker compose down",
    port: pick.ports[0],
    portFrom: `${file}, service ${pick.name}`,
    confidence: published.length === 1 ? "high" : "medium",
    evidence: `${file}: ${published.map((s) => `${s.name} on ${s.ports.join(", ")}`).join("; ")}`,
  }]
}

function procfile(dir) {
  const m = read(path.join(dir, "Procfile"))?.match(/^web:\s*(.+)$/m)
  if (!m) return []
  return [{
    how: "Procfile web process",
    command: `PORT=5000 ${m[1].trim()}`,
    port: portIn(m[1]) ?? 5000,
    portFrom: portIn(m[1]) ? "the Procfile" : "PORT set to 5000 for the run",
    confidence: "medium",
    evidence: `Procfile web: ${m[1].trim()}`,
  }]
}

function springPort(dir) {
  for (const f of ["src/main/resources/application.properties", "src/main/resources/application.yml", "src/main/resources/application.yaml"]) {
    const text = read(path.join(dir, f))
    const m = text?.match(/^server\.port\s*[=:]\s*\$?\{?(?:PORT:)?(\d{2,5})/m) ?? text?.match(/^server:\s*\n\s+port:\s*\$?\{?(?:PORT:)?(\d{2,5})/m)
    if (m) return { port: Number(m[1]), portFrom: f }
  }
  return { port: 8080, portFrom: "Spring Boot's default" }
}

function jvm(dir) {
  const gradle = ["build.gradle.kts", "build.gradle"].map((f) => read(path.join(dir, f))).find(Boolean)
  const pom = read(path.join(dir, "pom.xml"))
  const out = []
  const wrapper = (unix, fallback) => (exists(path.join(dir, unix)) ? `./${unix}` : fallback)
  if (gradle?.includes("org.springframework.boot")) out.push({ how: "Spring Boot (Gradle)", command: `${wrapper("gradlew", "gradle")} bootRun`, ...springPort(dir), confidence: "high", evidence: "the Spring Boot Gradle plugin" })
  else if (pom?.includes("spring-boot")) out.push({ how: "Spring Boot (Maven)", command: `${wrapper("mvnw", "mvn")} spring-boot:run`, ...springPort(dir), confidence: "high", evidence: "spring-boot in pom.xml" })
  else if ((gradle ?? pom)?.includes("quarkus")) out.push({ how: "Quarkus", command: gradle ? `${wrapper("gradlew", "gradle")} quarkusDev` : `${wrapper("mvnw", "mvn")} quarkus:dev`, port: 8080, portFrom: "Quarkus's default", confidence: "high", evidence: "quarkus in the build" })
  else if ((gradle ?? pom)?.includes("micronaut")) out.push({ how: "Micronaut", command: gradle ? `${wrapper("gradlew", "gradle")} run` : `${wrapper("mvnw", "mvn")} mn:run`, port: 8080, portFrom: "Micronaut's default", confidence: "high", evidence: "micronaut in the build" })
  else if (gradle?.match(/\bapplication\b/)) out.push({ how: "Gradle application", command: `${wrapper("gradlew", "gradle")} run`, port: undefined, confidence: "low", evidence: "the Gradle application plugin" })
  return out
}

function python(dir) {
  const deps = [read(path.join(dir, "requirements.txt")), read(path.join(dir, "pyproject.toml")), read(path.join(dir, "Pipfile"))].filter(Boolean).join("\n").toLowerCase()
  if (exists(path.join(dir, "manage.py"))) return [{ how: "Django", command: "python manage.py runserver 127.0.0.1:8000", port: 8000, portFrom: "the command", hostCheck: "django", confidence: "high", evidence: "manage.py" }]
  if (/\bfastapi\b|\buvicorn\b/.test(deps)) {
    const main = ["main.py", "app/main.py", "app.py", "src/main.py"].find((f) => read(path.join(dir, f))?.includes("FastAPI("))
    const mod = main?.replace(/\.py$/, "").replaceAll("/", ".")
    return [{ how: "FastAPI", command: mod ? `uvicorn ${mod}:app --port 8000` : undefined, port: 8000, portFrom: "the command", confidence: mod ? "high" : "low", evidence: main ? `FastAPI() in ${main}` : "fastapi in the dependencies" }]
  }
  if (/\bflask\b/.test(deps)) return [{ how: "Flask", command: "flask run --port 5000", port: 5000, portFrom: "the command", confidence: "medium", evidence: "flask in the dependencies" }]
  return []
}

function others(dir) {
  const out = []
  const gemfile = read(path.join(dir, "Gemfile"))
  if (gemfile?.match(/gem ["']rails["']/)) out.push({ how: "Rails", command: exists(path.join(dir, "bin/dev")) ? "bin/dev" : "bin/rails server -p 3000", port: 3000, portFrom: "Rails's default", hostCheck: "rails", confidence: "high", evidence: "rails in the Gemfile" })
  if (exists(path.join(dir, "artisan"))) out.push({ how: "Laravel", command: "php artisan serve --port=8000", port: 8000, portFrom: "the command", confidence: "high", evidence: "artisan" })
  if (exists(path.join(dir, "go.mod"))) {
    const src = ["main.go", "cmd/server/main.go", "server.go"].map((f) => read(path.join(dir, f))).find(Boolean)
    const p = src?.match(/["']:(\d{2,5})["']/)
    out.push({ how: "Go", command: "go run .", port: p ? Number(p[1]) : undefined, portFrom: p ? "a listen address in the source" : undefined, confidence: p ? "medium" : "low", evidence: "go.mod" })
  }
  if (exists(path.join(dir, "Cargo.toml"))) out.push({ how: "Rust", command: "cargo run", port: undefined, confidence: "low", evidence: "Cargo.toml" })
  const launch = json(path.join(dir, "Properties/launchSettings.json"))
  if (launch) {
    const url = Object.values(launch.profiles ?? {}).map((p) => p.applicationUrl).find(Boolean)
    const p = url?.match(/http:\/\/[^;:]+:(\d+)/)
    out.push({ how: ".NET", command: "dotnet run", port: p ? Number(p[1]) : 5000, portFrom: p ? "launchSettings.json" : ".NET's default", confidence: "high", evidence: "Properties/launchSettings.json" })
  }
  const make = read(path.join(dir, "Makefile")) ?? read(path.join(dir, "justfile"))
  const target = make?.match(/^(dev|run|serve|start|up):/m)?.[1]
  if (target) out.push({ how: `${exists(path.join(dir, "Makefile")) ? "make" : "just"} ${target}`, command: `${exists(path.join(dir, "Makefile")) ? "make" : "just"} ${target}`, port: undefined, confidence: "low", evidence: `a ${target} target` })
  if (!out.length && exists(path.join(dir, "index.html"))) out.push({ how: "Static site", command: "python3 -m http.server 8000 --bind 127.0.0.1", port: 8000, portFrom: "the command", confidence: "medium", evidence: "index.html" })
  return out
}

const RANK = { high: 0, medium: 1, low: 2 }
const SUBDIRS = ["frontend", "web", "app", "client", "server", "backend", "api", "platform", "site", "apps/web"]

// Every way the project might start, best first. Monorepo folders are looked at too, one level deep.
export function detect(dir) {
  const scan = (d, prefix) => [compose, procfile, node, jvm, python, others].flatMap((fn) => fn(d)).map((c) => ({ ...c, cwd: prefix }))
  let all = scan(dir, ".")
  for (const sub of SUBDIRS) if (exists(path.join(dir, sub))) all = all.concat(scan(path.join(dir, sub), sub).map((c) => ({ ...c, confidence: c.confidence === "high" ? "medium" : c.confidence })))
  all.sort((a, b) => RANK[a.confidence] - RANK[b.confidence])
  const best = all[0]
  const decided = best && best.confidence === "high" && best.command && best.port && !(all[1] && all[1].confidence === "high" && all[1].cwd === best.cwd && all[1].how.split(" ")[0] !== best.how.split(" ")[0])
  return { decided: Boolean(decided), candidates: all }
}

// Listening TCP ports: /proc on Linux, lsof on macOS, netstat elsewhere.
export function ports() {
  const found = new Set()
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    const text = read(f)
    if (!text) continue
    for (const line of text.split("\n").slice(1)) {
      const cols = line.trim().split(/\s+/)
      if (cols[3] === "0A") found.add(parseInt(cols[1].split(":").pop(), 16))
    }
  }
  if (!found.size) {
    const tries = [["lsof", ["-nP", "-iTCP", "-sTCP:LISTEN"]], ["netstat", ["-an"]]]
    for (const [cmd, args] of tries) {
      try {
        const out = execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
        for (const line of out.split("\n")) {
          if (!/LISTEN/i.test(line)) continue
          const m = line.match(/[.:](\d{2,5})\s+(?:\(LISTEN\)|\S+\s+LISTEN|.*LISTENING)/i) ?? line.match(/[.:](\d{2,5})\s/)
          if (m) found.add(Number(m[1]))
        }
        if (found.size) break
      } catch {}
    }
  }
  return [...found].sort((a, b) => a - b)
}

// URLs a dev server prints when it is ready: "Local: http://localhost:5173/".
export function portsInLog(text) {
  const out = []
  for (const m of (text ?? "").matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})/g)) if (!out.includes(Number(m[1]))) out.push(Number(m[1]))
  for (const m of (text ?? "").matchAll(/(?:listening|started|running|serving)[^\n]*?\bport[: ]+(\d{2,5})/gi)) if (!out.includes(Number(m[1]))) out.push(Number(m[1]))
  return out
}

// The HTTP status a local port answers with, on IPv4 or IPv6 loopback.
// The path the app printed with its local URL, when it is served under one:
// "Server address: http://127.0.0.1:4000/blog/" (Jekyll), Vite's base, Angular's baseHref.
// A docs or health URL in the log ("Swagger: http://localhost:3000/api-docs")
// is not where the app lives, and a context path may be logged without a URL
// (Spring Boot: "Tomcat started on port 8080 (http) with context path '/api'").
const NOT_THE_APP = /^\/(?:[^/]*[-_])?(?:docs?|swagger[^/]*|openapi[^/]*|redoc|api-docs|graphiql|playground|health[^/]*|metrics|actuator)(?:\/|$|[.?#])/i
export function pathInLog(text, port) {
  for (const m of (text ?? "").matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})(\/[^\s"'<>]*)?/g)) {
    const at = m[2]?.replace(/[.,;)]+$/, "")
    if ((!port || Number(m[1]) === port) && at && at !== "/" && !NOT_THE_APP.test(at)) return at
  }
  const ctx = (text ?? "").match(/context[ -]path[^'"\n]*['"](\/[^'"\s]+)['"]/i)?.[1]
  return ctx && ctx !== "/" ? ctx : undefined
}
export const withPath = (url, p) => (p ? url.replace(/\/+$/, "") + (p.startsWith("/") ? p : `/${p}`) : url)

// A dev server that printed "localhost" may listen on ::1 only (Node on macOS).
const LOOPBACK = ["127.0.0.1", "::1"]
function answersOn(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get({ host, port, path: "/", timeout: timeoutMs, headers: { "user-agent": "ai-sdlc-preview" } }, (res) => {
      res.resume()
      resolve(res.statusCode)
    })
    req.on("timeout", () => req.destroy())
    req.on("error", () => resolve(undefined))
  })
}
export async function answers(port, timeoutMs = 2000) {
  for (const host of LOOPBACK) {
    const status = await answersOn(host, port, timeoutMs)
    if (status) return { status, host }
  }
  return undefined
}
// What the tunnel's route must point at: host:port as OpenTunnel takes it.
export const target = (host, port) => (host === "::1" ? `[::1]:${port}` : `127.0.0.1:${port}`)

// Wait for the app: the expected port, then ports its log names, then any port that started listening since `since`.
// A port that was already listening before the start is someone else's app: it is skipped, even when it is the expected one.
export async function wait({ port, log, since, timeout = 300, while: running } = {}) {
  const end = Date.now() + timeout * 1000
  const before = new Set(since ?? [])
  const busy = port && before.has(port) ? port : undefined
  while (Date.now() < end) {
    const fromLog = log ? portsInLog(read(log)) : []
    const fresh = since ? ports().filter((p) => !before.has(p)) : []
    const order = [...new Set([port, ...fromLog, ...fresh].filter((p) => p && !before.has(p)))]
    for (const p of order) {
      const found = await answers(p)
      if (found) return { port: p, status: found.status, host: found.host, target: target(found.host, p), from: p === port ? "expected" : fromLog.includes(p) ? "log" : "new listener", ...(busy && { busy: `${busy} was already in use before the start, so it is another app` }) }
    }
    if (running && !running()) return { port: undefined, error: "the app exited before it answered: read the log" }
    await new Promise((r) => setTimeout(r, 1000))
  }
  return { port: undefined, error: `nothing answered HTTP within ${timeout}s`, ...(busy && { busy: `${busy} was already in use before the start: stop that app or start this one on another port` }) }
}

// The extra CA a TLS-inspecting proxy needs, for opentunnel --ca-cert.
export function ca(env = process.env) {
  if (!env.HTTPS_PROXY && !env.https_proxy) return undefined
  for (const v of ["OPENTUNNEL_CA_CERT", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE"]) if (env[v] && exists(env[v])) return env[v]
  return undefined
}

// ── The tunnel, owned by this session ──────────────────────────────────────
// Every OpenTunnel call goes through here with the session's own profile, so a
// tunnel the person already runs (the "default" profile) is never touched, and
// two repositories previewing at once never share or close each other's.

export const home = (env = process.env) => env.AI_SDLC_PREVIEW_HOME || path.join(os.homedir(), ".ai-sdlc-preview")
const OT_VERSION = "0.7"

// The session's name: the repository's folder name plus a short hash of its path (two repos called "app" stay apart).
export function session(dir = ".") {
  let top = path.resolve(dir)
  try {
    top = execFileSync("git", ["-C", top, "rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || top
  } catch {}
  const slug = path.basename(top).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "app"
  const hash = createHash("sha256").update(top).digest("hex").slice(0, 6)
  const name = `${slug}-${hash}`
  return { name, profile: `ai-sdlc-preview-${name}`, dir: top, file: path.join(home(), `${name}.json`) }
}
const load = (s) => json(s.file)
const save = (s, data) => {
  fs.mkdirSync(path.dirname(s.file), { recursive: true })
  fs.writeFileSync(s.file, JSON.stringify(data, null, 2) + "\n")
}
function journal(event, data) {
  fs.mkdirSync(home(), { recursive: true })
  fs.appendFileSync(path.join(home(), "log.jsonl"), JSON.stringify({ at: new Date().toISOString(), event, ...data }) + "\n")
}

// The OpenTunnel CLI: AI_SDLC_PREVIEW_OT if set, else installed on first use into ~/.ai-sdlc-preview/cli, never the project.
export function cli(env = process.env) {
  if (env.AI_SDLC_PREVIEW_OT) return env.AI_SDLC_PREVIEW_OT
  const bin = path.join(home(env), "cli", "node_modules", ".bin", process.platform === "win32" ? "opentunnel.cmd" : "opentunnel")
  if (!exists(bin)) execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["install", "--silent", "--no-audit", "--no-fund", "--prefix", path.join(home(env), "cli"), `opentunnel@${OT_VERSION}`], { stdio: ["ignore", "ignore", "inherit"] })
  return bin
}
function ot(profile, args, timeout = 240_000) {
  const extra = ca()
  try {
    const out = execFileSync(cli(), [...args, "--profile", profile, ...(extra ? ["--ca-cert", extra] : [])], { encoding: "utf8", timeout, stdio: ["ignore", "pipe", "pipe"] })
    return { ok: true, out }
  } catch (error) {
    return { ok: false, out: `${error.stdout ?? ""}${error.stderr ?? ""}` || String(error.message) }
  }
}
export const routesIn = (text) => [...(text ?? "").matchAll(/^\s*([a-z0-9-]+)(?:\.[^\s]+)?\s+→\s+(\S+)/gm)].map((m) => ({ route: m[1], target: m[2] }))

// What went wrong when the tunnel would not come up, in words the person can act on.
export function tunnelTrouble(out) {
  if (/403|CONNECT|tunnel.*refused|proxy/i.test(out) && !/certificate/i.test(out)) return "the network blocks OpenTunnel: allow opentunnel.xyz, api.opentunnel.xyz and *.opentunnel.xyz outbound (in a sandbox, its network setting); do not look for a way round it"
  if (/certificate|UnknownIssuer|self[- ]signed|tls/i.test(out)) return "a TLS-inspecting proxy: set NODE_EXTRA_CA_CERTS or OPENTUNNEL_CA_CERT to its CA bundle (preview ca finds it when a proxy is set); never turn verification off"
  return undefined
}

// A duration: "4h", "90m", "45s", a bare number of hours, or 0 for none.
export function duration(text) {
  if (text === undefined) return 4 * 3600_000
  const m = String(text).match(/^(\d+(?:\.\d+)?)\s*([hms]?)$/)
  if (!m) throw new Error(`not a duration: ${text}`)
  return Number(m[1]) * { h: 3600_000, m: 60_000, s: 1000, "": 3600_000 }[m[2]]
}
const alive = (pid) => {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

// Put the app on a public link: a random route on this session's own tunnel. Run again when the app moved: the old route goes.
async function upUnlocked({ dir = ".", to, ttl, also = false } = {}) {
  if (!to) throw new Error("up needs the app's port or host:port (preview wait prints it as target)")
  const s = session(dir)
  const want = /^\d+$/.test(String(to)) ? `127.0.0.1:${to}` : String(to)
  const app = load(s)?.app
  const wantPort = Number(want.split(":").pop())
  if (app && !also && app.port !== wantPort)
    return { ok: false, error: app.port ? `preview start found the app on ${app.target}, not ${want}: use that target` : "preview start has not found the app answering yet: fix the start first (its log), then preview up the target it prints" }
  const add = ot(s.profile, ["route", "add", want])
  const url = add.out.match(/https:\/\/[a-z0-9-]+\.[a-z0-9.-]+[a-z]/)?.[0] // opentunnel.xyz, or a self-hosted relay's domain (OPENTUNNEL_API)
  if (!add.ok || !url) {
    journal("up-failed", { session: s.name, target: want })
    return { ok: false, error: add.out.trim().split("\n").slice(-3).join("\n"), why: tunnelTrouble(add.out) }
  }
  const route = new URL(url).hostname.split(".")[0]
  const before = load(s) ?? {}
  if (also) {
    if (!before.url) return { ok: false, error: "--also adds a second link to an open session: run preview up for the app first" }
    const extra = [...(before.extra ?? []).filter((e) => e.route !== route), { route, target: want, url }]
    save(s, { ...before, extra })
    journal("up", { session: s.name, url, target: want, also: true })
    return { ok: true, url, route, target: want, profile: s.profile, also: true }
  }
  const keep = new Set([route, ...(before.extra ?? []).map((e) => e.route)])
  for (const old of routesIn(ot(s.profile, ["route", "list"]).out)) if (!keep.has(old.route)) ot(s.profile, ["route", "remove", old.route])
  const life = duration(ttl ?? before.ttl)
  const data = { ...before, name: s.name, profile: s.profile, dir: s.dir, url, route, target: want, started: before.started ?? new Date().toISOString(), ttl: ttl ?? before.ttl ?? "4h", expires: life ? new Date(Date.now() + life).toISOString() : undefined }
  if (life && !alive(before.reaper)) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "reap", s.dir], { detached: true, stdio: "ignore", env: process.env })
    child.unref()
    data.reaper = child.pid
  }
  save(s, data)
  journal("up", { session: s.name, url, target: want, expires: data.expires })
  const at = data.path ?? data.app?.path
  return { ok: true, url, ...(at && { open: withPath(url, at) }), route, target: want, profile: s.profile, expires: data.expires, file: s.file }
}

// Status and the start of the body the public URL answers with, from outside (through the proxy, if there is one).
function fetchOutside(url) {
  const body = path.join(os.tmpdir(), `ai-sdlc-preview-${process.pid}-${Date.now()}.body`)
  try {
    const code = execFileSync(process.env.AI_SDLC_PREVIEW_CURL || "curl", ["-sS", "-m", "10", "-o", body, "-w", "%{http_code}", url], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    return { status: Number(code), body: (read(body) ?? "").slice(0, 2000) }
  } catch (error) {
    return { status: Number(error.stdout) || 0, body: (read(body) ?? "").slice(0, 2000) }
  } finally {
    fs.rmSync(body, { force: true })
  }
}

// A dev server's refusal of an unknown Host header, by its own wording.
const HOST_BLOCKS = [
  [/Blocked request\. This host .* is not allowed/i, "vite", "set __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.opentunnel.xyz in the app's environment and restart it"],
  [/Invalid Host header/i, "webpack", "start it with --allowed-hosts .opentunnel.xyz (Angular: ng serve --allowed-hosts .opentunnel.xyz), or serve a build"],
  [/DisallowedHost|ALLOWED_HOSTS/, "django", "add .opentunnel.xyz to ALLOWED_HOSTS and https://*.opentunnel.xyz to CSRF_TRUSTED_ORIGINS"],
  [/Blocked hosts?:/i, "rails", 'add config.hosts << ".opentunnel.xyz" to config/environments/development.rb (temporary, reverted at the end)'],
]
// ok means the link reaches the app. A 401, 403 or 404 from the app itself
// (an API's base path, a page behind sign-in) still proves that, so it passes
// with a note saying what the app answered; a dev server's host block, a 5xx
// and an unreachable app do not.
export function judge({ status, body }, s) {
  if (status >= 200 && status < 400) return { ok: true, status }
  for (const [re, stack, fix] of HOST_BLOCKS) if (re.test(body)) return { ok: false, status, cause: "host check", stack, fix }
  if (!status || status === 502 || status === 503 || status === 504)
    return { ok: false, status, cause: "the tunnel cannot reach the app", fix: `check the app answers on ${s?.target ?? "its port"} (preview wait prints the target to use, [::1]:<port> for an app that listens on IPv6 only), then run preview up with it` }
  if (status === 401 || status === 403) return { ok: true, status, note: `the link reaches the app; it asks for a login here (${status}), so hand over a test login` }
  if (status === 404) return { ok: true, status, note: "the link reaches the app; it has no page here (404). An API has none: open its frontend. A site served under a path: preview check /that-path/" }
  return { ok: false, status, cause: "the app answered with an error", fix: "read the app's log" }
}

// The outside check: the public URL, not localhost. A new tunnel's certificate and route can take a little while, so a dead link is retried.
// The path is the one given (and kept for the next check), else the one the app printed at start.
export async function check({ dir = ".", url, path: at, tries = 4 } = {}) {
  const f = session(dir)
  const s = load(f)
  url ??= s?.url
  if (!url) return { ok: false, error: "no session: run preview up first" }
  if (at) save(f, { ...s, path: at.startsWith("/") ? at : `/${at}` })
  at = at ?? s?.path ?? s?.app?.path
  const link = withPath(url, at)
  let verdict
  for (let i = 0; i < tries; i++) {
    verdict = judge(fetchOutside(link), s)
    if (verdict.ok || verdict.cause !== "the tunnel cannot reach the app" || i === tries - 1) break
    await new Promise((r) => setTimeout(r, 5000))
  }
  journal("check", { session: s?.name, url: link, ...verdict })
  return { url: link, ...verdict }
}

// Close everything this session opened: every route, the service and its start at login, and the tunnel itself; then prove the URL is dead.
async function downUnlocked({ dir = ".", why = "asked", tries = 6 } = {}) {
  const s = session(dir)
  const app = await stopUnlocked({ dir })
  const data = load(s) ?? {}
  const removed = routesIn(ot(s.profile, ["route", "list"]).out).map((r) => (ot(s.profile, ["route", "remove", r.route]), r.route))
  const stopped = ot(s.profile, ["down"])
  const deleted = ot(s.profile, ["delete", "--yes"])
  if (data.reaper && data.reaper !== process.pid && alive(data.reaper)) process.kill(data.reaper)
  const status = ot(s.profile, ["status"]).out
  const leftovers = routesIn(status).map((r) => r.route)
  const service = /Service:\s*(\w+)/.exec(status)?.[1]
  let dead = true
  if (data.url) {
    dead = false
    for (let i = 0; i < tries && !dead; i++) {
      const { status: code } = fetchOutside(data.url)
      dead = !code || code >= 500
      if (!dead && i < tries - 1) await new Promise((r) => setTimeout(r, 5000))
    }
  }
  fs.rmSync(s.file, { force: true })
  const closed = dead && !leftovers.length && service !== "connected" && app.stopped
  journal("down", { session: s.name, why, url: data.url, removed, dead, leftovers, service, appStopped: app.stopped, closed })
  return { closed, url: data.url, removed, service, leftovers, dead, appStopped: app.stopped, ...(stopped.ok && deleted.ok ? {} : { note: [stopped, deleted].filter((r) => !r.ok).map((r) => r.out.trim()).join("\n") }) }
}

// ── The app, started by the helper ─────────────────────────────────────────
// Started in its own process group with its log in the helper's folder, so
// `stop` (and `down`, and the watchdog) end exactly it and its children,
// never another process that happens to match by name.

const logOf = (s) => path.join(home(), `${s.name}.log`)
async function startUnlocked({ dir = ".", command, port, cwd, timeout = 300 } = {}) {
  if (!command) throw new Error("start needs the command after --")
  const s = session(dir)
  const data = load(s) ?? { name: s.name, profile: s.profile, dir: s.dir }
  if (data.app && alive(data.app.pid)) return { ok: false, error: `the app is already running (pid ${data.app.pid}): preview stop first` }
  fs.mkdirSync(home(), { recursive: true })
  const log = logOf(s)
  const before = ports()
  if (port && before.includes(port))
    return { ok: false, busy: `${port} is already in use by another app: start this one on a free port (the stack's port flag or PORT, and --port with it); never stop the other one` }
  const out = fs.openSync(log, "w")
  const child = spawn(process.platform === "win32" ? "cmd" : "sh", process.platform === "win32" ? ["/c", command] : ["-c", command], { cwd: path.resolve(s.dir, cwd ?? "."), detached: true, stdio: ["ignore", out, out], env: process.env })
  child.unref()
  fs.closeSync(out)
  save(s, { ...data, app: { pid: child.pid, command, cwd: cwd ?? ".", log } })
  journal("start", { session: s.name, command, pid: child.pid })
  const found = await wait({ port, log, since: before, timeout, while: () => alive(child.pid) })
  if (!found.port) {
    const tail = (read(log) ?? "").trim().split("\n").slice(-15).join("\n")
    return { ok: false, ...found, running: alive(child.pid), log, tail }
  }
  const at = pathInLog(read(log), found.port)
  save(s, { ...(load(s) ?? {}), app: { pid: child.pid, command, cwd: cwd ?? ".", log, port: found.port, target: found.target, ...(at && { path: at }) } })
  return { ok: true, ...found, ...(at && { path: at }), pid: child.pid, log }
}

function killGroup(pid, signal) {
  try {
    process.kill(process.platform === "win32" ? pid : -pid, signal)
  } catch {
    try {
      process.kill(pid, signal)
    } catch {}
  }
}
async function stopUnlocked({ dir = "." } = {}) {
  const s = session(dir)
  const data = load(s)
  const pid = data?.app?.pid
  if (!pid) return { stopped: true, note: "no app started by preview start" }
  killGroup(pid, "SIGTERM")
  for (let i = 0; i < 20 && alive(pid); i++) await new Promise((r) => setTimeout(r, 250))
  if (alive(pid)) killGroup(pid, "SIGKILL")
  const stopped = !alive(pid)
  if (stopped) save(s, { ...data, app: undefined })
  journal("stop", { session: s.name, pid, stopped })
  return { stopped, pid }
}

// One helper call at a time per session: two `up`s racing (a slow start
// still running while the agent tries again) would each remove the other's route.
async function locked(dir = ".", fn) {
  const lock = `${session(dir).file}.lock`
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  const end = Date.now() + 5 * 60_000
  for (;;) {
    try {
      fs.mkdirSync(lock)
      break
    } catch (error) {
      if (error.code !== "EEXIST") throw error
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now())
      if (age > 10 * 60_000) fs.rmSync(lock, { recursive: true, force: true }) // left by a killed call
      else if (Date.now() > end) throw new Error(`another preview command for this repository is still running (${lock})`)
      else await new Promise((r) => setTimeout(r, 200))
    }
  }
  try {
    return await fn()
  } finally {
    fs.rmSync(lock, { recursive: true, force: true })
  }
}
export const up = (o = {}) => locked(o.dir, () => upUnlocked(o))
export const down = (o = {}) => locked(o.dir, () => downUnlocked(o))
export const start = (o = {}) => locked(o.dir, () => startUnlocked(o))
export const stop = (o = {}) => locked(o.dir, () => stopUnlocked(o))

export function status({ dir = "." } = {}) {
  const s = session(dir)
  const data = load(s)
  return { session: s.name, profile: s.profile, home: home(), open: Boolean(data), ...data, reaperAlive: alive(data?.reaper), tunnel: data ? ot(s.profile, ["status"]).out.trim() : undefined }
}

// The watchdog `up` leaves behind: closes the session when it expires, even if the agent's session ended without step 8.
// Wall-clock polling, so a laptop that slept still closes on time when it wakes.
async function reap(dir) {
  const s = session(dir)
  await new Promise((r) => setTimeout(r, 2000)) // let up save the session with this pid
  for (;;) {
    const data = load(s)
    if (!data || (data.reaper && data.reaper !== process.pid)) return
    if (data.expires && Date.now() >= Date.parse(data.expires)) {
      await down({ dir, why: "expired" })
      return
    }
    await new Promise((r) => setTimeout(r, Number(process.env.AI_SDLC_PREVIEW_REAP_POLL_MS) || 30_000))
  }
}

function arg(args, name) {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

async function main(argv) {
  const [cmd, ...rest] = argv
  const cut = rest.indexOf("--")
  const args = cut >= 0 ? rest.slice(0, cut) : rest // options; a command for start comes after --
  const command = cut >= 0 ? rest.slice(cut + 1).join(" ") : undefined
  const print = (v) => console.log(JSON.stringify(v, null, 2))
  const dir = arg(args, "--dir") ?? "."
  const done = (v, ok) => {
    print(v)
    process.exitCode = ok ? 0 : 1
  }
  if (cmd === "detect") return print(detect(path.resolve(args[0] && !args[0].startsWith("--") ? args[0] : ".")))
  if (cmd === "ports") return print(ports())
  if (cmd === "ca") return print(ca() ?? null)
  if (cmd === "wait") {
    const since = arg(args, "--since")
    const result = await wait({
      port: arg(args, "--port") ? Number(arg(args, "--port")) : undefined,
      log: arg(args, "--log"),
      since: since ? JSON.parse(since.startsWith("[") ? since : read(since)) : undefined,
      timeout: arg(args, "--timeout") ? Number(arg(args, "--timeout")) : 300,
    })
    return done(result, result.port)
  }
  if (cmd === "up") {
    const result = await up({ dir, to: args[0] && !args[0].startsWith("--") ? args[0] : undefined, ttl: arg(args, "--ttl"), also: args.includes("--also") })
    return done(result, result.ok)
  }
  if (cmd === "check") {
    const result = await check({ dir, path: args[0] && !args[0].startsWith("--") ? args[0] : undefined })
    return done(result, result.ok)
  }
  if (cmd === "down") {
    const result = await down({ dir })
    return done(result, result.closed)
  }
  if (cmd === "status") return print(status({ dir }))
  if (cmd === "home") return console.log(home())
  if (cmd === "cli") return console.log(cli())
  if (cmd === "start") {
    const result = await start({ dir, command, port: arg(args, "--port") ? Number(arg(args, "--port")) : undefined, cwd: arg(args, "--cwd"), timeout: arg(args, "--timeout") ? Number(arg(args, "--timeout")) : 300 })
    return done(result, result.ok)
  }
  if (cmd === "stop") {
    const result = await stop({ dir })
    return done(result, result.stopped)
  }
  if (cmd === "reap") return reap(args[0] ?? ".")
  console.error("usage: preview.mjs detect [dir] | ports | wait [--port N] [--log FILE] [--since FILE|JSON] [--timeout S] | start [--port N] [--cwd D] -- <command> | stop | up <port|host:port> [--ttl 4h] [--also] | check [/path] | down | status | home | ca")
  process.exitCode = 2
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
