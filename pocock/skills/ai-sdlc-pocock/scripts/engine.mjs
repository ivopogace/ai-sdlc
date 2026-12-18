// The guard for ai-sdlc-pocock: a stage machine that moves only on evidence,
// gates that only the person's own message answers, a clean room that runs
// and judges the contract itself, a slice graph it enforces, and refusals on
// the irreversible steps. Dependency-free; the skill runs it as `sdlc`, the
// hosts call its hook entry points.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as checks from "./checks.mjs"

export const LOOP = "ai-sdlc-pocock"
export const STAGES = ["INTAKE", "GROUND-TRUTH", "GRILL", "BUILD", "VERIFY", "PUBLISH", "CI", "MERGE-READY", "FEEDBACK", "DONE"]
const GO_VERDICTS = ["CURRENT", "DRIFTED", "PARTLY DONE"]
const STOP_VERDICTS = ["DONE", "DUPLICATE", "IN FLIGHT", "CANNOT REPRODUCE"]
const TYPES = ["feature", "bug", "refactor", "docs"]
const NEGATIVE = /^\s*(no\b|nope|nein|stop|wait|hold|don'?t|do not|not yet|change|reject|cancel|abort|nicht|warte)/i
const AFFIRM = /(^|[^a-z])(yes|yep|yeah|yup|ja|jep|ok|okay|approved?|approves|lgtm|looks good|looks right|go ahead|go|ship it|merge it|merge|sounds good|do it|passt|einverstanden|agreed|fine|correct)([^a-z]|$)|👍|✅/i
export const NUDGE_LIMIT = 3
export const VERIFY_LIMIT = 3
// The skill set this loop is built on; it never installs it.
export const BASE_SKILLS = ["tdd", "code-review", "grilling"]

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
const rank = (stage) => STAGES.indexOf(stage)
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16)

export class Refusal extends Error {}

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url))
const ASKED = /^\/(?:[\w-]+:)?ai-sdlc-pocock\b|use the `?ai-sdlc-pocock`? skill/i

function git(cwd, args, fallback) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "ignore"] }).trim()
  } catch {
    if (fallback !== undefined) return fallback
    throw new Refusal(`git ${args.join(" ")} failed in ${cwd}`)
  }
}

function gh(cwd, args) {
  try {
    return execFileSync("gh", args, { cwd, encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] }).trim()
  } catch {
    return undefined
  }
}

function read(file) {
  try {
    return fs.readFileSync(file, "utf8")
  } catch {
    return undefined
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2))
  fs.renameSync(tmp, file)
}

function readJson(file) {
  const text = read(file)
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export function stateHome() {
  if (process.env.SDLC_STATE_HOME) return process.env.SDLC_STATE_HOME
  const xdg = process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state")
  return path.join(xdg, LOOP)
}

export function repoRoot(cwd) {
  const common = git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  return common.endsWith("/.git") ? common.slice(0, -5) : git(cwd, ["rev-parse", "--show-toplevel"])
}

const repoHome = (root) => path.join(stateHome(), createHash("sha256").update(root).digest("hex").slice(0, 16))
const stateFile = (root, key) => path.join(repoHome(root), `${key}.json`)
const humanFile = (root) => path.join(repoHome(root), "human.json")
export const loopDir = (root) => path.join(root, `.${LOOP}`)
export const issueDir = (root, key) => path.join(loopDir(root), key)
export const treeDir = (root, key) => path.join(loopDir(root), "worktrees", key)

export const validKey = (key) => typeof key === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(key) && !key.includes("--")

const appendLedger = (state, text) => fs.appendFileSync(path.join(state.dir, "ledger.md"), `- ${now()} ${text}\n`)
function setLedgerStage(state, stage, note) {
  const file = path.join(state.dir, "ledger.md")
  fs.writeFileSync(file, (read(file) ?? "").replace(/^Stage: .*$/m, `Stage: ${stage}`))
  appendLedger(state, `stage ${stage}${note ? ` — ${note}` : ""} [guard]`)
}
const save = (state) => writeJson(stateFile(state.root, state.key), state)
export const load = (root, key) => readJson(stateFile(root, key))
export function all(root) {
  let names = []
  try {
    names = fs.readdirSync(repoHome(root)).filter((name) => name.endsWith(".json") && name !== "human.json")
  } catch {}
  return names.map((name) => readJson(path.join(repoHome(root), name))).filter(Boolean)
}
const active = (root) => all(root).filter((state) => state.stage !== "DONE")
export const lastHuman = (root) => readJson(humanFile(root))

// ── Markdown tables ────────────────────────────────────────────────────
// Cells split on unescaped pipes; write \| for a pipe inside a command.
export const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|\s*$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"))
const bare = (cell) => cell.replace(/^\*+|\*+$/g, "").replace(/^`+|`+$/g, "").trim()
const tableLines = (text) => text.split("\n").filter((line) => /^\s*\|/.test(line) && !/^\s*\|[\s|:-]*$/.test(line))

function verdictOf(dir) {
  const text = read(path.join(dir, "reality.md"))
  if (!text) return undefined
  const found = [...text.matchAll(/^[\s>*_#-]*verdict[*_\s]*[:\-—]+[*_\s]*([A-Za-z][A-Za-z ]*?)[*_\s]*(?:[—–(:.-]|$)/gim)]
  const last = found.at(-1)?.[1]?.trim().toUpperCase()
  return [...GO_VERDICTS, ...STOP_VERDICTS].find((verdict) => verdict === last)
}

// ── The contract ───────────────────────────────────────────────────────
export function contractOf(dir) {
  const text = read(path.join(dir, "contract.md"))
  if (!text) return undefined
  const header = (name) => text.match(new RegExp(`^\\W*${name}\\W*:\\s*(.+)$`, "im"))?.[1]?.trim()
  const type = header("Type")?.match(/^\W*([a-z]+)/i)?.[1]?.toLowerCase()
  const risk = header("Risk")?.match(/R([012])/)?.[1]
  const door = header("Door")?.match(/(one|two)[- ]way/i)?.[1]?.toLowerCase()
  const base = text.match(/^\W*Base\W*:\W*([^\s@`*]+)\s*@\s*`?([0-9a-f]{7,40})/m)
  const list = (value) => (value ?? "").split(/[,\s]+/).map((g) => g.replace(/^`|`$/g, "")).filter((g) => g && !/^[—–-]+$/.test(g))
  const tests = list(header("Tests")?.split(/\s[—–]\s/)[0])
  const allow = [...text.matchAll(/^\W*Hygiene allow\W*:\s*(.+)$/gim)].flatMap((m) => list(m[1].split(/\s[—–]\s/)[0]))
  const repro = header("Repro")?.match(/\b([CK]\d+)\b/)?.[1]
  const seamBlock = text.match(/^#+\s*Seams\s*$([\s\S]*?)(?=^#+\s|(?![\s\S]))/im)?.[1] ?? ""
  const seams = [...seamBlock.matchAll(/^\s*[-*]\s+\**`?([^:*`]+?)`?\**\s*(?::|—|–|$)/gm)].map((m) => m[1].trim()).filter(Boolean)
  const rows = []
  for (const line of tableLines(text)) {
    const c = cells(line)
    const id = bare(c[0] ?? "").toUpperCase()
    if (!/^[CKSA]\d+$/.test(id)) continue
    const at = c.findIndex((cell, i) => i > 0 && (/^`[\s\S]*`$/.test(cell) || /^(manual|review)\s*:/i.test(cell)))
    const row = { id, kind: id[0], cells: c }
    if (at < 0) row.error = `${id} has no check: a \`command\`, manual: … or review: …`
    else {
      const check = c[at]
      row.mode = /^manual\s*:/i.test(check) ? "manual" : /^review\s*:/i.test(check) ? "review" : "command"
      if (row.mode === "command") {
        row.command = check.slice(check.indexOf("`") + 1, check.lastIndexOf("`")).trim()
        row.passText = c[at + 1] ?? ""
        const parsed = checks.parsePass(row.passText)
        if (parsed.error) row.error = `${id} pass condition: ${parsed.error}`
        else row.pass = parsed.parts
      }
      if (row.kind === "C") row.seam = bare(c[at - 1] ?? "")
    }
    if (row.kind === "S") row.skill = bare(c.at(-1) ?? "")
    rows.push(row)
  }
  return {
    text,
    type,
    risk: risk === undefined ? undefined : Number(risk),
    door,
    base: base?.[1],
    baseSha: base?.[2],
    tests,
    allow,
    repro,
    seams,
    rows,
    commandRows: rows.filter((r) => r.mode === "command" && !r.error),
    hash: hash({ type, risk, door, repro, tests, allow, rows: rows.map((r) => [r.id, r.mode, r.command, r.passText, r.seam, r.skill]) }),
  }
}

export function contractProblems(contract) {
  if (!contract) return ["no contract.md"]
  const problems = []
  if (!TYPES.includes(contract.type)) problems.push(`contract.md needs "Type: ${TYPES.join(" | ")}"`)
  if (contract.risk === undefined) problems.push('contract.md has no "Risk: R<0|1|2>" line')
  if (!contract.door) problems.push('contract.md has no "Door: one-way | two-way" line (the pr skill\'s merge danger)')
  if (contract.door === "one" && contract.risk !== 2) problems.push("a one-way door is R2")
  if (!contract.baseSha) problems.push('contract.md has no "Base: <branch> @ <sha>" line')
  const c = contract.rows.filter((r) => r.kind === "C")
  if (!c.length) problems.push("contract.md has no criteria rows (| C1 | … |)")
  for (const row of contract.rows) if (row.error) problems.push(row.error)
  const ids = contract.rows.map((r) => r.id)
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) problems.push(`${id} appears twice`)
  const commandC = c.filter((r) => r.mode === "command")
  if (commandC.length && !contract.seams.length) problems.push('contract.md has no "## Seams" list: name the seams the tests go through, before any test is written')
  for (const row of commandC)
    if (contract.seams.length && !contract.seams.some((s) => s.toLowerCase() === row.seam.toLowerCase()))
      problems.push(`${row.id} tests through "${row.seam || "nothing"}", which is not one of the agreed seams (${contract.seams.join(", ")})`)
  if (contract.type === "bug") {
    const repro = contract.rows.find((r) => r.id === contract.repro)
    if (!repro) problems.push('a bug needs "Repro: C<n>": the row that reproduces it today')
    else if (repro.mode !== "command") problems.push(`${repro.id} is the repro, so its check must be a command`)
  }
  return problems
}

const checkRows = (contract) => contract.commandRows.map((r) => ({ id: r.id, kind: r.kind, command: r.command, pass: r.pass }))
const redHash = (state, contract) => hash({ base: state.baseSha, setup: state.baseline?.setup, build: state.baseline?.build, rows: contract.commandRows.filter((r) => r.kind === "C" || r.kind === "K").map((r) => [r.id, r.command, r.passText]) })

// ── Slices: tracer bullets with blocking edges ─────────────────────────
export function slicesOf(dir) {
  const text = read(path.join(dir, "slices.md"))
  if (text === undefined) return undefined
  const slices = []
  let current
  for (const line of text.split("\n")) {
    const head = line.match(/^#{2,3}\s+(\d{1,3})\s*[:.)—-]\s*(.+?)\s*$/)
    if (head) {
      current = { id: head[1].padStart(2, "0"), title: head[2], blockedBy: [], delivers: [], skills: [] }
      slices.push(current)
      continue
    }
    if (!current) continue
    const field = line.match(/^\W*(Blocked by|Delivers|Skills)\W*:\s*(.*)$/i)
    if (!field) continue
    const values = field[2].split(/[,\s]+/).map((v) => v.replace(/[`*#]/g, "")).filter((v) => v && !/^(none|nothing|-|—)$/i.test(v) && !/^\(/.test(v))
    const name = field[1].toLowerCase()
    if (name === "blocked by") current.blockedBy = values.filter((v) => /^\d+$/.test(v)).map((v) => v.padStart(2, "0"))
    else if (name === "delivers") current.delivers = values.map((v) => v.toUpperCase()).filter((v) => /^[CKSA]\d+$/.test(v))
    else current.skills = values
  }
  return slices
}

export function sliceProblems(slices, contract) {
  if (!slices) return ["no slices.md: break the work into tracer-bullet slices (references/slices.md)"]
  if (!slices.length) return ['slices.md has no slices ("## 01: <title>")']
  const problems = []
  const ids = slices.map((s) => s.id)
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) problems.push(`slice ${id} appears twice`)
  for (const s of slices) for (const b of s.blockedBy) if (!ids.includes(b)) problems.push(`slice ${s.id} is blocked by ${b}, which does not exist`)
  const seen = new Set()
  const visiting = new Set()
  const visit = (id, trail) => {
    if (seen.has(id)) return
    if (visiting.has(id)) {
      problems.push(`slices form a cycle: ${[...trail, id].join(" → ")}`)
      return
    }
    visiting.add(id)
    for (const b of slices.find((s) => s.id === id)?.blockedBy ?? []) visit(b, [...trail, id])
    visiting.delete(id)
    seen.add(id)
  }
  for (const id of ids) visit(id, [])
  const rowIds = new Set(contract?.rows.map((r) => r.id) ?? [])
  for (const s of slices) {
    if (!s.delivers.length) problems.push(`slice ${s.id} delivers no contract row ("Delivers: C1, …"): a slice is demoable or verifiable on its own`)
    for (const d of s.delivers) if (!rowIds.has(d)) problems.push(`slice ${s.id} delivers ${d}, which the contract does not have`)
  }
  for (const row of contract?.rows.filter((r) => r.kind === "C") ?? []) if (!slices.some((s) => s.delivers.includes(row.id))) problems.push(`no slice delivers ${row.id}`)
  return problems
}

const sliceBranch = (state, id) => `${state.branch}--${id}`
const sliceTree = (state, id) => `${treeDir(state.root, state.key)}--${id}`
const isAncestor = (cwd, a, b) => {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", a, b], { cwd, stdio: "ignore" })
    return true
  } catch {
    return false
  }
}
const exists = (cwd, ref) => Boolean(git(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], ""))

export function sliceStatus(state, slices) {
  const out = new Map()
  const single = slices.length === 1
  for (const s of slices) {
    const branch = sliceBranch(state, s.id)
    const from = state.slices?.[s.id]?.from
    let status = "blocked"
    if (single) status = Number(git(state.root, ["rev-list", "--count", `${state.baseSha}..${state.branch}`], "0")) > 0 ? "merged" : "ready"
    else if (exists(state.root, branch)) {
      const own = Number(git(state.root, ["rev-list", "--count", `${from ?? state.baseSha}..${branch}`], "0"))
      status = own > 0 && isAncestor(state.root, branch, state.branch) ? "merged" : "building"
    }
    out.set(s.id, { ...s, branch: single ? state.branch : branch, status })
  }
  for (const s of out.values()) if (s.status === "blocked" && s.blockedBy.every((b) => out.get(b)?.status === "merged")) s.status = "ready"
  return out
}

// ── Skills: the person's own, turned into checks ───────────────────────
export const CORE_SKILLS = new Set([
  LOOP, "ask-matt", "code-review", "codebase-design", "diagnosing-bugs", "domain-modeling", "grill-with-docs", "implement",
  "implement-spec", "improve-codebase-architecture", "pr", "prototype", "research", "retro", "setup-matt-pocock-skills", "tdd",
  "to-spec", "to-tickets", "triage", "wayfinder", "wizard", "grill-me", "grilling", "handoff", "teach", "to-questionnaire",
  "wait-what", "writing-for-agents",
])
export const DECISIONS = ["rules", "guidance", "review", "none", "process", "core"]

function frontmatter(text) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]
  const out = {}
  if (!block) return out
  const lines = block.split(/\r?\n/)
  lines.forEach((line, i) => {
    const kv = line.match(/^\s*([\w-]+)\s*:\s*(.*)$/)
    if (!kv || kv[1] in out) return
    let value = kv[2].trim()
    if (/^[>|][-+]?$/.test(value) || (value === "" && /^\s+\S/.test(lines[i + 1] ?? "") && !/^\s+[\w-]+\s*:/.test(lines[i + 1]))) {
      const more = []
      for (let j = i + 1; j < lines.length && /^\s+\S|^\s*$/.test(lines[j]); j++) more.push(lines[j].trim())
      value = more.join(" ").trim()
    }
    out[kv[1]] = value.replace(/^(["'])(.*)\1$/, "$2")
  })
  return out
}

function skillFolders(root, repos) {
  const home = os.homedir()
  const config = process.env.XDG_CONFIG_HOME || path.join(home, ".config")
  const project = [root, ...repos].flatMap((repo) => [".claude/skills", ".opencode/skills", ".agents/skills"].map((sub) => path.join(path.resolve(root, repo), sub)))
  const global = [path.join(home, ".claude", "skills"), path.join(config, "opencode", "skills"), path.join(home, ".agents", "skills")]
  const plugins = []
  const walk = (dir, depth) => {
    if (depth > 7) return
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries.filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules")) {
      if (entry.name === "skills") plugins.push(path.join(dir, entry.name))
      else walk(path.join(dir, entry.name), depth + 1)
    }
  }
  walk(path.join(home, ".claude", "plugins"), 0)
  return [...project, ...global, ...plugins]
}

// A skill folder holds <name>/SKILL.md, or groups of them one level down
// (Matt Pocock's repo keeps skills/engineering/<name>/SKILL.md).
export function findSkills(root, repos = []) {
  const found = new Map()
  const take = (file, folderName) => {
    const text = read(file)
    if (!text) return
    const meta = frontmatter(text)
    const name = (meta.name || folderName).trim()
    if (found.has(name)) return
    found.set(name, {
      name,
      description: (meta.description ?? "").replace(/\s+/g, " ").replace(/\|/g, "/"),
      manualOnly: /^true$/i.test(meta["disable-model-invocation"] ?? ""),
      source: file,
    })
  }
  for (const folder of skillFolders(root, repos)) {
    let entries = []
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries.filter((e) => e.isDirectory() || e.isSymbolicLink())) {
      const dir = path.join(folder, entry.name)
      if (fs.existsSync(path.join(dir, "SKILL.md"))) take(path.join(dir, "SKILL.md"), entry.name)
      else {
        let inner = []
        try {
          inner = fs.readdirSync(dir, { withFileTypes: true })
        } catch {}
        for (const sub of inner) if (fs.existsSync(path.join(dir, sub.name, "SKILL.md"))) take(path.join(dir, sub.name, "SKILL.md"), sub.name)
      }
    }
  }
  return [...found.values()]
}

function skillsOf(dir) {
  const text = read(path.join(dir, "skills.md"))
  if (text === undefined) return undefined
  const rows = tableLines(text)
    .map(cells)
    .map((c) => c.map(bare))
    .filter((c) => c[0] && c[0] !== "Skill")
    .map((c) => ({ name: c[0], decisions: (c[1] ?? "").toLowerCase().split(/[,+\s]+/).filter(Boolean), why: c[2] ?? "", cells: c }))
  return { scanned: /^Scanned:/m.test(text), rows }
}

export function skills(cwd, key, repos = []) {
  const state = resolve(cwd, key)
  if (rank(state.stage) > rank("GRILL")) throw new Refusal(`skills are decided before Gate 1; ${state.key} is at ${state.stage}`)
  const before = new Map((skillsOf(state.dir)?.rows ?? []).map((row) => [row.name, row]))
  const list = findSkills(state.root, repos)
  const rows = list.map((skill) => {
    const kept = before.get(skill.name)
    const decision = CORE_SKILLS.has(skill.name) ? "core" : /^ai-sdlc-/.test(skill.name) ? "process" : kept?.cells[1] || "?"
    const description = `${skill.manualOnly ? "(manual only) " : ""}${skill.description}`.slice(0, 200)
    return `| ${skill.name} | ${decision} | ${kept?.cells[2] ?? (decision === "process" ? "another loop" : "")} | ${description} | ${skill.source} |`
  })
  const extra = [...before.values()].filter((row) => !list.some((skill) => skill.name === row.name)).map((row) => `| ${row.cells.join(" | ")} |`)
  fs.writeFileSync(
    path.join(state.dir, "skills.md"),
    [
      `# Skills: ${state.key}`,
      "",
      `Scanned: ${list.length} skills (sdlc skills, ${now()})`,
      `Repos: ${[state.root, ...repos.map((r) => path.resolve(state.root, r))].join(", ")}`,
      "",
      "Decide every row: rules, guidance, review (any of these, comma-separated), none or process. See references/skills.md.",
      "Add a row for any skill your host lists that is not here, with Source: host.",
      "",
      "| Skill | Decision | Why | Description | Source |",
      "|---|---|---|---|---|",
      ...rows,
      ...extra,
      "",
    ].join("\n"),
  )
  const open = rows.filter((row) => row.includes("| ? |")).length
  appendLedger(state, `Skills: scanned ${list.length}, ${open} to decide [guard]`)
  return `Wrote ${path.join(state.dir, "skills.md")}: ${list.length} skills found, ${open} to decide. Read references/skills.md, then decide each row.`
}

function skillProblems(dir, contract) {
  const found = skillsOf(dir)
  if (!found?.scanned) return ["no skills.md: run sdlc skills <key> [other repos the change touches], then decide each row"]
  const problems = []
  const undecided = found.rows.filter((row) => !row.decisions.length || row.decisions.some((d) => !DECISIONS.includes(d)))
  if (undecided.length) problems.push(`skills.md rows without a decision (rules, guidance, review, none, process): ${undecided.map((r) => r.name).slice(0, 8).join(", ")}`)
  const ruled = found.rows.filter((row) => row.decisions.includes("rules"))
  const sRows = contract.rows.filter((r) => r.kind === "S")
  for (const row of ruled) if (!sRows.some((s) => s.skill === row.name)) problems.push(`skills.md marks ${row.name} as rules, but no S row in contract.md names it`)
  for (const s of sRows) if (!ruled.some((row) => row.name === s.skill)) problems.push(`${s.id} names ${s.skill || "no skill"}, which skills.md does not mark as rules`)
  return problems
}

// ── State ──────────────────────────────────────────────────────────────
const ledger = (dir) => read(path.join(dir, "ledger.md")) ?? ""
const prNumber = (dir) => ledger(dir).match(/^- \S+ PR:\s*#(\d+)/gm)?.at(-1)?.match(/#(\d+)/)?.[1]
const hasRemote = (cwd) => git(cwd, ["remote"], "").split("\n").filter(Boolean).length > 0
const branchOf = (cwd) => git(cwd, ["branch", "--show-current"], "")
const baseName = (state) => (state.base ?? "").replace(/^origin\//, "")
const ownerOf = (states, branch) => states.filter((s) => s.branch && (branch === s.branch || branch.startsWith(`${s.branch}--`)))
export const gatePassed = (state, n) => {
  const gate = state.gates?.[String(n)]
  return Boolean(gate?.answer) && !NEGATIVE.test(gate.answer) && AFFIRM.test(gate.answer)
}
const openGate = (state) => Object.entries(state.gates ?? {}).find(([, gate]) => gate?.asked && !gate.answer)
const slug = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)

export function start(cwd, key, title, { hostListsThem = false } = {}) {
  if (!validKey(key)) throw new Refusal("key: letters, digits, . _ - only, no double dash (e.g. gh-42)")
  const root = repoRoot(cwd)
  let state = load(root, key)
  if (state) return { state, resumed: true }
  if (!hostListsThem && !BASE_SKILLS.every((name) => findSkills(root).some((s) => s.name === name)))
    throw new Refusal(
      `Matt Pocock's skills are missing (${BASE_SKILLS.join(", ")} not found where this host keeps skills). Install them for this host (https://github.com/mattpocock/skills), then run /${LOOP} again. If your host lists them to you anyway, rerun with --host-lists-them.`,
    )
  const base = git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], "") || branchOf(root) || "main"
  const baseSha = git(root, ["rev-parse", base], "")
  if (!baseSha) throw new Refusal(`cannot resolve the base ${base}`)
  const setUp = fs.existsSync(path.join(root, "docs", "agents", "issue-tracker.md")) || git(root, ["cat-file", "-t", `${baseSha}:docs/agents/issue-tracker.md`], "") === "blob"
  if (!setUp)
    throw new Refusal(
      `This repository is not set up for Matt Pocock's skills (no docs/agents/issue-tracker.md). Ask your human partner to run /setup-matt-pocock-skills once: only they can, it is not a skill the loop may call. Then /${LOOP} again.`,
    )
  const dir = issueDir(root, key)
  fs.mkdirSync(path.join(dir, "evidence"), { recursive: true })
  const ignore = path.join(loopDir(root), ".gitignore")
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n")
  if (!fs.existsSync(path.join(dir, "ledger.md")))
    fs.writeFileSync(path.join(dir, "ledger.md"), `# SDLC ledger: ${key}\nStage: INTAKE\nStarted: ${now()}\n\n## Log\n- ${now()} stage INTAKE [guard]\n`)
  const branch = [key, slug(title)].filter(Boolean).join("-")
  const tree = treeDir(root, key)
  if (!fs.existsSync(tree)) {
    const made = exists(root, branch) ? git(root, ["worktree", "add", "--quiet", tree, branch], "") : git(root, ["worktree", "add", "--quiet", "-b", branch, tree, baseSha], "")
    if (made === "" && !fs.existsSync(tree)) throw new Refusal(`could not create the issue's worktree at ${tree}`)
  }
  const said = lastHuman(root)
  const recent = said && Date.now() - said.at < 30 * 60 * 1000
  state = {
    key,
    root,
    dir,
    tree,
    branch,
    stage: "INTAKE",
    gates: {},
    autonomy: Boolean(recent && /(^|\s)go[.!]?\s*$/i.test(said.text.trim())),
    base,
    baseSha,
    slices: {},
    verify: [],
    advancedAt: Date.now(),
    startedAt: Date.now(),
    nudges: 0,
  }
  save(state)
  appendLedger(state, `Base: ${base} @ ${baseSha.slice(0, 7)}; worktree ${tree} on ${branch} [guard]`)
  appendLedger(state, `Autonomy: ${state.autonomy ? "go (Gate 1 may be skipped for a CURRENT R0/R1 two-way-door ticket)" : "ask at every gate"} [guard]`)
  return { state, resumed: false }
}

export function resolve(cwd, key) {
  const root = repoRoot(cwd)
  if (key) {
    const state = load(root, key)
    if (!state) throw new Refusal(`${key} is not started: run sdlc start ${key} "<title>"`)
    return state
  }
  const live = active(root)
  const mine = ownerOf(live, branchOf(cwd))
  if (mine.length === 1) return mine[0]
  if (live.length === 1) return live[0]
  throw new Refusal(live.length ? `several issues are active (${live.map((s) => s.key).join(", ")}): name the key` : "no issue started here: run sdlc start <key> \"<title>\"")
}

export function nextNeed(state, cwd) {
  switch (state.stage) {
    case "INTAKE":
      return `save the ticket to issue.md, note the test command and risk, then advance to GROUND-TRUTH. Work in ${state.tree} from now on`
    case "GROUND-TRUTH":
      return state.baseline ? 'finish reality.md with "Verdict: <CURRENT|DRIFTED|PARTLY DONE|DONE|DUPLICATE|IN FLIGHT|CANNOT REPRODUCE> — <reason>", then advance to GRILL (or DONE for a stop verdict)' : 'record the suite at BASE: sdlc baseline <key> [--setup "<cmd>"] [--build "<cmd>"] -- <suite command> (or --none "<why>"), then the verdict'
    case "GRILL": {
      const gate = state.gates["1"]
      if (gate?.asked && !gate.answer) return "Gate 1 is waiting on the person: end your turn"
      if (gate?.answer) return `the person answered ("${gate.answer.slice(0, 80)}"): if that settles the frontier and accepts the contract, advance to BUILD; otherwise revise and ask the next round with sdlc gate`
      return "grill (references/grill.md): skills decided, contract.md with seams, slices.md, sdlc red, then sdlc gate <key> 1 and end your turn"
    }
    case "BUILD":
      return "sdlc frontier <key>: build each ready slice (references/build.md), merge it into the issue branch, remove its worktree; then advance to VERIFY from the issue worktree"
    case "VERIFY": {
      const last = state.verify.at(-1)
      if (!last || last.head !== git(state.tree, ["rev-parse", "HEAD"], "")) return "run sdlc verify <key> in the background, then the code review (references/verify.md)"
      if (!last.ok) return `verify ${last.round} found problems: one fix wave, commit, then sdlc verify again (${VERIFY_LIMIT} rounds at most)`
      return `write review.md for this commit (code-review, both axes), then advance to ${cwd && hasRemote(cwd) ? "PUBLISH" : "MERGE-READY"}`
    }
    case "PUBLISH":
      return 'push the branch, open the draft PR (pr-body.md), log "PR: #<n> <url>", then advance to CI'
    case "CI":
      return "watch CI in the background; when every check is green, mark the PR ready and advance to MERGE-READY"
    case "MERGE-READY": {
      const gate = state.gates["2"]
      if (gate?.asked && !gate.answer) return "Gate 2 (merge) is waiting on the person: end your turn"
      if (gate?.answer) return "Gate 2 was answered: act on it (merge only on a yes), then FEEDBACK or DONE"
      return "post the review brief and the time report, then sdlc gate <key> 2 and end your turn"
    }
    case "FEEDBACK":
      return "handle review comments (back to BUILD for changes) or, once merged, close out and advance to DONE"
    default:
      return "nothing: this issue is done"
  }
}

export function status(cwd, key) {
  const state = resolve(cwd, key)
  const gates = Object.entries(state.gates)
    .filter(([, gate]) => gate)
    .map(([n, gate]) => `Gate ${n}: ${gate.answer ? `answered by the person: "${gate.answer.slice(0, 160)}"` : "waiting on the person"}`)
  return [`${state.key}: ${state.stage} on ${state.branch} (worktree ${state.tree})`, ...gates, `Next: ${nextNeed(state, cwd)}`].join("\n")
}

export function gate(cwd, keys, n, summary) {
  const list = String(keys ?? "").split(",").filter(Boolean)
  const number = String(n)
  if (number !== "1" && number !== "2") throw new Refusal("gate is 1 (grilling round and contract) or 2 (merge)")
  const states = list.map((key) => resolve(cwd, key))
  if (!states.length) throw new Refusal("name the key (or keys, comma-separated, for one message about several issues)")
  for (const state of states) {
    if (number === "1" && state.stage !== "GRILL") throw new Refusal(`Gate 1 is opened at GRILL; ${state.key} is at ${state.stage}`)
    if (number === "2") {
      if (state.stage !== "MERGE-READY") throw new Refusal(`Gate 2 is opened at MERGE-READY; ${state.key} is at ${state.stage}`)
      const problems = briefProblems(state)
      if (problems.length) throw new Refusal(`Gate 2 needs the review brief first (${state.key}):\n${problems.map((p) => `- ${p}`).join("\n")}`)
    }
  }
  const batch = states.length > 1 ? hash([list, Date.now()]) : undefined
  for (const state of states) {
    const round = number === "1" ? (state.rounds ?? 0) + 1 : undefined
    if (round) state.rounds = round
    state.gates[number] = { asked: Date.now(), summary: String(summary ?? "").slice(0, 300), batch }
    appendLedger(state, `Gate ${number}: asked${round ? ` (round ${round})` : ""}${batch ? ` with ${list.join(", ")}` : ""} — ${state.gates[number].summary} [guard]`)
    save(state)
  }
  return `Gate ${number} is open for ${list.join(", ")}. Put the questions in your reply and end your turn: only the person's next message answers it.${batch ? " One plain yes answers every issue in this message; an answer that names a key goes to that key." : ""}`
}

// The review brief: Matt Pocock's pr skill sections, plus the loop's.
function briefProblems(state) {
  const text = read(path.join(state.dir, "pr-body.md"))
  if (!text) return ["no pr-body.md (references/publish.md)"]
  const problems = []
  for (const heading of ["Summary", "Evidence", "Merge Danger", "Contract"]) if (!new RegExp(`^#+\\s*${heading}\\b`, "im").test(text)) problems.push(`pr-body.md has no "## ${heading}" section`)
  const door = text.match(/\bDoor\W*:\W*(one|two)[- ]way/i)?.[1]?.toLowerCase()
  if (!door) problems.push('pr-body.md has no "Door: one-way | two-way" line')
  const contract = contractOf(state.dir)
  if (door === "one" && contract?.risk !== 2) problems.push("the brief calls it a one-way door, so it is R2: re-run Gate 1 at R2")
  for (const id of state.verify.at(-1)?.survivors ?? []) if (!new RegExp(`\\b${id}\\b`).test(text)) problems.push(`pr-body.md does not name survivor ${id} (a change no check notices)`)
  return problems
}

export function advance(cwd, key, to, note = "") {
  const state = resolve(cwd, key)
  const from = state.stage
  const problems = []
  const contract = contractOf(state.dir)
  const verdict = verdictOf(state.dir)
  const remote = hasRemote(state.root)
  const branch = branchOf(cwd)
  const head = git(state.tree, ["rev-parse", "HEAD"], "")
  if (!STAGES.includes(to)) throw new Refusal(`unknown stage ${to}: one of ${STAGES.join(", ")}`)
  const allowed = new Set([STAGES[rank(from) + 1], "DONE"].filter(Boolean))
  if (from === "GRILL") allowed.add("GROUND-TRUTH")
  if (from === "VERIFY" && !remote) {
    allowed.delete("PUBLISH")
    allowed.add("MERGE-READY")
  }
  if (["VERIFY", "PUBLISH", "CI", "MERGE-READY", "FEEDBACK"].includes(from)) allowed.add("BUILD")
  // A contract that turns out wrong goes back to the person: a new grilling round, and Gate 1 again.
  if (rank(from) >= rank("BUILD") && from !== "DONE") allowed.add("GRILL")
  if (!allowed.has(to)) problems.push(`${from} → ${to} is not a step of the loop; from ${from}: ${[...allowed].join(", ")}`)

  if (from === "INTAKE" && to === "GROUND-TRUTH" && !fs.existsSync(path.join(state.dir, "issue.md"))) problems.push("no issue.md: save the ticket first")
  if (from === "GROUND-TRUTH" && to === "GRILL") {
    if (!verdict) problems.push('reality.md has no "Verdict: <VERDICT>" line')
    else if (STOP_VERDICTS.includes(verdict)) problems.push(`the verdict is ${verdict}: show the person the evidence and advance to DONE`)
    if (!state.baseline) problems.push('no baseline: sdlc baseline <key> [--setup "<cmd>"] -- <suite command>, or --none "<why>"')
    else if (!state.baseline.none && !state.baseline.ok) problems.push(`the suite fails at BASE (${state.baseline.problem}): deselect the known failures in the suite command and name them in reality.md, then baseline again`)
  }
  if (from === "GRILL" && to === "BUILD") {
    const cp = contractProblems(contract)
    problems.push(...cp)
    if (contract) {
      if (contract.baseSha && !state.baseSha.startsWith(contract.baseSha)) problems.push(`contract.md says Base @ ${contract.baseSha}, the loop's base is ${state.baseSha.slice(0, 7)}`)
      problems.push(...sliceProblems(slicesOf(state.dir), contract))
      problems.push(...skillProblems(state.dir, contract))
      problems.push(...suiteRowProblems(state, contract))
      if (!cp.length) problems.push(...redProblems(state, contract))
    }
    // "go" skips Gate 1 once; a contract reopened after the build is always shown to the person.
    const skip = !state.regrilled && state.autonomy && verdict === "CURRENT" && contract?.risk !== undefined && contract.risk <= 1 && contract.door === "two"
    if (!gatePassed(state, 1) && !skip) {
      const g = state.gates["1"]
      if (!g?.asked) problems.push('Gate 1 has not been opened: sdlc gate <key> 1 "<summary>", ask in your reply, end your turn')
      else if (!g.answer) problems.push("Gate 1 has no answer from the person yet: end your turn and wait")
      else problems.push(`the person's answer is not a clear yes ("${g.answer.slice(0, 80)}"): act on it, then ask the next round`)
    }
    if (skip && !gatePassed(state, 1)) note = `${note ? `${note}; ` : ""}Gate 1 skipped: go, CURRENT, R${contract.risk}, two-way door`
  }
  if (to === "VERIFY") {
    if (path.resolve(cwd) !== path.resolve(state.tree) && branch !== state.branch) problems.push(`advance from the issue worktree ${state.tree}`)
    if (git(state.tree, ["branch", "--show-current"], "") !== state.branch) problems.push(`the issue worktree is not on ${state.branch}`)
    const dirty = git(state.tree, ["status", "--porcelain"], "").split("\n").filter(Boolean)
    if (dirty.length) problems.push(`uncommitted changes in the issue worktree: ${dirty.slice(0, 5).join("; ")}`)
    if (!Number(git(state.tree, ["rev-list", "--count", `${state.baseSha}..HEAD`], "0"))) problems.push(`no commits on top of ${state.baseSha.slice(0, 7)}`)
    if (state.approved && contract?.hash !== state.approved) problems.push("contract.md changed after Gate 1: the contract changes only at a gate (sdlc advance <key> GRILL, then Gate 1)")
    const slices = slicesOf(state.dir) ?? []
    for (const s of sliceStatus(state, slices).values()) if (s.status !== "merged") problems.push(`slice ${s.id} (${s.title}) is ${s.status}, not merged into ${state.branch}`)
    const left = worktreeList(state.root).filter((dir) => dir.startsWith(`${state.tree}--`))
    if (left.length) problems.push(`slice worktrees still exist: ${left.join(", ")} (git worktree remove them once merged)`)
  }
  if (to === "PUBLISH" || (from === "VERIFY" && to === "MERGE-READY")) problems.push(...verifyProblems(state, head))
  if (to === "CI") {
    const pushed = git(state.tree, ["ls-remote", "--heads", "origin", state.branch], "").split(/\s/)[0]
    if (pushed !== head) problems.push(`origin/${state.branch} is not at HEAD ${head.slice(0, 7)}: push first`)
    if (!prNumber(state.dir)) problems.push('no "PR: #<n>" line in the ledger')
  }
  if (from === "CI" && to === "MERGE-READY") {
    const pr = prNumber(state.dir)
    const view = pr && gh(state.tree, ["pr", "view", pr, "--json", "isDraft,mergeable,headRefOid,statusCheckRollup"])
    if (!view) problems.push("could not read the PR with gh: merge-ready needs its checks read, not assumed")
    else {
      const data = JSON.parse(view)
      if (data.headRefOid && data.headRefOid !== head) problems.push("the PR's head is not the issue worktree's HEAD")
      if (data.isDraft) problems.push("the PR is still a draft")
      if (data.mergeable === "CONFLICTING") problems.push("the PR conflicts with its base")
      for (const check of (data.statusCheckRollup ?? []).filter((c) => !["SUCCESS", "SKIPPED", "NEUTRAL"].includes((c.conclusion || c.state || c.status || "").toUpperCase())).slice(0, 8))
        problems.push(`check ${check.name ?? check.context}: ${check.conclusion || check.state || check.status}`)
    }
    if (verifyProblems(state, head).length) problems.push("the last verify is not a clean pass for HEAD: verify again")
  }
  if (to === "FEEDBACK" && !state.gates["2"]?.asked) problems.push("Gate 2 has not been opened")
  if (to === "DONE") {
    const stopped = from === "GROUND-TRUTH" && verdict && STOP_VERDICTS.includes(verdict)
    const said = state.gates["2"]?.answer || (lastHuman(state.root)?.at ?? 0) > (state.advancedAt ?? 0)
    let merged = false
    if (!stopped && !said) {
      const pr = prNumber(state.dir)
      const view = pr && gh(state.tree, ["pr", "view", pr, "--json", "state"])
      merged = Boolean(view && JSON.parse(view).state === "MERGED")
    }
    if (!stopped && !said && !merged) problems.push("DONE needs a stop verdict, a merged PR, or the person's word since the last stage")
  }

  if (problems.length) {
    appendLedger(state, `refused ${from} → ${to}: ${problems.join(" | ").slice(0, 400)} [guard]`)
    throw new Refusal(`Not moved: ${state.key} stays at ${from}.\n${problems.map((p) => `- ${p}`).join("\n")}`)
  }
  if (from === "GRILL" && to === "BUILD") state.approved = contract.hash
  if (from === "GRILL" && to === "GROUND-TRUTH") delete state.gates["1"]
  if (to === "GRILL" && rank(from) > rank("GRILL")) {
    delete state.gates["1"]
    delete state.gates["2"]
    state.regrilled = (state.regrilled ?? 0) + 1
    note = [note, "contract reopened: a new grilling round, and Gate 1 again"].filter(Boolean).join("; ")
  }
  if (to === "BUILD" && rank(from) > rank("BUILD")) delete state.gates["2"]
  if (to === "DONE") note = [note, tidy(state)].filter(Boolean).join("; ")
  state.stage = to
  state.advancedAt = Date.now()
  state.nudges = 0
  setLedgerStage(state, to, note.slice(0, 300))
  save(state)
  return `${state.key}: ${to}. Next: ${nextNeed(state, cwd)}`
}

// A stopped issue's untouched worktree and branch are removed; work is never.
function tidy(state) {
  const dirty = git(state.tree, ["status", "--porcelain"], "x")
  const ahead = Number(git(state.root, ["rev-list", "--count", `${state.baseSha}..${state.branch}`], "1"))
  if (dirty || ahead) return ""
  git(state.root, ["worktree", "remove", state.tree], "")
  git(state.root, ["branch", "-D", state.branch], "")
  return "untouched worktree removed"
}

// The guard runs the suite itself; a must-not-change row that is the whole
// suite also runs the new tests, which fail with the source put back.
const norm = (cmd) => String(cmd ?? "").replace(/\s+/g, " ").trim()
function suiteRowProblems(state, contract) {
  const suite = state.baseline?.none ? "" : norm(state.baseline?.suite)
  if (!suite) return []
  return contract.commandRows
    .filter((row) => row.kind === "K" && norm(row.command) === suite)
    .map((row) => `${row.id} is the whole suite, which the guard already runs; with the source put back the new tests in it fail by design. Pin the behaviour that must not change with named tests or a command`)
}

function redProblems(state, contract) {
  const red = state.red
  if (!red || red.hash !== redHash(state, contract)) return ["the criteria have not been run at BASE for this contract: sdlc red <key>"]
  const problems = []
  if (red.problem) problems.push(`sdlc red could not run: ${red.problem}`)
  for (const row of contract.commandRows) {
    const r = red.rows[row.id]
    if (!r) continue
    if (row.kind === "C" && r.pass && contract.type !== "refactor") problems.push(`${row.id} already passes at BASE: it is already true (PARTLY DONE?) or its check cannot tell the change apart`)
    if (row.kind === "K" && !r.pass) problems.push(`${row.id} fails at BASE, so it is not behaviour that must not change`)
  }
  if (contract.type === "bug") {
    const r = red.rows[contract.repro]
    if (r && (r.pass || (r.missing ?? checks.missingCommand(r)))) problems.push(`${contract.repro} does not reproduce the bug at BASE (${r.pass ? "it passes" : "the command itself is missing"}): a bug's repro runs today, red (diagnosing-bugs, Phase 1)`)
  }
  return problems
}

function verifyProblems(state, head) {
  const problems = []
  const last = state.verify.at(-1)
  if (!last) return ["not verified: sdlc verify <key>"]
  if (last.head !== head) return [`the last verify was for ${last.head.slice(0, 7)}, HEAD is ${head.slice(0, 7)}: sdlc verify again`]
  if (!last.ok) problems.push(`verify ${last.round} has ${last.problems.length} problem(s): ${last.problems.slice(0, 3).join("; ")}`)
  const contract = contractOf(state.dir)
  if (state.approved && contract?.hash !== state.approved) problems.push("contract.md changed after Gate 1: the contract changes only at a gate (sdlc advance <key> GRILL, then Gate 1)")
  if (last.contract !== state.approved && state.approved) problems.push("the last verify ran a different contract than the approved one: sdlc verify again")
  const round = path.join(state.dir, "evidence", `verify-${last.round}`)
  const review = read(path.join(round, "review.md"))
  if (!review) problems.push(`no evidence/verify-${last.round}/review.md: run the code-review skill (both axes) on this commit`)
  else {
    const commit = review.match(/^\W*Commit\W*\s*([0-9a-f]{7,40})/im)?.[1]
    if (!commit || !head.startsWith(commit)) problems.push(`review.md is not for HEAD ${head.slice(0, 7)} (its "Commit:" line)`)
    for (const axis of ["Standards", "Spec"]) if (!new RegExp(`^#+\\s*${axis}\\b`, "im").test(review)) problems.push(`review.md has no "## ${axis}" section`)
    const reviewers = (skillsOf(state.dir)?.rows ?? []).filter((row) => row.decisions.includes("review"))
    for (const row of reviewers) if (!review.includes(row.name)) problems.push(`skill ${row.name} is marked review, but review.md does not show its findings (it is a Standards source)`)
  }
  if (contract?.risk === 2 && !/^Findings:/m.test(read(path.join(round, "security.md")) ?? "")) problems.push(`R2: no evidence/verify-${last.round}/security.md with a "Findings:" line from ${LOOP}-security`)
  const text = ledger(state.dir)
  for (const id of last.survivors ?? []) if (!new RegExp(`^- \\S+ Survivor ${id}:`, "m").test(text)) problems.push(`part ${id} of the change survives every check: add a test that notices it, or log "Survivor ${id}: <why it needs none>"`)
  return problems
}

export function log(cwd, key, text) {
  const state = resolve(cwd, key)
  if (!text) throw new Refusal("nothing to log")
  if (/\[guard\]/.test(text) || /^\s*(stage |Gate \d|refused |autopilot |Verify \d|Red:|Baseline:)/i.test(text)) throw new Refusal("stage, gate, baseline, red and verify lines are written by the guard itself")
  appendLedger(state, text.replace(/\s+/g, " ").slice(0, 600))
  return "logged"
}

// ── The clean room, run by the guard ───────────────────────────────────
export function baseline(cwd, key, { setup, build, suite, none }) {
  const state = resolve(cwd, key)
  if (!["GROUND-TRUTH", "GRILL"].includes(state.stage)) throw new Refusal(`the baseline is taken at GROUND-TRUTH; ${state.key} is at ${state.stage}`)
  if (none) {
    state.baseline = { none: String(none).slice(0, 200), setup, build, at: Date.now() }
    appendLedger(state, `Baseline: no suite — ${state.baseline.none} [guard]`)
    save(state)
    return "Recorded: no runnable suite. Say so at Gate 1; VERIFY will run only the contract's rows."
  }
  if (!suite) throw new Refusal('baseline needs the suite command after --, or --none "<why>"')
  const r = checks.baseline(state.root, state.baseSha, { setup, build, suite }, path.join(state.dir, "evidence", "baseline.log"))
  state.baseline = { ok: r.ok, setup, build, suite, exit: r.exit, problem: r.problem, at: Date.now() }
  appendLedger(state, `Baseline: ${r.ok ? "suite passes" : `RED — ${r.problem}`} at ${state.baseSha.slice(0, 7)} (${suite}) [guard]`)
  save(state)
  return r.ok ? `Baseline at ${state.baseSha.slice(0, 7)}: the suite passes.` : `Baseline at ${state.baseSha.slice(0, 7)}: ${r.problem}.\n${r.out ?? ""}\nDeselect the known failures in the suite command, name them in reality.md, and baseline again.`
}

export function redRun(cwd, key) {
  const state = resolve(cwd, key)
  if (state.stage !== "GRILL") throw new Refusal(`sdlc red runs at GRILL, before Gate 1; ${state.key} is at ${state.stage}`)
  if (!state.baseline) throw new Refusal("no baseline yet")
  const contract = contractOf(state.dir)
  const cp = contractProblems(contract)
  if (cp.length) throw new Refusal(`fix the contract first:\n${cp.map((p) => `- ${p}`).join("\n")}`)
  const rows = checkRows(contract).filter((r) => r.kind === "C" || r.kind === "K")
  const r = checks.red(state.root, state.baseSha, rows, state.baseline, path.join(state.dir, "evidence", "red.log"))
  state.red = { hash: redHash(state, contract), rows: r.rows, problem: r.problem, at: Date.now() }
  save(state)
  const problems = [...suiteRowProblems(state, contract), ...redProblems(state, contract)]
  const table = rows.map((row) => `| ${row.id} | ${r.rows[row.id] ? (r.rows[row.id].pass ? "passes" : "fails") : "—"} (exit ${r.rows[row.id]?.exit ?? "?"}) | ${row.kind === "C" ? (contract.type === "refactor" ? "either" : "fail") : "pass"} |`)
  appendLedger(state, `Red: ${rows.length} row(s) at ${state.baseSha.slice(0, 7)}, ${problems.length ? `${problems.length} problem(s)` : "as expected"} [guard]`)
  return [`At BASE ${state.baseSha.slice(0, 7)} (log: evidence/red.log):`, "| Row | At BASE | Expected |", "|---|---|---|", ...table, "", problems.length ? `Problems:\n${problems.map((p) => `- ${p}`).join("\n")}` : "Every criterion is red today and every must-not-change row holds. Show this table at Gate 1."].join("\n")
}

export function verify(cwd, key) {
  const state = resolve(cwd, key)
  if (state.stage !== "VERIFY") throw new Refusal(`sdlc verify runs at VERIFY; ${state.key} is at ${state.stage}`)
  const dirty = git(state.tree, ["status", "--porcelain"], "").split("\n").filter(Boolean)
  if (dirty.length) throw new Refusal(`commit first: ${dirty.slice(0, 5).join("; ")}`)
  if (state.verify.length >= VERIFY_LIMIT && !state.verify.at(-1).ok)
    throw new Refusal(`${VERIFY_LIMIT} verify rounds without a pass: that is a contract you cannot meet as written. Stop and show your human partner the failing rows and your proposal.`)
  const contract = contractOf(state.dir)
  const head = git(state.tree, ["rev-parse", "HEAD"])
  const round = state.verify.length + 1
  const logDir = path.join(state.dir, "evidence", `verify-${round}`)
  const result = checks.verify(state.root, {
    base: state.baseSha,
    head,
    rows: checkRows(contract),
    setup: state.baseline?.setup,
    build: state.baseline?.build,
    suite: state.baseline?.none ? undefined : state.baseline?.suite,
    type: contract.type,
    testGlobs: contract.tests,
    allow: contract.allow,
    logDir,
  })
  const report = checks.reportText(state.key, round, result, checkRows(contract))
  fs.writeFileSync(path.join(logDir, "report.md"), report)
  const caught = result.hunks.filter((h) => h.caught).length
  const rows = Object.fromEntries(Object.entries(result.rows).map(([id, r]) => [id, { pass: r.pass, bites: result.bite[id]?.ok }]))
  state.verify.push({ round, head, ok: result.ok, problems: result.problems, rows, survivors: result.survivors, hunks: result.hunks.length, caught, contract: contract.hash, at: Date.now() })
  appendLedger(state, `Verify ${round}: ${head.slice(0, 7)} — ${result.ok ? "pass" : `${result.problems.length} problem(s)`}; load-bearing ${caught}/${result.hunks.length}${result.survivors.length ? `, survivors ${result.survivors.join(" ")}` : ""} [guard]`)
  save(state)
  return report
}

export function frontier(cwd, key) {
  const state = resolve(cwd, key)
  const slices = slicesOf(state.dir)
  if (!slices?.length) throw new Refusal("no slices.md")
  const table = [...sliceStatus(state, slices).values()]
  const ready = table.filter((s) => s.status === "ready")
  return [
    "| Slice | Title | Blocked by | Delivers | Status |",
    "|---|---|---|---|---|",
    ...table.map((s) => `| ${s.id} | ${s.title} | ${s.blockedBy.join(", ") || "none"} | ${s.delivers.join(", ")} | ${s.status} |`),
    "",
    slices.length === 1
      ? `One slice: build it yourself in ${state.tree} with the tdd skill.`
      : ready.length
        ? `Ready now: ${ready.map((s) => s.id).join(", ")}. Run sdlc slice <key> <id> for each, then start one implementer per slice, all in one message, in the background.`
        : table.every((s) => s.status === "merged")
          ? "Every slice is merged. Remove the slice worktrees, then advance to VERIFY."
          : "Nothing ready: wait for the slices being built.",
  ].join("\n")
}

export function slice(cwd, key, id) {
  const state = resolve(cwd, key)
  if (state.stage !== "BUILD") throw new Refusal(`slices are built at BUILD; ${state.key} is at ${state.stage}`)
  const slices = slicesOf(state.dir) ?? []
  if (slices.length < 2) throw new Refusal("one slice: build it in the issue worktree itself")
  const sid = String(id ?? "").padStart(2, "0")
  const s = sliceStatus(state, slices).get(sid)
  if (!s) throw new Refusal(`no slice ${sid} in slices.md`)
  if (s.status === "merged") throw new Refusal(`slice ${sid} is already merged`)
  if (s.status === "blocked") throw new Refusal(`slice ${sid} is blocked by ${s.blockedBy.join(", ")}: merge those first`)
  const tree = sliceTree(state, sid)
  if (!fs.existsSync(tree)) {
    const from = git(state.tree, ["rev-parse", "HEAD"])
    if (exists(state.root, s.branch)) git(state.root, ["worktree", "add", "--quiet", tree, s.branch])
    else git(state.root, ["worktree", "add", "--quiet", "-b", s.branch, tree, from])
    state.slices[sid] = { from, at: Date.now() }
    save(state)
    appendLedger(state, `Slice ${sid}: started at ${from.slice(0, 7)} in ${tree} [guard]`)
  }
  return [
    `Slice ${sid}: ${s.title}`,
    `Worktree: ${tree}`,
    `Branch: ${s.branch} (from ${state.branch} @ ${(state.slices[sid]?.from ?? "").slice(0, 7)})`,
    `Integration branch: ${state.branch} (worktree ${state.tree})`,
    `Contract: ${path.join(state.dir, "contract.md")} — this slice delivers ${s.delivers.join(", ")}`,
    `Slices: ${path.join(state.dir, "slices.md")}`,
    `Skills to load: ${s.skills.length ? s.skills.join(", ") : "none"}`,
  ].join("\n")
}

function worktreeList(root) {
  return git(root, ["worktree", "list", "--porcelain"], "")
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice(9))
}

// ── Hooks: what the person says, what the model tries, when it stops ───
export function humanSaid(cwd, text, at = Date.now()) {
  let root
  try {
    root = repoRoot(cwd)
  } catch {
    return []
  }
  const said = { text: String(text ?? "").trim(), at, asked: ASKED.test(String(text ?? "").trim()) }
  writeJson(humanFile(root), said)
  if (said.text.startsWith("/")) return []
  const states = active(root)
  const open = states.filter((state) => openGate(state) && said.at >= openGate(state)[1].asked)
  const named = open.filter((state) => new RegExp(`(^|[^A-Za-z0-9])#?${escape(state.key)}([^A-Za-z0-9]|$)`, "i").test(said.text))
  const batches = new Set(open.map((state) => openGate(state)[1].batch))
  const targets = open.length <= 1 ? open : named.length ? named : batches.size === 1 && !batches.has(undefined) ? open : []
  const answered = []
  for (const state of states) {
    if (targets.includes(state))
      for (const [n, g] of Object.entries(state.gates)) {
        if (!g || g.answer || said.at < g.asked) continue
        g.answer = said.text.slice(0, 500)
        g.at = said.at
        appendLedger(state, `Gate ${n}: answered by the person — "${g.answer.replace(/\s+/g, " ").slice(0, 200)}" [guard]`)
        answered.push(`${state.key} Gate ${n}`)
      }
    state.nudges = 0
    save(state)
  }
  return answered
}

const SEGMENT = /\s*(?:&&|\|\||;|\||\n|\$\(|`)\s*/
export function commands(line) {
  return String(line)
    .split(SEGMENT)
    .map((part) => part.trim().replace(/^\(+|\)+$/g, "").replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/, "").replace(/^(?:sudo|command|exec|env|time|nohup)\s+/, ""))
    .filter(Boolean)
}

const DOMAIN_DOCS = /(^|\/)(GLOSSARY|GLOSSARY-MAP|CONTEXT|CONTEXT-MAP)\.md$|(^|\/)docs\/adr\//
const REPORT = new RegExp(`\\.${LOOP}/[^/]+/evidence/`)
const YOURS = /evidence\/(?:verify-\d+\/(?:review|security)\.md|ci-[\w.-]+\.log)$/

export function guard(cwd, action, resources) {
  let root
  try {
    root = repoRoot(cwd)
  } catch {
    return undefined
  }
  const states = active(root)
  if (!states.length) return undefined
  const branch = branchOf(cwd)
  const mine = ownerOf(states, branch)
  const scoped = mine.length ? mine : states
  const early = scoped.filter((state) => rank(state.stage) < rank("BUILD"))
  const bases = [...new Set(states.map(baseName).filter(Boolean))]
  const home = stateHome()
  const deny = (message) => ({ deny: true, message: `${LOOP}: ${message}` })
  const names = (list) => list.map((s) => `${s.key} is at ${s.stage}`).join(", ")

  if (action === "edit") {
    for (const file of resources) {
      const abs = path.resolve(cwd, file)
      if (abs.startsWith(home)) return deny("the guard's own state is not edited by hand.")
      if (REPORT.test(abs) && !YOURS.test(abs)) return deny("evidence is written by the guard (sdlc baseline, red, verify); only review.md and security.md in a verify round, and CI logs, are yours to write.")
      const inside = [root, ...worktreeList(root)].some((dir) => abs === dir || abs.startsWith(`${dir}/`))
      if (!inside || abs.startsWith(`${loopDir(root)}/`) && !abs.startsWith(`${loopDir(root)}/worktrees/`)) continue
      if (DOMAIN_DOCS.test(abs)) continue
      if (early.length) return deny(`no edits to the code before Gate 1 is passed (${names(early)}): ${file}. During grilling only GLOSSARY.md and ADRs change.`)
    }
    return undefined
  }

  for (const raw of resources) {
    let at = cwd
    for (const command of commands(raw)) {
      const cd = command.match(/^cd\s+("[^"]+"|'[^']+'|\S+)\s*$/)
      if (cd) {
        at = path.resolve(at, cd[1].replace(/^["']|["']$/g, "").replace(/^~(?=\/|$)/, os.homedir()))
        continue
      }
      if (command.includes(home) || new RegExp(`${LOOP}/[0-9a-f]{16}`).test(command)) return deny("the guard's own state is not changed by hand.")
      if (/\bsdlc(\.mjs)?\s+hook\b/.test(command)) return deny("hook entry points are for the host, not for commands.")
      if (REPORT.test(raw) && /(>|\btee\b|\bcp\b|\bmv\b|\bsed\s+-i|\bdd\b|\bperl\b|\bln\b|\btouch\b|\brm\b|\btruncate\b)/.test(raw) && !/\b(review|security)\.md\b|\bci-[\w.-]+\.log\b/.test(raw))
        return deny("the guard writes the verify evidence itself; only review.md, security.md and CI logs are yours to write there.")
      const targetOf = (text) => {
        const named = states.filter((s) => s.branch && new RegExp(`(^|[\\s:/])${escape(s.branch)}($|\\s)`).test(text))
        const pr = text.match(/\b(?:pr\s+merge|pulls\/)\s*(\d+)/)?.[1]
        const byPr = pr ? states.filter((s) => prNumber(s.dir) === pr) : []
        return byPr.length ? byPr : named.length ? named : states
      }
      if (/^git\b.*\bpush\b/.test(command) && /(\s--force\b|\s-f\b|\s--force-with-lease\b|\s\+\S)/.test(command)) return deny("force-pushes are not part of the loop: merge the base in and push normally.")
      if (/^gh\s+pr\s+merge\b|^gh\s+api\b.*\/pulls\/\d+\/merge\b|^gh\s+api\b.*\/merges\b|^glab\s+mr\s+merge\b/.test(command)) {
        const targets = targetOf(command)
        if (!targets.every((s) => gatePassed(s, 2))) return deny(`merging needs the person's yes at Gate 2 (${names(targets.filter((s) => !gatePassed(s, 2)))}).`)
      }
      const local = command.match(/^git\s+(?:-C\s+("[^"]+"|'[^']+'|\S+)\s+)?(merge|cherry-pick|am|update-ref|branch|push|commit|reset|rebase)\b(.*)$/)
      if (!local) {
        if (/^gh\s+pr\s+ready\b|^gh\s+api\b.*ready_for_review/.test(command) && scoped.some((s) => rank(s.stage) < rank("CI"))) return deny("the PR leaves draft only after VERIFY passed and the branch is published.")
        continue
      }
      const where = local[1] ? path.resolve(at, local[1].replace(/^["']|["']$/g, "")) : at
      const here = where === cwd ? branch : branchOf(where)
      const verb = local[2]
      const rest = local[3]
      const owners = ownerOf(states, here)
      if (verb === "push") {
        if (bases.some((b) => new RegExp(`(\\s|:)(refs/heads/)?${escape(b)}(\\s|$)`).test(` ${rest} `))) {
          if (!states.every((s) => gatePassed(s, 2))) return deny("pushing to the base branch is a merge: it needs the person's yes at Gate 2.")
          continue
        }
        const named = states.filter((s) => s.branch && new RegExp(`(\\s|:)${escape(s.branch)}(--\\d+)?(\\s|$)`).test(` ${rest} `))
        const pending = (named.length ? named : owners.length ? owners : scoped).filter((s) => rank(s.stage) < rank("PUBLISH"))
        if (pending.length) return deny(`a push waits for PUBLISH (${names(pending)}): the guard verifies first.`)
        continue
      }
      if (["merge", "cherry-pick", "am"].includes(verb) && bases.includes(here)) {
        const targets = targetOf(rest)
        if (!targets.every((s) => gatePassed(s, 2))) return deny(`git ${verb} on ${here} changes the base branch: that is a merge, and it needs the person's yes at Gate 2.`)
      }
      if ((verb === "update-ref" || (verb === "branch" && /\s-(f|M|C|-force)\b/.test(` ${rest}`))) && bases.some((b) => new RegExp(`(^|\\s|/)${escape(b)}(\\s|$)`).test(rest))) {
        if (!states.every((s) => gatePassed(s, 2))) return deny(`moving ${bases.join(", ")} is a merge: it needs the person's yes at Gate 2.`)
      }
      if ((verb === "reset" || verb === "rebase") && bases.includes(here) && !states.every((s) => gatePassed(s, 2))) return deny(`git ${verb} on ${here} rewrites the base branch.`)
      if (verb === "commit") {
        if (bases.includes(here)) return deny(`no commits on the base branch ${here} while an issue is in the loop (${names(states)}): commit in the issue's worktree.`)
        const gated = (owners.length ? owners : scoped).filter((s) => rank(s.stage) < rank("BUILD"))
        if (gated.length) return deny(`no commits before Gate 1 is passed (${names(gated)}).`)
      }
    }
  }
  return undefined
}

export function idle(cwd, { background = false } = {}) {
  let root
  try {
    root = repoRoot(cwd)
  } catch {
    return undefined
  }
  if (background) return undefined
  const said = lastHuman(root)
  if (said?.asked && !said.reminded && !all(root).some((state) => (state.startedAt ?? 0) >= said.at)) {
    writeJson(humanFile(root), { ...said, reminded: true })
    return `[${LOOP}] You were asked to run the loop ("${said.text.slice(0, 120)}"), but no issue was started with the guard. Load the ${LOOP} skill (${path.join(path.dirname(SCRIPTS), "SKILL.md")}) and follow it from the start: its first step is \`node ${path.join(SCRIPTS, "sdlc.mjs")} start <key> "<title>"\`. If you already finished, or stopped because Matt Pocock's skills or the repository's setup are missing, say so in one line and end your turn.`
  }
  const states = active(root)
  if (!states.length || states.some(openGate)) return undefined
  const mine = ownerOf(states, branchOf(cwd))
  const target = (mine.length ? mine : states).find((state) => (state.nudges ?? 0) < NUDGE_LIMIT && state.stage !== "CI")
  if (!target) return undefined
  target.nudges = (target.nudges ?? 0) + 1
  appendLedger(target, `autopilot nudge ${target.nudges}/${NUDGE_LIMIT} at ${target.stage} [guard]`)
  save(target)
  return `[${LOOP}] ${target.key} is at ${target.stage} and nothing is waiting on the person. Next: ${nextNeed(target, cwd)}. Continue the loop. If a subagent or background command you started is still running, end your turn and wait for it; do not do its work. If only the person can decide what comes next, say so in one line and end your turn.${target.nudges === NUDGE_LIMIT ? " This is the last automatic nudge at this stage." : ""}`
}

// ── The time report ────────────────────────────────────────────────────
export function report(cwd, key) {
  const state = resolve(cwd, key)
  const events = ledger(state.dir)
    .split("\n")
    .map((line) => line.match(/^- (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ) (.*)$/))
    .filter(Boolean)
    .map((m) => ({ t: Date.parse(m[1]), e: m[2] }))
  if (!events.length) return "no timed log lines"
  const fmt = (ms) => {
    const s = Math.floor(ms / 1000)
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    return h ? `${h}h${String(m).padStart(2, "0")}m` : `${m}m${String(s % 60).padStart(2, "0")}s`
  }
  const stages = events.filter((ev) => ev.e.startsWith("stage ")).map((ev) => ({ t: ev.t, name: ev.e.split(" ")[1] }))
  const per = new Map()
  stages.forEach((s, i) => {
    const end = stages[i + 1]?.t ?? (["DONE", "MERGE-READY"].includes(s.name) ? s.t : Date.now())
    per.set(s.name, (per.get(s.name) ?? 0) + end - s.t)
  })
  let waits = 0
  let ask
  for (const ev of events) {
    const g = ev.e.match(/^(Gate \d)\b.*\basked\b/)
    if (g) ask = { gate: g[1], t: ev.t }
    else if (ask && ev.e.startsWith(`${ask.gate}: answered`)) {
      waits += ev.t - ask.t
      ask = undefined
    }
  }
  const count = (re) => events.filter((ev) => re.test(ev.e)).length
  const mr = events.find((ev) => /^stage MERGE-READY\b/.test(ev.e))
  const total = (mr?.t ?? Date.now()) - events[0].t
  const contract = contractOf(state.dir)
  const slices = slicesOf(state.dir) ?? []
  const last = state.verify.at(-1)
  const sRows = contract?.rows.filter((r) => r.kind === "S") ?? []
  const failedOnce = (id) => state.verify.slice(0, -1).some((v) => v.problems.some((p) => p.startsWith(`${id} `)))
  return [
    sRows.length ? `Your skills: ${sRows.filter((r) => failedOnce(r.id)).map((r) => `${r.id} ${r.skill} caught something`).join(", ") || "caught nothing this time"}; passed first time: ${sRows.filter((r) => !failedOnce(r.id)).map((r) => `${r.id} ${r.skill}`).join(", ") || "none"}.` : undefined,
    last ? `Load-bearing: ${last.caught}/${last.hunks} changed parts caught by a check${last.survivors?.length ? `; survivors ${last.survivors.join(", ")}` : ""}.` : undefined,
    "",
    "| Stage | Time |",
    "|---|---|",
    ...[...per].map(([name, ms]) => `| ${name} | ${fmt(ms)} |`),
    "",
    `${state.key}: ${mr ? "start to merge-ready" : "elapsed so far"} ${fmt(total)}, of which waiting on a person ${fmt(waits)}${ask ? ` (+ ${fmt(Date.now() - ask.t)} still waiting at ${ask.gate})` : ""}; agent time ${fmt(Math.max(total - waits, 0))}. Grilling rounds ${state.rounds ?? 0}, slices ${slices.length}, verify rounds ${state.verify.length}, CI rounds ${count(/^CI \d+:/)}, rulings ${count(/^Ruling:/)}, refused advances ${count(/^refused /)}, autopilot nudges ${count(/^autopilot nudge/)}.`,
  ]
    .filter((line) => line !== undefined)
    .join("\n")
}
