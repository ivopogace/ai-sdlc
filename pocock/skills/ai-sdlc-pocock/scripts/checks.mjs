// The clean room: runs the contract's checks on committed work only, and
// judges them by their pass conditions in code, not by a model's reading.
//
//   baseline  the suite at BASE                       (GROUND-TRUTH)
//   red       every criterion at BASE, before code    (GRILL, before Gate 1)
//   verify    every row at HEAD, every criterion with the source put back
//             to BASE (it must fail: it bites), every changed hunk put back
//             on its own (some check must notice: it is load-bearing), the
//             suite, and a hygiene scan of the diff  (VERIFY)
//
// Dependency-free; git and bash are the only tools it runs.
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export const TIMEOUT = Number(process.env.SDLC_CHECK_TIMEOUT ?? 600) * 1000
export const HUNK_LIMIT = Number(process.env.SDLC_HUNK_LIMIT ?? 40)

const git = (cwd, args, input) =>
  execFileSync("git", args, { cwd, encoding: "utf8", input, maxBuffer: 64 << 20, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"] })

// ── Pass conditions ────────────────────────────────────────────────────
// exit 0 · exit 3 · exit non-zero · output contains "x" · output lacks "x"
// · output matches /x/i, joined with "and". Output is stdout and stderr.
export function parsePass(text) {
  const source = String(text ?? "").trim().replace(/^`|`$/g, "")
  if (!source) return { error: "empty pass condition" }
  const parts = []
  let rest = source
  while (rest.length) {
    let m
    if ((m = rest.match(/^exit\s+(?:code\s+)?(\d+)/i))) parts.push({ kind: "exit", code: Number(m[1]) })
    else if ((m = rest.match(/^exit\s+(?:code\s+)?(?:non-?zero|!=\s*0|≠\s*0)/i))) parts.push({ kind: "nonzero" })
    else if ((m = rest.match(/^output\s+(contains|lacks)\s+"((?:[^"\\]|\\.)*)"/i))) parts.push({ kind: m[1].toLowerCase(), text: m[2].replace(/\\(.)/g, "$1") })
    else if ((m = rest.match(/^output\s+matches\s+\/((?:[^/\\]|\\.)+)\/([a-z]*)/i))) {
      try {
        parts.push({ kind: "matches", re: new RegExp(m[1], m[2].replace(/[^imsu]/g, "")) })
      } catch (error) {
        return { error: `bad regular expression /${m[1]}/: ${error.message}` }
      }
    } else return { error: `cannot read "${rest.slice(0, 60)}": use exit <n>, exit non-zero, output contains "…", output lacks "…" or output matches /…/, joined with "and"` }
    rest = rest.slice(m[0].length).trim()
    if (!rest) break
    const and = rest.match(/^(and|&&|,)\s*/i)
    if (!and) return { error: `expected "and" before "${rest.slice(0, 40)}"` }
    rest = rest.slice(and[0].length)
  }
  return { parts }
}

export function judge(parts, { exit, output }) {
  return parts.every((p) => {
    if (p.kind === "exit") return exit === p.code
    if (p.kind === "nonzero") return exit !== 0
    if (p.kind === "contains") return output.includes(p.text)
    if (p.kind === "lacks") return !output.includes(p.text)
    if (p.kind === "matches") return p.re.test(output)
    return false
  })
}

// ── Which changed files are tests, docs, or source ─────────────────────
export function globRe(glob) {
  let re = ""
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === "*" && glob[i + 1] === "*") {
      re += glob[i + 2] === "/" ? "(?:.*/)?" : ".*"
      i += glob[i + 2] === "/" ? 2 : 1
    } else if (c === "*") re += "[^/]*"
    else if (c === "?") re += "[^/]"
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&")
  }
  return new RegExp(`^${re}$`)
}

const TEST_PATTERNS = [
  /(^|\/)(tests?|__tests__|specs?|testing|e2e)\//i,
  /(^|\/)test_[^/]*$/,
  /_test\.[a-z0-9]+$/i,
  /\.(test|spec)\.[a-z0-9]+$/i,
  /[a-z0-9]Tests?\.(java|kt|kts|cs|swift|scala|groovy)$/,
  /_spec\.rb$/,
]
const DOC_PATTERNS = [/\.(md|mdx|rst|txt|adoc)$/i, /(^|\/)(LICENSE|NOTICE|CHANGELOG|AUTHORS)[^/]*$/i, /(^|\/)docs?\//i]

export function kindOf(file, testGlobs = []) {
  if (testGlobs.some((g) => globRe(g).test(file)) || TEST_PATTERNS.some((re) => re.test(file))) return "test"
  if (DOC_PATTERNS.some((re) => re.test(file))) return "doc"
  return "source"
}

export function changes(repo, base, head, testGlobs = []) {
  return git(repo, ["diff", "--name-status", "--no-renames", "-z", base, head])
    .split("\0")
    .filter(Boolean)
    .reduce((list, item, i, all) => (i % 2 === 0 ? [...list, { status: item[0], file: all[i + 1] }] : list), [])
    .filter((c) => !c.file.startsWith(".ai-sdlc-pocock/"))
    .map((c) => ({ ...c, kind: kindOf(c.file, testGlobs) }))
}

// ── Units: each changed region of each source file, on its own ─────────
// A modified region is put back to BASE as its diff hunk. Inside added code
// (a new file, or a hunk that only adds lines) every block (a line and the
// deeper-indented lines under it, plus a closing brace or `end`) is removed
// on its own as well, so an untested branch inside new code is found even
// when the function around it is tested. Removing a block that leaves the
// file unparseable is "caught" trivially: that errs towards trust, never
// towards a false alarm.
const indent = (line) => line.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length
const blank = (line) => /^\s*$/.test(line)

export function blocks(lines, offset = 1) {
  const out = []
  for (let i = 0; i < lines.length; i++) {
    if (blank(lines[i])) continue
    const own = indent(lines[i])
    let last = i
    for (let j = i + 1; j < lines.length && (blank(lines[j]) || indent(lines[j]) > own); j++) if (!blank(lines[j])) last = j
    if (last === i) continue
    let next = last + 1
    while (next < lines.length && blank(lines[next])) next++
    if (next < lines.length && indent(lines[next]) === own && /^\s*([}\])]|end\b|fi\b|done\b|esac\b)/.test(lines[next])) last = next
    out.push({ from: offset + i, to: offset + last })
  }
  return out
}

export function units(repo, base, head, files) {
  const out = []
  for (const { file, status } of files) {
    if (status === "D") {
      out.push({ file, line: 1, whole: "D", what: "deleted file" })
      continue
    }
    if (status === "A") {
      out.push({ file, line: 1, whole: "A", what: "new file" })
      let text = ""
      try {
        text = git(repo, ["show", `${head}:${file}`])
      } catch {}
      for (const b of blocks(text.split("\n"))) out.push({ file, line: b.from, to: b.to, what: "block" })
      continue
    }
    const diff = git(repo, ["diff", "--no-color", "--no-ext-diff", "-U0", base, head, "--", file])
    const lines = diff.split("\n")
    const headerEnd = lines.findIndex((l) => l.startsWith("@@"))
    if (headerEnd < 0) continue
    const header = lines.slice(0, headerEnd).filter((l) => !/^(index |similarity|rename |old mode|new mode)/.test(l))
    const found = []
    let current
    for (const line of lines.slice(headerEnd)) {
      if (line.startsWith("@@")) {
        if (current) found.push(current)
        current = { file, line: Number(line.match(/\+(\d+)/)?.[1] ?? 1), body: [line] }
      } else if (current) current.body.push(line)
    }
    if (current) found.push(current)
    let headLines = []
    try {
      headLines = git(repo, ["show", `${head}:${file}`]).split("\n")
    } catch {}
    const fileBlocks = blocks(headLines)
    for (const h of found) {
      while (h.body.length && h.body.at(-1) === "") h.body.pop()
      const added = h.body.slice(1).filter((l) => l.startsWith("+")).map((l) => l.slice(1))
      const removed = h.body.slice(1).some((l) => l.startsWith("-"))
      out.push({ file, line: h.line, what: removed ? "changed lines" : "added lines", patch: `${header.join("\n")}\n${h.body.join("\n")}\n` })
      // A block whose first line this hunk added is undone on its own, closing line included,
      // even when the hunk also changed lines above it.
      const last = h.line + added.length - 1
      for (const b of fileBlocks) if (added.length && b.from >= h.line && b.from <= last) out.push({ file, line: b.from, to: b.to, what: "block" })
    }
  }
  return out.map((u, i) => ({ ...u, id: `H${i + 1}` }))
}

// ── Running commands in a throwaway checkout ───────────────────────────
export function openRoom(repo, sha) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-sdlc-pocock-room-"))
  fs.rmdirSync(dir)
  git(repo, ["worktree", "add", "--detach", "--quiet", dir, sha])
  return {
    dir,
    close() {
      try {
        git(repo, ["worktree", "remove", "--force", dir])
      } catch {
        fs.rmSync(dir, { recursive: true, force: true })
      }
      try {
        git(repo, ["worktree", "prune"])
      } catch {}
    },
  }
}

// The room's commands must not inherit what would point them elsewhere: a
// caller's git repository, or a test runner's "you are inside a test" flag.
const LEAKS = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "NODE_TEST_CONTEXT"]
function roomEnv() {
  const env = { ...process.env, CI: process.env.CI ?? "1" }
  for (const name of LEAKS) delete env[name]
  return env
}

export function sh(dir, command, timeout = TIMEOUT) {
  const r = spawnSync("bash", ["-c", command], { cwd: dir, encoding: "utf8", timeout, maxBuffer: 64 << 20, env: roomEnv() })
  const output = `${r.stdout ?? ""}${r.stderr ?? ""}`
  if (r.error?.code === "ETIMEDOUT") return { exit: 124, output: `${output}\n[timed out after ${timeout / 1000}s]` }
  return { exit: r.status ?? 1, output }
}

const tail = (text, n = 12) => text.trimEnd().split("\n").slice(-n).join("\n")

function prepare(room, { setup, build }, log) {
  for (const [name, cmd] of [["setup", setup], ["build", build]]) {
    if (!cmd) continue
    const r = sh(room.dir, cmd)
    log(`# ${name}: ${cmd}\n${r.output}\n# exit=${r.exit}`)
    if (r.exit !== 0) return `${name} failed (exit ${r.exit}): ${tail(r.output, 3)}`
  }
  return undefined
}

function rebuild(room, build, log) {
  if (!build) return true
  const r = sh(room.dir, build)
  log(`# build: ${build}\n${tail(r.output, 30)}\n# exit=${r.exit}`)
  return r.exit === 0
}

const logger = (file) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, "")
  return (text) => fs.appendFileSync(file, `${text}\n`)
}

function check(room, row, log, retry = false) {
  let r = sh(room.dir, row.command)
  let pass = judge(row.pass, r)
  let flaky = false
  if (!pass && retry) {
    const again = sh(room.dir, row.command)
    if (judge(row.pass, again)) flaky = true
    r = again
  }
  log(`## ${row.id}: ${row.command}\n${tail(r.output, 40)}\n# exit=${r.exit} ${pass ? "PASS" : flaky ? "FLAKY" : "FAIL"}`)
  return { exit: r.exit, pass: pass && !flaky, flaky, missing: !pass && missingCommand(r), out: tail(r.output, 4) }
}

// Looks like "the command is not there", not "the bug is there".
export const missingCommand = (r) => r.exit === 126 || r.exit === 127 || /no such file or directory|command not found|file or directory not found|no tests ran|cannot find module|module_not_found|modulenotfounderror|can't open file/i.test(r.out ?? r.output ?? "")

// ── baseline ───────────────────────────────────────────────────────────
export function baseline(repo, sha, { setup, build, suite }, logFile) {
  const log = logger(logFile)
  const room = openRoom(repo, sha)
  try {
    const failed = prepare(room, { setup, build }, log)
    if (failed) return { ok: false, problem: failed }
    const r = sh(room.dir, suite)
    log(`# suite: ${suite}\n${r.output}\n# exit=${r.exit}`)
    return { ok: r.exit === 0, exit: r.exit, out: tail(r.output, 6), problem: r.exit === 0 ? undefined : `the suite fails at BASE (exit ${r.exit})` }
  } finally {
    room.close()
  }
}

// ── red: the criteria, at BASE, before any code exists ─────────────────
export function red(repo, sha, rows, { setup, build }, logFile) {
  const log = logger(logFile)
  const room = openRoom(repo, sha)
  try {
    const failed = prepare(room, { setup, build }, log)
    if (failed) return { problem: failed, rows: {} }
    const out = {}
    for (const row of rows) out[row.id] = check(room, row, log)
    return { rows: out }
  } finally {
    room.close()
  }
}

// ── hygiene: what reviews skim past ────────────────────────────────────
const HYGIENE = [
  ["secret", /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bsk_live_[A-Za-z0-9]{16,}|(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*["'][^"'\s]{12,}["']/i, "any"],
  ["debug tag", /\[DEBUG-[0-9a-z]{3,}\]/i, "any"],
  ["focused or skipped test", /\b(?:it|describe|test|context)\.(?:only|skip)\(|\b(?:fdescribe|fit|xit|xdescribe)\(|@pytest\.mark\.skip\b|@unittest\.skip\b|\bt\.Skip\(|@Disabled\b|@Ignore\b/, "test"],
  ["debugger left in", /^\s*debugger;?\s*$|\bbreakpoint\(\)|\bpdb\.set_trace\(\)|\bbinding\.pry\b|\bdbg!\(/, "nontest"],
  ["merge conflict marker", /^(?:<{7}|>{7})(?: |$)|^={7}$/, "any"],
]

export function hygiene(repo, base, head, files, allow = []) {
  const findings = []
  for (const { file, kind, status } of files) {
    if (status === "D" || allow.some((g) => globRe(g).test(file))) continue
    let diff = ""
    try {
      diff = git(repo, ["diff", "--no-color", "--no-ext-diff", "-U0", base, head, "--", file])
    } catch {
      continue
    }
    if (/^Binary files /m.test(diff)) {
      const size = Number(git(repo, ["cat-file", "-s", `${head}:${file}`]).trim())
      if (size > 1 << 20) findings.push({ rule: "large binary", file, line: 0, text: `${(size / 1048576).toFixed(1)} MB` })
      continue
    }
    let line = 0
    for (const l of diff.split("\n")) {
      const at = l.match(/^@@ .*\+(\d+)/)
      if (at) {
        line = Number(at[1])
        continue
      }
      if (!l.startsWith("+") || l.startsWith("+++")) continue
      const text = l.slice(1)
      for (const [rule, re, scope] of HYGIENE) {
        if (scope === "test" && kind !== "test") continue
        if (scope === "nontest" && kind === "test") continue
        if (re.test(text)) findings.push({ rule, file, line, text: text.trim().slice(0, 100) })
      }
      line++
    }
  }
  return findings
}

// ── verify ─────────────────────────────────────────────────────────────
// rows: [{ id, kind: C|K|S|A, command, pass }]; type: feature|bug|refactor|docs
export function verify(repo, { base, head, rows, setup, build, suite, type = "feature", testGlobs = [], allow = [], logDir }) {
  const log = logger(path.join(logDir, "verify.log"))
  const files = changes(repo, base, head, testGlobs)
  const behaviour = !["refactor", "docs"].includes(type)
  const result = { head, base, rows: {}, bite: {}, hunks: [], suite: undefined, hygiene: [], problems: [], unchecked: [] }
  result.hygiene = hygiene(repo, base, head, files, allow)
  for (const f of result.hygiene) result.problems.push(`hygiene: ${f.rule} in ${f.file}:${f.line} (${f.text})`)

  const room = openRoom(repo, head)
  try {
    const failed = prepare(room, { setup, build }, log)
    if (failed) {
      result.problems.push(`at HEAD: ${failed}`)
      return result
    }
    log("\n# ── HEAD ──")
    for (const row of rows) {
      result.rows[row.id] = check(room, row, log, true)
      if (!result.rows[row.id].pass) result.problems.push(`${row.id} ${result.rows[row.id].flaky ? "is FLAKY" : "FAILS"} at HEAD (exit ${result.rows[row.id].exit})`)
    }
    if (suite) {
      const r = sh(room.dir, suite)
      log(`## suite: ${suite}\n${tail(r.output, 40)}\n# exit=${r.exit}`)
      result.suite = { exit: r.exit, pass: r.exit === 0, out: tail(r.output, 4) }
      if (r.exit !== 0) result.problems.push(`the suite fails at HEAD (exit ${r.exit})`)
    }

    // Each criterion must fail with the change's source put back to BASE,
    // the tests kept; a "must not change" row must still pass.
    const reverted = files.filter((f) => f.kind !== "test")
    const bitable = rows.filter((r) => r.kind === "C" || r.kind === "K")
    if (reverted.length && bitable.length) {
      log("\n# ── source put back to BASE, tests kept ──")
      for (const f of reverted) putBack(room.dir, base, f)
      const built = rebuild(room, build, log)
      for (const row of bitable) {
        const r = built ? check(room, row, log) : { exit: -1, pass: false, out: "build failed" }
        const expectFail = row.kind === "C" && behaviour
        const ok = expectFail ? !r.pass : r.pass
        result.bite[row.id] = { ...r, ok, expect: expectFail ? "fail" : "pass" }
        if (!ok) result.problems.push(expectFail ? `${row.id} DOES NOT BITE: it still passes with the source put back to BASE` : `${row.id} breaks with the source put back to BASE, so it does not pin today's behaviour (if it also runs the new tests, they fail here by design: name the old tests instead)`)
      }
      restore(room.dir, head, reverted)
    }

    // Each changed hunk, put back alone: some check must notice.
    if (behaviour) {
      const source = files.filter((f) => f.kind === "source")
      const all = units(repo, base, head, source)
      const checked = all.slice(0, HUNK_LIMIT)
      result.unchecked = all.slice(HUNK_LIMIT).map((h) => `${h.id} ${h.file}:${h.line}`)
      const runnable = rows.filter((r) => r.kind !== "S")
      if (checked.length) log(`\n# ── load-bearing: ${checked.length} hunk(s) ──`)
      for (const h of checked) {
        const applied = undoHunk(room.dir, base, h)
        let caught
        // A part that cannot be undone alone is not counted as caught: it stays a survivor to explain.
        if (!applied) caught = undefined
        else if (!rebuild(room, build, log)) caught = "build"
        else {
          for (const row of runnable) {
            const r = sh(room.dir, row.command)
            if (!judge(row.pass, r)) {
              caught = row.id
              break
            }
          }
          if (!caught && suite) {
            const r = sh(room.dir, suite)
            if (r.exit !== 0) caught = "suite"
          }
        }
        log(`## ${h.id} ${h.what} ${h.file}:${h.line}${h.to ? `-${h.to}` : ""} ${caught ? `caught by ${caught}` : "SURVIVES"}`)
        result.hunks.push({ id: h.id, file: h.file, line: h.line, to: h.to, what: h.what, caught })
        restore(room.dir, head, [{ file: h.file }])
      }
    }
  } finally {
    room.close()
  }
  result.ok = result.problems.length === 0
  result.survivors = result.hunks.filter((h) => !h.caught).map((h) => h.id)
  return result
}

function putBack(dir, base, { file, status }) {
  if (status === "A") fs.rmSync(path.join(dir, file), { force: true, recursive: true })
  else git(dir, ["checkout", "--quiet", base, "--", file])
}

function restore(dir, head, files) {
  for (const { file } of files) {
    try {
      git(dir, ["checkout", "--quiet", head, "--", file])
    } catch {
      fs.rmSync(path.join(dir, file), { force: true, recursive: true })
    }
  }
  try {
    git(dir, ["reset", "--quiet"])
  } catch {}
}

function undoHunk(dir, base, h) {
  try {
    if (h.what === "block") {
      const file = path.join(dir, h.file)
      const lines = fs.readFileSync(file, "utf8").split("\n")
      lines.splice(h.line - 1, h.to - h.line + 1)
      fs.writeFileSync(file, lines.join("\n"))
      return true
    }
    if (h.whole) {
      putBack(dir, base, { file: h.file, status: h.whole })
      return true
    }
    git(dir, ["apply", "-R", "--unidiff-zero", "--whitespace=nowarn", "-"], h.patch)
    return true
  } catch {
    return false
  }
}

// ── The report the guard writes, for people ────────────────────────────
export function reportText(key, round, result, rows) {
  const mark = (r) => (r === undefined ? "—" : r.pass ? "PASS" : r.flaky ? "FLAKY" : "FAIL")
  const lines = [
    `# Verify ${round}: ${key}`,
    "",
    `Commit: ${result.head}`,
    `Base: ${result.base}`,
    `Written by: sdlc verify (the guard ran every check itself; nothing here is a model's claim)`,
    "",
    "| Row | At HEAD | Source put back to BASE | Result |",
    "|---|---|---|---|",
    ...rows.map((row) => {
      const at = result.rows[row.id]
      const bite = result.bite[row.id]
      const ok = at?.pass && (bite ? bite.ok : true)
      const biteCell = bite ? `${bite.pass ? "passes" : "fails"} (${bite.expect === "fail" ? (bite.ok ? "BITES" : "DOES NOT BITE") : bite.ok ? "holds" : "BREAKS"})` : "—"
      return `| ${row.id} | ${mark(at)} | ${biteCell} | ${ok ? "PASS" : "FAIL"} |`
    }),
    `| Suite | ${result.suite ? mark(result.suite) : "none"} | — | ${!result.suite || result.suite.pass ? "PASS" : "FAIL"} |`,
    "",
  ]
  if (result.hunks.length) {
    const caught = result.hunks.filter((h) => h.caught).length
    lines.push(`Load-bearing: ${caught} of ${result.hunks.length} changed parts are caught by a check when undone alone.`, "")
    lines.push("| Part | What | Where | Caught by |", "|---|---|---|---|", ...result.hunks.map((h) => `| ${h.id} | ${h.what} | ${h.file}:${h.line}${h.to ? `-${h.to}` : ""} | ${h.caught ?? "SURVIVES"} |`), "")
  }
  if (result.unchecked.length) lines.push(`Not checked (past the limit of ${HUNK_LIMIT}): ${result.unchecked.join(", ")}`, "")
  lines.push(`Hygiene: ${result.hygiene.length ? result.hygiene.map((f) => `${f.rule} in ${f.file}:${f.line}`).join("; ") : "clean"}`, "")
  lines.push(`Problems: ${result.problems.length ? "" : "none"}`, ...result.problems.map((p, i) => `${i + 1}. ${p}`), "")
  if (result.survivors?.length) lines.push(`Survivors (no check notices them): ${result.survivors.join(", ")}. Each needs a test or a ledger line "Survivor <id>: <why it needs none>".`, "")
  return lines.join("\n")
}
