#!/usr/bin/env node
// ai-sdlc-pair's helper: finds how a project starts and on which port, lists
// the ports listening on this machine, and waits for the app to answer.
//   pair.mjs detect [dir]                    candidates, best first, as JSON
//   pair.mjs ports                           listening TCP ports, as JSON
//   pair.mjs wait [--port N] [--log FILE] [--since PORTS] [--timeout S]
//                                            the first port that answers HTTP
//   pair.mjs ca                              the CA bundle a TLS-inspecting proxy needs, if any
import fs from "node:fs"
import path from "node:path"
import http from "node:http"
import { execFileSync } from "node:child_process"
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
function compose(dir) {
  const file = ["compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"].find((f) => exists(path.join(dir, f)))
  if (!file) return []
  const text = read(path.join(dir, file))
  const services = []
  let inServices = false
  let current
  let inPorts = false
  for (const line of text.split(/\r?\n/)) {
    if (/^services:\s*$/.test(line)) {
      inServices = true
      continue
    }
    if (/^\S/.test(line)) inServices = false
    if (!inServices) continue
    const svc = line.match(/^ {2}([\w.-]+):\s*$/)
    if (svc) {
      current = { name: svc[1], ports: [] }
      services.push(current)
      inPorts = false
      continue
    }
    if (/^\s+ports:\s*$/.test(line)) {
      inPorts = true
      continue
    }
    if (inPorts) {
      const p = line.match(/^\s+-\s*["']?(?:[\d.]+:)?(\d{2,5}):(\d{2,5})/)
      if (p && current) current.ports.push(Number(p[1]))
      else if (/^\s+-\s*target:/.test(line)) continue
      else if (!/^\s+-|^\s{6,}/.test(line)) inPorts = false
    }
  }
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

export function answers(port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: timeoutMs, headers: { "user-agent": "ai-sdlc-pair" } }, (res) => {
      res.resume()
      resolve(res.statusCode)
    })
    req.on("timeout", () => req.destroy())
    req.on("error", () => resolve(undefined))
  })
}

// Wait for the app: the expected port, then ports its log names, then any port that started listening since `since`.
export async function wait({ port, log, since, timeout = 300 } = {}) {
  const end = Date.now() + timeout * 1000
  const before = new Set(since ?? [])
  while (Date.now() < end) {
    const fromLog = log ? portsInLog(read(log)) : []
    const fresh = since ? ports().filter((p) => !before.has(p)) : []
    const order = [...new Set([port, ...fromLog, ...fresh].filter(Boolean))]
    for (const p of order) {
      const status = await answers(p)
      if (status) return { port: p, status, from: p === port ? "expected" : fromLog.includes(p) ? "log" : "new listener" }
    }
    await new Promise((r) => setTimeout(r, 1000))
  }
  return { port: undefined, error: `nothing answered HTTP within ${timeout}s` }
}

// The extra CA a TLS-inspecting proxy needs, for opentunnel --ca-cert.
export function ca(env = process.env) {
  if (!env.HTTPS_PROXY && !env.https_proxy) return undefined
  for (const v of ["OPENTUNNEL_CA_CERT", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE"]) if (env[v] && exists(env[v])) return env[v]
  return undefined
}

function arg(args, name) {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

async function main(argv) {
  const [cmd, ...args] = argv
  const print = (v) => console.log(JSON.stringify(v, null, 2))
  if (cmd === "detect") return print(detect(path.resolve(args[0] ?? ".")))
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
    print(result)
    process.exitCode = result.port ? 0 : 1
    return
  }
  console.error("usage: pair.mjs detect [dir] | ports | wait [--port N] [--log FILE] [--since FILE|JSON] [--timeout S] | ca")
  process.exitCode = 2
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2))
