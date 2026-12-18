import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const STAGES = ["INTAKE", "GROUND-TRUTH", "SHAPE", "PLAN", "BUILD", "VERIFY", "PUBLISH", "CI", "MERGE-READY", "FEEDBACK", "DONE"]
const GO_VERDICTS = ["CURRENT", "DRIFTED", "PARTLY DONE"]
const STOP_VERDICTS = ["DONE", "DUPLICATE", "IN FLIGHT", "CANNOT REPRODUCE"]
const NEGATIVE = /^\s*(no\b|nope|nein|stop|wait|hold|don'?t|do not|not yet|change|reject|cancel|abort|nicht|warte)/i
const AFFIRM = /(^|[^a-z])(yes|yep|yeah|yup|ja|jep|ok|okay|approved?|approves|lgtm|looks good|looks right|go ahead|go|ship it|merge it|merge|sounds good|do it|passt|einverstanden|agreed|fine|correct)([^a-z]|$)|👍|✅/i
export const NUDGE_LIMIT = 3

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z")
const rank = (stage) => STAGES.indexOf(stage)
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

export class Refusal extends Error {}

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url))
const SHIP = /^\/(?:[\w-]+:)?ai-sdlc-superpowers\b|use the `?ai-sdlc-superpowers`? skill/i

function git(cwd, args, fallback) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "ignore"] }).trim()
  } catch {
    if (fallback !== undefined) return fallback
    throw new Refusal(`not a git repository, or git ${args[0]} failed, in ${cwd}`)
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
  return path.join(xdg, "ai-sdlc-superpowers")
}

export function repoRoot(cwd) {
  const common = git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  return common.endsWith("/.git") ? common.slice(0, -5) : git(cwd, ["rev-parse", "--show-toplevel"])
}

const repoHome = (root) => path.join(stateHome(), createHash("sha256").update(root).digest("hex").slice(0, 16))
const stateFile = (root, key) => path.join(repoHome(root), `${key}.json`)
const humanFile = (root) => path.join(repoHome(root), "human.json")
export const issueDir = (root, key) => path.join(root, ".superpowers", "sdlc", key)

export function validKey(key) {
  return typeof key === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(key)
}

function appendLedger(state, text) {
  fs.appendFileSync(path.join(state.dir, "ledger.md"), `- ${now()} ${text}\n`)
}

function setLedgerStage(state, stage, note) {
  const file = path.join(state.dir, "ledger.md")
  fs.writeFileSync(file, (read(file) ?? "").replace(/^Stage: .*$/m, `Stage: ${stage}`))
  appendLedger(state, `stage ${stage}${note ? ` — ${note}` : ""} [guard]`)
}

function save(state) {
  writeJson(stateFile(state.root, state.key), state)
}

export function load(root, key) {
  return readJson(stateFile(root, key))
}

export function all(root) {
  let names = []
  try {
    names = fs.readdirSync(repoHome(root)).filter((name) => name.endsWith(".json") && name !== "human.json")
  } catch {}
  return names.map((name) => readJson(path.join(repoHome(root), name))).filter(Boolean)
}

const active = (root) => all(root).filter((state) => state.stage !== "DONE")

function verdictOf(dir) {
  const text = read(path.join(dir, "reality.md"))
  if (!text) return undefined
  const found = [...text.matchAll(/^[\s>*_#-]*verdict[*_\s]*[:\-—]+[*_\s]*([A-Za-z][A-Za-z ]*?)[*_\s]*(?:[—–(:.-]|$)/gim)]
  const last = found.at(-1)?.[1]?.trim().toUpperCase()
  return [...GO_VERDICTS, ...STOP_VERDICTS].find((verdict) => verdict === last)
}

function contractOf(dir) {
  const text = read(path.join(dir, "contract.md"))
  if (!text) return undefined
  const risk = text.match(/^\W*Risk\W*:\W*R([012])/m)?.[1]
  const lane = text.match(/^\W*Lane\W*:\W*(EXPRESS|STANDARD|FULL)/m)?.[1]
  const base = text.match(/^\W*Base\W*:\W*([^\s@`*]+)\s*@\s*`?([0-9a-f]{7,40})/m)
  const rows = text.split("\n").filter((line) => /^\|\s*\**C\d+\**\s*\|/.test(line))
  const skillRows = text
    .split("\n")
    .filter((line) => /^\|\s*\**S\d+\**\s*\|/.test(line))
    .map((line) => {
      const cells = cellsOf(line)
      return { id: cells[0], skill: cells.at(-1), manual: /\bmanual:/i.test(line) }
    })
  const checked = [...rows.filter((line) => !/\bmanual:/i.test(line)).map((line) => cellsOf(line)[0]), ...skillRows.filter((row) => !row.manual).map((row) => row.id)]
  return { risk: risk === undefined ? undefined : Number(risk), lane, base: base?.[1], baseSha: base?.[2], rows, skillRows, checked }
}

const cellsOf = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.replace(/[*`]/g, "").trim())

// The person's own skills. The loop's own skills are "core": it already runs them.
export const CORE_SKILLS = new Set([
  "ai-sdlc-superpowers", "using-superpowers", "brainstorming", "writing-plans", "executing-plans",
  "subagent-driven-development", "test-driven-development", "systematic-debugging",
  "verification-before-completion", "diagnosing-superpowers", "requesting-code-review", "receiving-code-review",
  "using-git-worktrees", "finishing-a-development-branch", "dispatching-parallel-agents", "writing-skills",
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
    if (depth > 6) return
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

export function findSkills(root, repos = []) {
  const found = new Map()
  for (const folder of skillFolders(root, repos)) {
    let entries = []
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const file = path.join(folder, entry.name, "SKILL.md")
      const text = read(file)
      if (!text) continue
      const meta = frontmatter(text)
      const name = (meta.name || entry.name).trim()
      if (found.has(name)) continue
      found.set(name, {
        name,
        description: (meta.description ?? "").replace(/\s+/g, " ").replace(/\|/g, "/"),
        manualOnly: /^true$/i.test(meta["disable-model-invocation"] ?? ""),
        hint: meta["sdlc-role"],
        source: file,
      })
    }
  }
  return [...found.values()]
}

function skillsOf(dir) {
  const text = read(path.join(dir, "skills.md"))
  if (text === undefined) return undefined
  const rows = text
    .split("\n")
    .filter((line) => /^\|/.test(line.trim()) && !/^\|[\s|:-]*$/.test(line.trim()))
    .map(cellsOf)
    .filter((cells) => cells[0] && cells[0] !== "Skill")
    .map((cells) => ({ name: cells[0], decisions: (cells[1] ?? "").toLowerCase().split(/[,+\s]+/).filter(Boolean), why: cells[2] ?? "", cells }))
  return { scanned: /^Scanned:/m.test(text), rows }
}

export function skills(cwd, key, repos = []) {
  const state = resolve(cwd, key)
  if (rank(state.stage) > rank("SHAPE")) throw new Refusal(`skills are chosen before Gate 1; ${state.key} is at ${state.stage}`)
  const before = new Map((skillsOf(state.dir)?.rows ?? []).map((row) => [row.name, row]))
  const list = findSkills(state.root, repos)
  const rows = list.map((skill) => {
    const kept = before.get(skill.name)
    const decision = CORE_SKILLS.has(skill.name) ? "core" : kept?.cells[1] || "?"
    const why = kept?.cells[2] || (skill.hint ? `hint: ${skill.hint}` : "")
    const description = `${skill.manualOnly ? "(manual only) " : ""}${skill.description}`.slice(0, 200)
    return `| ${skill.name} | ${decision} | ${why} | ${description} | ${skill.source} |`
  })
  const extra = [...before.values()].filter((row) => !list.some((skill) => skill.name === row.name)).map((row) => `| ${row.cells.join(" | ")} |`)
  const text = [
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
  ].join("\n")
  fs.writeFileSync(path.join(state.dir, "skills.md"), text)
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
  for (const row of ruled)
    if (!contract.skillRows.some((s) => s.skill === row.name)) problems.push(`skills.md marks ${row.name} as rules, but no S row in contract.md names it`)
  for (const s of contract.skillRows)
    if (!ruled.some((row) => row.name === s.skill)) problems.push(`${s.id} names ${s.skill || "no skill"}, which skills.md does not mark as rules`)
  return problems
}

function rounds(dir) {
  const evidence = path.join(dir, "evidence")
  let names = []
  try {
    names = fs.readdirSync(evidence).filter((name) => /^verify-\d+$/.test(name))
  } catch {}
  return names.sort((a, b) => Number(a.slice(7)) - Number(b.slice(7))).map((name) => path.join(evidence, name))
}

function latestReport(dir) {
  const evidence = path.join(dir, "evidence")
  let rounds = []
  try {
    rounds = fs.readdirSync(evidence).filter((name) => /^verify-\d+$/.test(name))
  } catch {}
  rounds.sort((a, b) => Number(a.slice(7)) - Number(b.slice(7)))
  const pick = rounds.at(-1)
  return read(pick ? path.join(evidence, pick, "report.md") : path.join(evidence, "report.md"))
}

function reportProblems(text, head) {
  if (!text) return ["no verifier report (evidence/verify-<n>/report.md)"]
  const problems = []
  const commit = text.match(/^\W*Commit\W*\s*([0-9a-f]{7,40})/im)?.[1]
  if (!commit) problems.push('the report has no "Commit: <sha>" line')
  else if (!head.startsWith(commit) && !commit.startsWith(head)) problems.push(`the report is for ${commit.slice(0, 7)}, HEAD is ${head.slice(0, 7)}: verify again`)
  const rows = text.split("\n").filter((line) => line.trim().startsWith("|") && !/^\|[\s|:-]*$/.test(line.trim()))
  for (const line of rows.filter((l) => /\b(FAIL|CANNOT RUN|DOES NOT BITE)\b/.test(l) && !/\bResult\b/.test(l)))
    problems.push(`report row not passing: ${line.trim().slice(0, 160)}`)
  if (!rows.some((line) => /\bBITES\b/.test(line) && !/DOES NOT BITE/.test(line))) problems.push("the report has no BITES row")
  if (!rows.some((line) => /\bPASS\b/.test(line))) problems.push("the report has no PASS row")
  return problems
}

const ledger = (dir) => read(path.join(dir, "ledger.md")) ?? ""
const prNumber = (dir) => ledger(dir).match(/^- \S+ PR:\s*#(\d+)/gm)?.at(-1)?.match(/#(\d+)/)?.[1]
const hasRemote = (cwd) => git(cwd, ["remote"], "").split("\n").filter(Boolean).length > 0
const branchOf = (cwd) => git(cwd, ["branch", "--show-current"], "")
const baseName = (state) => (state.base ?? "").replace(/^origin\//, "")
export const gatePassed = (state, n) => {
  const gate = state.gates?.[String(n)]
  return Boolean(gate?.answer) && !NEGATIVE.test(gate.answer) && AFFIRM.test(gate.answer)
}
const openGate = (state) => Object.entries(state.gates ?? {}).find(([, gate]) => gate?.asked && !gate.answer)

export function lastHuman(root) {
  return readJson(humanFile(root))
}

export function start(cwd, key) {
  if (!validKey(key)) throw new Refusal("key: letters, digits, . _ - only (e.g. gh-42)")
  const root = repoRoot(cwd)
  const dir = issueDir(root, key)
  fs.mkdirSync(path.join(dir, "evidence"), { recursive: true })
  const ignore = path.join(root, ".superpowers", "sdlc", ".gitignore")
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n")
  if (!fs.existsSync(path.join(dir, "ledger.md")))
    fs.writeFileSync(path.join(dir, "ledger.md"), `# SDLC ledger: ${key}\nStage: INTAKE\nStarted: ${now()}\n\n## Log\n- ${now()} stage INTAKE [guard]\n`)
  let state = load(root, key)
  if (state) return { state, resumed: true }
  const said = lastHuman(root)
  const recent = said && Date.now() - said.at < 30 * 60 * 1000
  state = {
    key,
    root,
    dir,
    stage: "INTAKE",
    gates: {},
    autonomy: Boolean(recent && /(^|\s)go[.!]?\s*$/i.test(said.text.trim())),
    base: git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], "") || branchOf(root) || "main",
    advancedAt: Date.now(),
    startedAt: Date.now(),
    nudges: 0,
  }
  save(state)
  appendLedger(state, `Autonomy: ${state.autonomy ? "go (Gate 1 may be skipped for a CURRENT R0/R1 ticket)" : "ask at every gate"} [guard]`)
  return { state, resumed: false }
}

export function resolve(cwd, key) {
  const root = repoRoot(cwd)
  if (key) {
    const state = load(root, key)
    if (!state) throw new Refusal(`${key} is not started: run sdlc start ${key}`)
    return state
  }
  const live = active(root)
  const branch = branchOf(cwd)
  const mine = live.filter((state) => state.branch && state.branch === branch)
  if (mine.length === 1) return mine[0]
  if (live.length === 1) return live[0]
  throw new Refusal(live.length ? `several issues are active (${live.map((s) => s.key).join(", ")}): name the key` : "no issue started here: run sdlc start <key>")
}

export function nextNeed(state, cwd) {
  const contract = contractOf(state.dir)
  switch (state.stage) {
    case "INTAKE":
      return "save the ticket to issue.md, note base, test command and risk, then advance to GROUND-TRUTH"
    case "GROUND-TRUTH":
      return 'finish reality.md with a line "Verdict: <CURRENT|DRIFTED|PARTLY DONE|DONE|DUPLICATE|IN FLIGHT|CANNOT REPRODUCE> — <reason>", then advance to SHAPE, or to DONE for a stop verdict after showing the person the evidence'
    case "SHAPE": {
      const gate = state.gates["1"]
      if (gate?.asked && !gate.answer) return "Gate 1 is waiting on the person: end your turn"
      if (gate?.answer) return `Gate 1 was answered ("${gate.answer.slice(0, 80)}"): if they asked for changes, revise and open the gate again; otherwise create the worktree and branch, then advance to ${contract?.lane === "EXPRESS" ? "BUILD" : "PLAN"}`
      return "run sdlc skills <key> [other repos], decide each skill (references/skills.md), write contract.md (Risk, Lane, Base, C rows, S rows from the skills marked rules), then open Gate 1 and end your turn; with go, a CURRENT R0/R1 ticket may advance without it"
    }
    case "PLAN":
      return "write the plan, then advance to BUILD"
    case "BUILD":
      return "commit the work on the feature branch, leave the tree clean, then advance to VERIFY"
    case "VERIFY":
      return `have the verifier write evidence/verify-<n>/report.md for HEAD, log "Hygiene: …", then advance to ${cwd && hasRemote(cwd) ? "PUBLISH" : "MERGE-READY"}`
    case "PUBLISH":
      return 'push the branch, open the draft PR, log "PR: #<n> <url>", then advance to CI'
    case "CI":
      return "watch CI in the background; when every check is green, mark the PR ready and advance to MERGE-READY"
    case "MERGE-READY": {
      const gate = state.gates["2"]
      if (gate?.asked && !gate.answer) return "Gate 2 (merge) is waiting on the person: end your turn"
      if (gate?.answer) return "Gate 2 was answered: act on it (merge only on a yes), then FEEDBACK or DONE"
      return "post the review brief and the time report, then open Gate 2 and end your turn"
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
  return [`${state.key}: ${state.stage}${state.branch ? ` on ${state.branch}` : ""}`, ...gates, `Next: ${nextNeed(state, cwd)}`].join("\n")
}

export function gate(cwd, key, n, summary) {
  const state = resolve(cwd, key)
  const number = String(n)
  if (number === "1" && state.stage !== "SHAPE") throw new Refusal(`Gate 1 is opened at SHAPE; ${state.key} is at ${state.stage}`)
  if (number === "2" && state.stage !== "MERGE-READY") throw new Refusal(`Gate 2 is opened at MERGE-READY; ${state.key} is at ${state.stage}`)
  if (number !== "1" && number !== "2") throw new Refusal("gate is 1 (contract) or 2 (merge)")
  state.gates[number] = { asked: Date.now(), summary: String(summary ?? "").slice(0, 300) }
  appendLedger(state, `Gate ${number}: asked — ${state.gates[number].summary} [guard]`)
  save(state)
  return `Gate ${number} for ${state.key} is open. Put the question in your reply and end your turn: only the person's next message answers it.`
}

export function advance(cwd, key, to, note = "") {
  const state = resolve(cwd, key)
  const from = state.stage
  const problems = []
  const contract = contractOf(state.dir)
  const verdict = verdictOf(state.dir)
  const remote = hasRemote(cwd)
  const branch = branchOf(cwd)
  const head = git(cwd, ["rev-parse", "HEAD"], "")
  if (!STAGES.includes(to)) throw new Refusal(`unknown stage ${to}: one of ${STAGES.join(", ")}`)
  const allowed = new Set([STAGES[rank(from) + 1], "DONE"].filter(Boolean))
  if (from === "SHAPE") {
    allowed.add("GROUND-TRUTH")
    if (contract?.lane === "EXPRESS") {
      allowed.delete("PLAN")
      allowed.add("BUILD")
    }
  }
  if (from === "VERIFY" && !remote) {
    allowed.delete("PUBLISH")
    allowed.add("MERGE-READY")
  }
  if (["VERIFY", "PUBLISH", "CI", "MERGE-READY", "FEEDBACK"].includes(from)) allowed.add("BUILD")
  if (!allowed.has(to)) problems.push(`${from} → ${to} is not a step of the loop; from ${from}: ${[...allowed].join(", ")}`)

  if (from === "GROUND-TRUTH" && to === "SHAPE") {
    if (!verdict) problems.push('reality.md has no "Verdict: <VERDICT>" line')
    else if (STOP_VERDICTS.includes(verdict)) problems.push(`the verdict is ${verdict}: show the person the evidence and advance to DONE`)
  }
  if (from === "SHAPE" && (to === "PLAN" || to === "BUILD")) {
    if (!contract) problems.push("no contract.md")
    else {
      if (contract.risk === undefined) problems.push('contract.md has no "Risk: R<0|1|2>" line')
      if (!contract.lane) problems.push('contract.md has no "Lane: EXPRESS|STANDARD|FULL" line')
      if (!contract.rows.length) problems.push("contract.md has no criteria rows (| C1 | … |)")
      if (contract.risk === 2 && contract.lane !== "FULL") problems.push("R2 work runs the FULL lane")
      problems.push(...skillProblems(state.dir, contract))
    }
    const skip = state.autonomy && verdict === "CURRENT" && contract?.risk !== undefined && contract.risk <= 1
    if (!gatePassed(state, 1) && !skip) {
      const g = state.gates["1"]
      if (!g?.asked) problems.push("Gate 1 has not been opened: run sdlc gate <key> 1 \"<summary>\", ask in your reply, end your turn")
      else if (!g.answer) problems.push("Gate 1 has no answer from the person yet: end your turn and wait")
      else problems.push(`the person's answer to Gate 1 is not a clear yes ("${g.answer.slice(0, 80)}"): act on what they said, then open the gate again`)
    }
    if (skip && !gatePassed(state, 1)) note = `${note ? `${note}; ` : ""}Gate 1 skipped: go, CURRENT, R${contract.risk}`
  }
  if (to === "VERIFY") {
    const base = contract?.base ?? state.base
    if (!branch) problems.push("HEAD is detached: work on the feature branch")
    else if (base && branch === base.replace(/^origin\//, "")) problems.push(`this checkout is on the base branch ${branch}: the work goes on a feature branch`)
    const dirty = git(cwd, ["status", "--porcelain", "--untracked-files=no"], "").split("\n").filter((line) => line && !line.includes(".superpowers/"))
    if (dirty.length) problems.push(`uncommitted changes: ${dirty.slice(0, 5).join("; ")}`)
    const baseRef = contract?.baseSha ?? base
    if (baseRef && !Number(git(cwd, ["rev-list", "--count", `${baseRef}..HEAD`], "0"))) problems.push(`no commits on top of ${baseRef}`)
  }
  if (to === "PUBLISH" || (from === "VERIFY" && to === "MERGE-READY")) {
    const text = latestReport(state.dir)
    problems.push(...reportProblems(text, head))
    if (text) {
      const passed = new Set(text.split("\n").filter((line) => /^\|/.test(line.trim()) && /\bPASS\b/.test(line)).map((line) => cellsOf(line)[0]))
      const missing = (contract?.checked ?? []).filter((id) => !passed.has(id))
      if (missing.length) problems.push(`the report has no PASS row for ${missing.join(", ")}: every contract check is the verifier's`)
    }
    const reviewers = (skillsOf(state.dir)?.rows ?? []).filter((row) => row.decisions.includes("review"))
    const reviewed = (name) => rounds(state.dir).some((round) => /^Findings:/m.test(read(path.join(round, `skill-${name}.md`)) ?? ""))
    for (const row of reviewers.filter((r) => !reviewed(r.name))) problems.push(`skill ${row.name} is marked review, but no evidence/verify-<n>/skill-${row.name}.md with a "Findings:" line`)
    if (!/^- \S+ Hygiene:/m.test(ledger(state.dir))) problems.push('no "Hygiene: …" line in the ledger (sdlc log <key> "Hygiene: …")')
  }
  if (to === "CI") {
    const pushed = git(cwd, ["ls-remote", "--heads", "origin", branch], "").split(/\s/)[0]
    if (pushed !== head) problems.push(`origin/${branch} is not at HEAD ${head.slice(0, 7)}: push first`)
    if (!prNumber(state.dir)) problems.push('no "PR: #<n>" line in the ledger')
  }
  if (from === "CI" && to === "MERGE-READY") {
    const pr = prNumber(state.dir)
    const view = pr && gh(cwd, ["pr", "view", pr, "--json", "isDraft,mergeable,headRefOid,statusCheckRollup"])
    if (!view) problems.push("could not read the PR with gh: merge-ready needs its checks read, not assumed")
    else {
      const data = JSON.parse(view)
      if (data.headRefOid && data.headRefOid !== head) problems.push("the PR's head is not this checkout's HEAD")
      if (data.isDraft) problems.push("the PR is still a draft")
      if (data.mergeable === "CONFLICTING") problems.push("the PR conflicts with its base")
      for (const check of (data.statusCheckRollup ?? []).filter((c) => !["SUCCESS", "SKIPPED", "NEUTRAL"].includes((c.conclusion || c.state || c.status || "").toUpperCase())).slice(0, 8))
        problems.push(`check ${check.name ?? check.context}: ${check.conclusion || check.state || check.status}`)
    }
    if (reportProblems(latestReport(state.dir), head).length) problems.push("the last verifier report is not a clean pass for HEAD: verify again")
  }
  if (to === "FEEDBACK" && !state.gates["2"]?.asked) problems.push("Gate 2 has not been opened")
  if (to === "DONE") {
    const stopped = from === "GROUND-TRUTH" && verdict && STOP_VERDICTS.includes(verdict)
    const said = state.gates["2"]?.answer || (lastHuman(state.root)?.at ?? 0) > (state.advancedAt ?? 0)
    let merged = false
    if (!stopped && !said) {
      const pr = prNumber(state.dir)
      const view = pr && gh(cwd, ["pr", "view", pr, "--json", "state"])
      merged = Boolean(view && JSON.parse(view).state === "MERGED")
    }
    if (!stopped && !said && !merged) problems.push("DONE needs a stop verdict, a merged PR, or the person's word since the last stage")
  }

  if (problems.length) {
    appendLedger(state, `refused ${from} → ${to}: ${problems.join(" | ").slice(0, 400)} [guard]`)
    throw new Refusal(`Not moved: ${state.key} stays at ${from}.\n${problems.map((p) => `- ${p}`).join("\n")}`)
  }
  if (branch && branch !== baseName(state) && rank(to) >= rank("PLAN") && to !== "DONE") state.branch = branch
  state.stage = to
  state.advancedAt = Date.now()
  state.nudges = 0
  if (from === "SHAPE" && to === "GROUND-TRUTH") delete state.gates["1"]
  if (to === "BUILD" && rank(from) > rank("BUILD")) delete state.gates["2"]
  setLedgerStage(state, to, note.slice(0, 300))
  save(state)
  return `${state.key}: ${to}. Next: ${nextNeed(state, cwd)}`
}

export function log(cwd, key, text) {
  const state = resolve(cwd, key)
  if (!text) throw new Refusal("nothing to log")
  if (/\[guard\]/.test(text) || /^\s*(stage |Gate \d|refused |autopilot )/i.test(text)) throw new Refusal("stage and gate lines are written by the guard itself")
  appendLedger(state, text.replace(/\s+/g, " ").slice(0, 600))
  return "logged"
}

export function humanSaid(cwd, text, at = Date.now()) {
  let root
  try {
    root = repoRoot(cwd)
  } catch {
    return []
  }
  const said = { text: String(text ?? "").trim(), at, ship: SHIP.test(String(text ?? "").trim()) }
  writeJson(humanFile(root), said)
  if (said.text.startsWith("/")) return []
  const states = active(root)
  const open = states.filter((state) => openGate(state) && said.at >= openGate(state)[1].asked)
  const answered = []
  for (const state of states) {
    if (open.length > 1 && open.includes(state) && !new RegExp(`(^|[^A-Za-z0-9])#?${escape(state.key)}([^A-Za-z0-9]|$)`, "i").test(said.text)) continue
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

function worktrees(root) {
  return git(root, ["worktree", "list", "--porcelain"], "")
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice(9))
}

const REPORT = /evidence\/verify-\d+\/report\.md/
const isVerifier = (agent) => /(^|[:/])sdlc-verifier$/.test(String(agent ?? ""))

export function guard(cwd, action, resources, { agent } = {}) {
  let root
  try {
    root = repoRoot(cwd)
  } catch {
    return undefined
  }
  const states = active(root)
  if (!states.length) return undefined
  const branch = branchOf(cwd)
  const mine = states.filter((state) => state.branch && state.branch === branch)
  const scoped = mine.length ? mine : states.filter((state) => !state.branch)
  const early = scoped.filter((state) => rank(state.stage) < rank("PLAN"))
  const bases = [...new Set(states.map(baseName).filter(Boolean))]
  const home = stateHome()
  const deny = (message) => ({ deny: true, message: `ai-sdlc-superpowers: ${message}` })
  const names = (list) => list.map((s) => `${s.key} is at ${s.stage}`).join(", ")

  if (action === "edit") {
    for (const file of resources) {
      const abs = path.resolve(cwd, file)
      if (abs.startsWith(home)) return deny("the guard's own state is not edited by hand.")
      if (REPORT.test(abs) && !isVerifier(agent)) return deny("only the sdlc-verifier subagent writes the verifier's report. Start it and wait for it to finish.")
      const inside = [root, ...worktrees(root)].some((dir) => abs === dir || abs.startsWith(`${dir}/`))
      if (!inside || /\/\.superpowers\/|\/docs\/superpowers\//.test(abs)) continue
      if (early.length) return deny(`no edits to the repository before Gate 1 is passed (${names(early)}): ${file}`)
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
      if (command.includes(home) || /ai-sdlc-superpowers\/[0-9a-f]{16}/.test(command)) return deny("the guard's own state is not changed by hand.")
      if (/\bsdlc(\.mjs)?\s+hook\b/.test(command)) return deny("hook entry points are for the host, not for commands.")
      if (REPORT.test(raw) && !isVerifier(agent) && /(>|\btee\b|\bcp\b|\bmv\b|\bsed\s+-i|\bdd\b|\bpython|\bnode\b|\bperl\b|\bln\b|\btouch\b|\brm\b)/.test(raw))
        return deny("only the sdlc-verifier subagent writes the verifier's report. Start it and wait for it to finish.")
      const targetOf = (text) => {
        const named = states.filter((s) => s.branch && new RegExp(`(^|[\\s:/])${escape(s.branch)}($|\\s)`).test(text))
        const pr = text.match(/\b(?:pr\s+merge|pulls\/)\s*(\d+)/)?.[1]
        const byPr = pr ? states.filter((s) => prNumber(s.dir) === pr) : []
        return byPr.length ? byPr : named.length ? named : states
      }
      if (/^git\b.*\bpush\b/.test(command) && /(\s--force\b|\s-f\b|\s--force-with-lease\b|\s\+\S)/.test(command))
        return deny("force-pushes are not part of the loop: merge the base in and push normally.")
      if (/^gh\s+pr\s+merge\b|^gh\s+api\b.*\/pulls\/\d+\/merge\b|^gh\s+api\b.*\/merges\b/.test(command)) {
        const targets = targetOf(command)
        if (!targets.every((s) => gatePassed(s, 2))) return deny(`merging needs the person's yes at Gate 2 (${names(targets.filter((s) => !gatePassed(s, 2)))}).`)
      }
      const local = command.match(/^git\s+(?:-C\s+("[^"]+"|'[^']+'|\S+)\s+)?(merge|cherry-pick|am|update-ref|branch|push|commit|reset|rebase)\b(.*)$/)
      if (!local) {
        if (/^gh\s+pr\s+ready\b|^gh\s+api\b.*ready_for_review/.test(command) && scoped.some((s) => rank(s.stage) < rank("CI")))
          return deny("the PR leaves draft only after VERIFY passed and the branch is published.")
        continue
      }
      const where = local[1] ? path.resolve(at, local[1].replace(/^["']|["']$/g, "")) : at
      const here = where === cwd ? branch : branchOf(where)
      const verb = local[2]
      const rest = local[3]
      if (verb === "push") {
        const pushedBase = bases.some((b) => new RegExp(`(\\s|:)(refs/heads/)?${escape(b)}(\\s|$)`).test(` ${rest} `))
        if (pushedBase) {
          const targets = states
          if (!targets.every((s) => gatePassed(s, 2))) return deny("pushing to the base branch is a merge: it needs the person's yes at Gate 2.")
          continue
        }
        const owner = states.filter((s) => s.branch && (s.branch === here || new RegExp(`(\\s|:)${escape(s.branch)}(\\s|$)`).test(` ${rest} `)))
        const pending = (owner.length ? owner : scoped).filter((s) => rank(s.stage) < rank("PUBLISH"))
        if (pending.length) return deny(`a push waits for PUBLISH (${names(pending)}): verify first, then advance.`)
        continue
      }
      if (["merge", "cherry-pick", "am"].includes(verb) && bases.includes(here)) {
        const targets = targetOf(rest)
        if (!targets.every((s) => gatePassed(s, 2))) return deny(`git ${verb} on ${here} changes the base branch: that is a merge, and it needs the person's yes at Gate 2.`)
      }
      if ((verb === "update-ref" || (verb === "branch" && /\s-(f|M|C|-force)\b/.test(` ${rest}`))) && bases.some((b) => new RegExp(`(^|\\s|/)${escape(b)}(\\s|$)`).test(rest))) {
        if (!states.every((s) => gatePassed(s, 2))) return deny(`moving ${bases.join(", ")} is a merge: it needs the person's yes at Gate 2.`)
      }
      if ((verb === "reset" || verb === "rebase") && bases.includes(here) && !states.every((s) => gatePassed(s, 2)))
        return deny(`git ${verb} on ${here} rewrites the base branch.`)
      if (verb === "commit") {
        if (bases.includes(here)) return deny(`no commits on the base branch ${here} while an issue is in the loop (${names(states)}): commit on the feature branch.`)
        if (early.length) return deny(`no commits before Gate 1 is passed (${names(early)}).`)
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
  if (said?.ship && !said.reminded && !all(root).some((state) => (state.startedAt ?? 0) >= said.at)) {
    writeJson(humanFile(root), { ...said, reminded: true })
    return `[ai-sdlc-superpowers] You were asked to run the loop ("${said.text.slice(0, 120)}"), but no issue was started with the guard. Load the ai-sdlc-superpowers skill (${path.join(path.dirname(SCRIPTS), "SKILL.md")}) and follow it from the start: its first step is \`node ${path.join(SCRIPTS, "sdlc.mjs")} start <key>\`. If you already finished, or stopped because Superpowers is missing, say so in one line and end your turn.`
  }
  const states = active(root)
  if (!states.length || states.some(openGate)) return undefined
  const branch = branchOf(cwd)
  const mine = states.filter((state) => state.branch && state.branch === branch)
  const scoped = mine.length ? mine : states.filter((state) => !state.branch).length ? states.filter((state) => !state.branch) : states
  const target = scoped.find((state) => (state.nudges ?? 0) < NUDGE_LIMIT && state.stage !== "CI")
  if (!target) return undefined
  target.nudges = (target.nudges ?? 0) + 1
  appendLedger(target, `autopilot nudge ${target.nudges}/${NUDGE_LIMIT} at ${target.stage} [guard]`)
  save(target)
  return `[ai-sdlc-superpowers] ${target.key} is at ${target.stage} and nothing is waiting on the person. Next: ${nextNeed(target, cwd)}. Continue the loop. If a subagent or background command you started is still running, end your turn and wait for it; do not do its work. If only the person can decide what comes next, say so in one line and end your turn.${target.nudges === NUDGE_LIMIT ? " This is the last automatic nudge at this stage." : ""}`
}

function skillReport(state) {
  const contract = contractOf(state.dir)
  if (!contract?.skillRows.length) return undefined
  const reports = rounds(state.dir).map((round) => read(path.join(round, "report.md")) ?? "")
  const failedIn = (id) => reports.findIndex((text) => text.split("\n").some((line) => cellsOf(line)[0] === id && /\b(FAIL|CANNOT RUN)\b/.test(line)))
  const caught = contract.skillRows.filter((row) => failedIn(row.id) >= 0).map((row) => `${row.id} ${row.skill} (failed in verify-${failedIn(row.id) + 1})`)
  const clean = contract.skillRows.filter((row) => failedIn(row.id) < 0).map((row) => `${row.id} ${row.skill}`)
  return [`Your skills: ${caught.length ? `caught something: ${caught.join(", ")}` : "caught nothing this time"}; passed first time: ${clean.join(", ") || "none"}.`, ""].join("\n")
}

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
    else if (ask && ev.e.startsWith(ask.gate)) {
      waits += ev.t - ask.t
      ask = undefined
    }
  }
  const count = (re) => events.filter((ev) => re.test(ev.e)).length
  const mr = events.find((ev) => /^stage MERGE-READY\b/.test(ev.e))
  const total = (mr?.t ?? Date.now()) - events[0].t
  const lane = contractOf(state.dir)?.lane ?? "?"
  const rows = [...per].map(([name, ms]) => `| ${name} | ${fmt(ms)} |`)
  return [
    ...[skillReport(state)].filter(Boolean),
    "| Stage | Time |",
    "|---|---|",
    ...rows,
    "",
    `Lane ${lane}: ${mr ? "start to merge-ready" : "elapsed so far"} ${fmt(total)}, of which waiting on a person ${fmt(waits)}${ask ? ` (+ ${fmt(Date.now() - ask.t)} still waiting at ${ask.gate})` : ""}; agent time ${fmt(Math.max(total - waits, 0))}. VERIFY rounds ${count(/^VERIFY \d+:/)}, CI rounds ${count(/^CI \d+:/)}, rulings ${count(/^Ruling:/)}, refused advances ${count(/^refused /)}, autopilot nudges ${count(/^autopilot nudge/)}.`,
  ].join("\n")
}
