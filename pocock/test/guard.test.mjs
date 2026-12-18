// Tests for the ai-sdlc-pocock guard, against real git repositories and real
// clean-room runs. Each test breaks one promise the loop makes and expects
// the guard to refuse it. node --test pocock/test/*.test.mjs
import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as engine from "../skills/ai-sdlc-pocock/scripts/engine.mjs"
import * as checks from "../skills/ai-sdlc-pocock/scripts/checks.mjs"
import plugin from "../hosts/opencode/index.js"
import rootPlugin, { loops } from "../../index.js"

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const cli = path.join(here, "skills/ai-sdlc-pocock/scripts/sdlc.mjs")
const sh = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
const refused = (fn, pattern) => assert.throws(fn, (e) => e instanceof engine.Refusal && pattern.test(e.message), `expected a refusal matching ${pattern}`)

// A home with Matt Pocock's three base skills, and a repository set up for them.
function home({ pocock = true } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pocock-home-")))
  if (pocock) for (const name of engine.BASE_SKILLS) write(path.join(dir, ".agents/skills/engineering", name, "SKILL.md"), `---\nname: ${name}\ndescription: ${name}\n---\n`)
  process.env.HOME = dir
  process.env.XDG_CONFIG_HOME = path.join(dir, ".config")
  return dir
}

const LIB = `export function wordCount(text) {\n  return text.split(/\\s+/).filter(Boolean).length\n}\n`
const RUN = `const [fn, ...args] = process.argv.slice(2)\nconst lib = await import("./lib.mjs")\nif (!lib[fn]) { console.log("no such function " + fn); process.exit(3) }\nconsole.log(String(lib[fn](...args)))\n`
function repo({ setUp = true } = {}) {
  home()
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pocock-repo-")))
  process.env.SDLC_STATE_HOME = path.join(dir, "..", `${path.basename(dir)}-state`)
  sh(dir, "init", "-q", "-b", "main")
  sh(dir, "config", "user.email", "t@example.invalid")
  sh(dir, "config", "user.name", "t")
  write(path.join(dir, "lib.mjs"), LIB)
  write(path.join(dir, "run.mjs"), RUN)
  write(path.join(dir, "test/word.test.mjs"), `import { test } from "node:test"\nimport assert from "node:assert"\nimport { wordCount } from "../lib.mjs"\ntest("words", () => assert.equal(wordCount("a b"), 2))\n`)
  if (setUp) write(path.join(dir, "docs/agents/issue-tracker.md"), "# Issue tracker: local\n")
  sh(dir, "add", ".")
  sh(dir, "commit", "-qm", "base")
  return dir
}
const SUITE = "node --test test/*.test.mjs"
const st = (dir, key) => engine.load(engine.repoRoot(dir), key)
const tree = (dir, key) => st(dir, key).tree
const sdir = (dir, key) => engine.issueDir(engine.repoRoot(dir), key)

function contract(dir, key, { type = "feature", risk = 1, door = "two-way", rows, seams = "- run.mjs: calls through the CLI script; catches wrong output", extra = "" } = {}) {
  const base = st(dir, key).baseSha.slice(0, 7)
  rows ??= [
    `| C1 | reversing "a b c" | "c b a" | run.mjs | \`node run.mjs reverse "a b c"\` | exit 0 and output contains "c b a" |`,
    `| K1 | counting words | still 3 | run.mjs | \`node run.mjs wordCount "a b c"\` | output matches /^3$/m |`,
  ]
  write(
    path.join(sdir(dir, key), "contract.md"),
    `# Contract: ${key}\n\nType: ${type}\nRisk: R${risk} (x)\nDoor: ${door} (x)\nReality: CURRENT\nBase: main @ ${base}\n${extra}\n## Seams\n${seams}\n\n## Criteria\n\n| # | When | then | Seam | Check | Pass when |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n`,
  )
}
const slices = (dir, key, text = "## 01: reverse\nBlocked by: none\nDelivers: C1\n") => write(path.join(sdir(dir, key), "slices.md"), `# Slices\n\n${text}`)
const noSkills = (dir, key) => write(path.join(sdir(dir, key), "skills.md"), "# Skills\n\nScanned: 0 skills\n")

function toGrill(dir, key, { verdict = "CURRENT", said = `/ai-sdlc-pocock ${key}`, title = "reverse words" } = {}) {
  engine.humanSaid(dir, said)
  engine.start(dir, key, title)
  write(path.join(sdir(dir, key), "issue.md"), "the ticket\n")
  engine.advance(dir, key, "GROUND-TRUTH")
  engine.baseline(dir, key, { suite: SUITE })
  write(path.join(sdir(dir, key), "reality.md"), `Notes.\n\nVerdict: ${verdict} — reason\n`)
  engine.advance(dir, key, "GRILL")
}

async function toBuild(dir, key, opts = {}) {
  toGrill(dir, key, opts)
  contract(dir, key, opts)
  slices(dir, key, opts.slices)
  noSkills(dir, key)
  engine.redRun(dir, key)
  engine.gate(dir, key, 1, "last round")
  await wait(5)
  engine.humanSaid(dir, "yes")
  engine.advance(dir, key, "BUILD")
}

const REVERSE = `\nexport function reverse(text) {\n  return text.split(/\\s+/).filter(Boolean).reverse().join(" ")\n}\n`
function commit(cwd, file, text, message = "change", append = true) {
  const target = path.join(cwd, file)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  if (append) fs.appendFileSync(target, text)
  else fs.writeFileSync(target, text)
  sh(cwd, "add", "-A")
  sh(cwd, "commit", "-qm", message)
  return sh(cwd, "rev-parse", "HEAD")
}
const review = (dir, key, round, extra = "") => write(path.join(sdir(dir, key), "evidence", `verify-${round}`, "review.md"), `Commit: ${sh(tree(dir, key), "rev-parse", "HEAD")}\n\n## Standards\nnothing\n${extra}\n## Spec\nnothing\n`)
const denied = (cwd, action, resource) => engine.guard(cwd, action, [resource])?.deny === true

// ── Start ──────────────────────────────────────────────────────────────

test("start refuses without Matt Pocock's skills or the repository's setup, and never runs either for the person", () => {
  const dir = repo()
  home({ pocock: false })
  refused(() => engine.start(dir, "1", "x"), /Matt Pocock's skills are missing/)
  assert.equal(fs.existsSync(engine.loopDir(dir)), false, "nothing is created when a prerequisite is missing")
  home()
  const bare = repo({ setUp: false })
  refused(() => engine.start(bare, "1", "x"), /run \/setup-matt-pocock-skills once/)
  const { state } = engine.start(dir, "1", "Add reverse!")
  assert.equal(state.branch, "1-add-reverse")
  assert.equal(sh(state.tree, "branch", "--show-current"), "1-add-reverse")
  assert.equal(sh(state.tree, "rev-parse", "HEAD"), sh(dir, "rev-parse", "main"), "the worktree starts at the base")
  assert.equal(engine.start(dir, "1", "other").resumed, true)
  assert.match(sh(dir, "status", "--porcelain"), /^$/, "the state directory ignores itself")
})

test("a stop verdict cannot go on to GRILL, ends at DONE, and removes the untouched worktree", () => {
  const dir = repo()
  engine.start(dir, "7", "slugify")
  refused(() => engine.advance(dir, "7", "GROUND-TRUTH"), /no issue.md/)
  write(path.join(sdir(dir, "7"), "issue.md"), "x")
  engine.advance(dir, "7", "GROUND-TRUTH")
  engine.baseline(dir, "7", { suite: SUITE })
  write(path.join(sdir(dir, "7"), "reality.md"), "**Verdict:** DONE — merged in #3\n")
  refused(() => engine.advance(dir, "7", "GRILL"), /verdict is DONE/)
  const t = tree(dir, "7")
  assert.match(engine.advance(dir, "7", "DONE"), /7: DONE/)
  assert.equal(fs.existsSync(t), false)
  assert.equal(sh(dir, "branch", "--list", "7-slugify"), "")
})

test("GRILL needs a verdict and a baseline that is green at BASE, run by the guard", () => {
  const dir = repo()
  engine.start(dir, "8", "x")
  write(path.join(sdir(dir, "8"), "issue.md"), "x")
  engine.advance(dir, "8", "GROUND-TRUTH")
  write(path.join(sdir(dir, "8"), "reality.md"), "Verdict: CURRENT\n")
  refused(() => engine.advance(dir, "8", "GRILL"), /no baseline/)
  assert.match(engine.baseline(dir, "8", { suite: "node -e 'process.exit(1)'" }), /fails at BASE/)
  refused(() => engine.advance(dir, "8", "GRILL"), /the suite fails at BASE/)
  refused(() => engine.log(dir, "8", "Baseline: suite passes"), /written by the guard/)
  engine.baseline(dir, "8", { none: "needs a database" })
  engine.advance(dir, "8", "GRILL")
})

// ── The contract ───────────────────────────────────────────────────────

test("the contract is refused without type, door, seams, a judgeable pass condition, an agreed seam, or a bug's repro", () => {
  const dir = repo()
  toGrill(dir, "9")
  const problems = () => engine.contractProblems(engine.contractOf(sdir(dir, "9"))).join("\n")
  contract(dir, "9", { door: "one-way" })
  assert.match(problems(), /a one-way door is R2/)
  contract(dir, "9", { rows: ["| C1 | x | y | run.mjs | `node run.mjs reverse a` | looks right |"] })
  assert.match(problems(), /C1 pass condition: cannot read "looks right"/)
  contract(dir, "9", { rows: ["| C1 | x | y | the database | `node run.mjs reverse a` | exit 0 |"] })
  assert.match(problems(), /C1 tests through "the database", which is not one of the agreed seams/)
  contract(dir, "9", { seams: "" })
  assert.match(problems(), /no "## Seams" list/)
  contract(dir, "9", { type: "bug" })
  assert.match(problems(), /a bug needs "Repro: C<n>"/)
  contract(dir, "9", { rows: ["| C1 | x | y | run.mjs | no check here | exit 0 |"] })
  assert.match(problems(), /C1 has no check/)
  contract(dir, "9")
  assert.equal(problems(), "")
  const c = engine.contractOf(sdir(dir, "9"))
  assert.deepEqual(c.seams, ["run.mjs"])
  assert.equal(c.commandRows.length, 2)
})

test("pass conditions are judged in code; a pipe inside a cell survives", () => {
  const p = (text) => checks.parsePass(text)
  assert.ok(checks.judge(p('exit 0 and output contains "c b a"').parts, { exit: 0, output: "x c b a y" }))
  assert.ok(!checks.judge(p('exit 0 and output contains "c b a"').parts, { exit: 1, output: "c b a" }))
  assert.ok(!checks.judge(p('output lacks "TODO"').parts, { exit: 0, output: "a TODO" }))
  assert.ok(checks.judge(p("exit non-zero").parts, { exit: 2, output: "" }))
  assert.ok(checks.judge(p("output matches /^3$/m").parts, { exit: 0, output: "x\n3\n" }))
  assert.ok(!checks.judge(p("exit 3").parts, { exit: 0, output: "" }))
  assert.match(p('exit 0 output contains "x"').error, /expected "and"/)
  assert.match(p("output matches /(/").error, /bad regular expression/)
  assert.deepEqual(engine.cells("| K1 | x | `a \\| grep -x 3` | exit 0 |"), ["K1", "x", "`a | grep -x 3`", "exit 0"])
})

test("sdlc red: every criterion must be red at BASE, every must-not-change row green, a bug's repro really red", () => {
  const dir = repo()
  toGrill(dir, "10")
  contract(dir, "10", { rows: [`| C1 | counting | 2 | run.mjs | \`node run.mjs wordCount "a b"\` | output contains "2" |`] })
  assert.match(engine.redRun(dir, "10"), /C1 already passes at BASE/)
  contract(dir, "10", { rows: [`| C1 | x | y | run.mjs | \`node run.mjs reverse "a b"\` | output contains "b a" |`, `| K1 | x | y | \`node run.mjs reverse "a"\` | exit 0 |`] })
  assert.match(engine.redRun(dir, "10"), /K1 fails at BASE, so it is not behaviour that must not change/)
  contract(dir, "10", { type: "bug", extra: "Repro: C1\n", rows: [`| C1 | x | y | run.mjs | \`node no-such-script.mjs\` | exit 0 |`] })
  assert.match(engine.redRun(dir, "10"), /C1 does not reproduce the bug at BASE \(the command itself is missing\)/)
  contract(dir, "10", { type: "bug", extra: "Repro: C1\n", rows: [`| C1 | "a  b" | 2 words | run.mjs | \`node run.mjs wordCount "a  b"\` | output contains "3" |`] })
  assert.match(engine.redRun(dir, "10"), /Every criterion is red today/)
  slices(dir, "10")
  noSkills(dir, "10")
  contract(dir, "10", { type: "bug", extra: "Repro: C1\n", rows: [`| C1 | "a  b" | 2 words | run.mjs | \`node run.mjs wordCount "a  b"\` | output contains "9" |`] })
  refused(() => engine.advance(dir, "10", "BUILD"), /have not been run at BASE for this contract/)
})

// ── Gate 1: grilling rounds ────────────────────────────────────────────

test("Gate 1 passes only on the person's own clear yes, round after round", async () => {
  const dir = repo()
  toGrill(dir, "11", { verdict: "DRIFTED" })
  contract(dir, "11")
  slices(dir, "11")
  noSkills(dir, "11")
  engine.redRun(dir, "11")
  refused(() => engine.advance(dir, "11", "BUILD"), /Gate 1 has not been opened/)
  engine.gate(dir, "11", 1, "round 1")
  refused(() => engine.advance(dir, "11", "BUILD"), /no answer from the person/)
  refused(() => engine.log(dir, "11", "Gate 1: answered by the person — yes"), /written by the guard/)
  await wait(5)
  engine.humanSaid(dir, "/ai-sdlc-pocock 11")
  refused(() => engine.advance(dir, "11", "BUILD"), /no answer from the person/)
  engine.humanSaid(dir, "Q2: no, make the limit 50")
  refused(() => engine.advance(dir, "11", "BUILD"), /not a clear yes/)
  engine.gate(dir, "11", 1, "round 2")
  await wait(5)
  engine.humanSaid(dir, "no, not ok")
  refused(() => engine.advance(dir, "11", "BUILD"), /not a clear yes/)
  engine.gate(dir, "11", 1, "round 3")
  await wait(5)
  engine.humanSaid(dir, "yes, go ahead")
  engine.advance(dir, "11", "BUILD")
  assert.equal(st(dir, "11").rounds, 3)
})

test("go skips Gate 1 only for a CURRENT, R0/R1, two-way-door ticket", async () => {
  const dir = repo()
  toGrill(dir, "12", { said: "/ai-sdlc-pocock 12 go" })
  contract(dir, "12", { risk: 2, door: "one-way" })
  slices(dir, "12")
  noSkills(dir, "12")
  engine.redRun(dir, "12")
  refused(() => engine.advance(dir, "12", "BUILD"), /Gate 1 has not been opened/)
  contract(dir, "12")
  engine.redRun(dir, "12")
  engine.advance(dir, "12", "BUILD")
  assert.match(fs.readFileSync(path.join(sdir(dir, "12"), "ledger.md"), "utf8"), /Gate 1 skipped: go, CURRENT, R1, two-way door/)
  const drifted = repo()
  toGrill(drifted, "13", { said: "/ai-sdlc-pocock 13 go", verdict: "DRIFTED" })
  contract(drifted, "13")
  slices(drifted, "13")
  noSkills(drifted, "13")
  engine.redRun(drifted, "13")
  refused(() => engine.advance(drifted, "13", "BUILD"), /Gate 1 has not been opened/)
})

test("several issues in one message: a plain yes answers that batch; otherwise an answer needs a key", async () => {
  const dir = repo()
  toGrill(dir, "21")
  toGrill(dir, "22")
  engine.gate(dir, "21,22", 1, "both")
  await wait(5)
  assert.deepEqual(engine.humanSaid(dir, "yes").sort(), ["21 Gate 1", "22 Gate 1"])
  const two = repo()
  toGrill(two, "31")
  toGrill(two, "32")
  engine.gate(two, "31", 1, "a")
  engine.gate(two, "32", 1, "b")
  await wait(5)
  assert.deepEqual(engine.humanSaid(two, "yes"), [], "two separate gates: an unnamed yes answers neither")
  assert.deepEqual(engine.humanSaid(two, "32: yes"), ["32 Gate 1"])
  assert.equal(st(two, "31").gates["1"].answer, undefined)
})

// ── The guard on edits, commits, pushes and merges ─────────────────────

test("before Gate 1 only the state, the glossary and ADRs change; no commits", () => {
  const dir = repo()
  toGrill(dir, "14")
  const t = tree(dir, "14")
  assert.ok(denied(t, "edit", path.join(t, "lib.mjs")))
  assert.ok(denied(dir, "edit", path.join(dir, "lib.mjs")))
  assert.ok(!denied(t, "edit", path.join(t, "GLOSSARY.md")))
  assert.ok(!denied(t, "edit", path.join(t, "docs/adr/0003-reverse.md")))
  assert.ok(!denied(t, "edit", path.join(sdir(dir, "14"), "contract.md")))
  assert.ok(!denied(t, "edit", "/tmp/scratch.txt"))
  assert.ok(denied(t, "shell", "git commit -m wip"))
  assert.ok(denied(t, "shell", "cd sub && git commit -am wip"))
  assert.ok(!denied(t, "shell", "node --test test/"))
})

test("the guard's state and evidence are off limits; review.md and security.md are the model's", () => {
  const dir = repo()
  toGrill(dir, "15")
  const ev = path.join(sdir(dir, "15"), "evidence")
  assert.ok(denied(dir, "edit", path.join(ev, "verify-1", "report.md")))
  assert.ok(denied(dir, "edit", path.join(ev, "red.log")))
  assert.ok(denied(dir, "shell", `echo PASS > ${ev}/verify-1/report.md`))
  assert.ok(!denied(dir, "edit", path.join(ev, "verify-1", "review.md")))
  assert.ok(!denied(dir, "edit", path.join(ev, "verify-2", "security.md")))
  assert.ok(!denied(dir, "shell", `gh pr checks 3 --watch > ${ev}/ci-1.log 2>&1`))
  assert.ok(denied(dir, "edit", path.join(engine.stateHome(), "abc", "15.json")))
  assert.ok(denied(dir, "shell", `echo '{}' > ${engine.stateHome()}/x.json`))
  assert.ok(denied(dir, "shell", "echo '{}' | node sdlc.mjs hook claude"))
})

test("after Gate 1: commits only off the base; pushes wait for PUBLISH, slice branches too; force never; merges into the base wait for Gate 2", async () => {
  const dir = repo()
  await toBuild(dir, "16")
  const t = tree(dir, "16")
  assert.ok(!denied(t, "edit", path.join(t, "lib.mjs")))
  assert.ok(!denied(t, "shell", "git commit -am work"))
  assert.ok(denied(dir, "shell", "git commit -am work"), "the main checkout is on main")
  assert.ok(denied(t, "shell", "git push -u origin 16-reverse-words"))
  assert.ok(denied(t, "shell", "git push origin 16-reverse-words--02"))
  assert.ok(denied(t, "shell", "git push --force origin 16-reverse-words"))
  assert.ok(denied(t, "shell", "git push origin HEAD:main"))
  assert.ok(denied(t, "shell", "gh pr merge 5 --squash"))
  assert.ok(denied(t, "shell", "gh pr ready 5"))
  assert.ok(denied(dir, "shell", "git merge --ff-only 16-reverse-words"))
  assert.ok(denied(dir, "shell", "git reset --hard 16-reverse-words"))
  assert.ok(denied(t, "shell", "git branch -f main 16-reverse-words"))
  assert.ok(denied(t, "shell", "git update-ref refs/heads/main HEAD"))
  assert.ok(!denied(t, "shell", "git merge --no-edit 16-reverse-words--02"), "merging a slice into the issue branch is the build")
  assert.ok(!denied(t, "shell", "git merge origin/main"), "merging the base in is allowed")
})

// ── Slices ─────────────────────────────────────────────────────────────

test("slices: a cycle, an undelivered row and an empty slice are refused; the guard enforces the graph and merges", async () => {
  const dir = repo()
  toGrill(dir, "17")
  contract(dir, "17", {
    rows: [
      `| C1 | reverse | ok | run.mjs | \`node run.mjs reverse "a b"\` | output contains "b a" |`,
      `| C2 | shout | ok | run.mjs | \`node run.mjs shout "a"\` | output contains "A!" |`,
    ],
  })
  const problems = () => engine.sliceProblems(engine.slicesOf(sdir(dir, "17")), engine.contractOf(sdir(dir, "17"))).join("\n")
  slices(dir, "17", "## 01: a\nBlocked by: 02\nDelivers: C1\n## 02: b\nBlocked by: 01\nDelivers: C2\n")
  assert.match(problems(), /cycle: 01 → 02 → 01/)
  slices(dir, "17", "## 01: a\nBlocked by: none\nDelivers: C1\n## 02: b\nBlocked by: 07\nDelivers:\n")
  assert.match(problems(), /blocked by 07, which does not exist/)
  assert.match(problems(), /slice 02 delivers no contract row/)
  assert.match(problems(), /no slice delivers C2/)
  slices(dir, "17", "## 01: reverse\nBlocked by: none\nDelivers: C1\n## 02: shout\nBlocked by: 01\nDelivers: C2\n")
  assert.equal(problems(), "")
  noSkills(dir, "17")
  engine.redRun(dir, "17")
  engine.gate(dir, "17", 1, "x")
  await wait(5)
  engine.humanSaid(dir, "yes")
  engine.advance(dir, "17", "BUILD")
  const t = tree(dir, "17")
  assert.match(engine.frontier(dir, "17"), /\| 02 \| shout \| 01 \| C2 \| blocked \|/)
  refused(() => engine.slice(dir, "17", "02"), /blocked by 01/)
  const one = engine.slice(dir, "17", "1").match(/^Worktree: (.+)$/m)[1]
  assert.equal(sh(one, "branch", "--show-current"), "17-reverse-words--01")
  commit(one, "lib.mjs", REVERSE, "slice 01")
  refused(() => engine.advance(t, "17", "VERIFY"), /slice 01 \(reverse\) is building/)
  sh(t, "merge", "-q", "--no-edit", "17-reverse-words--01")
  assert.match(engine.frontier(dir, "17"), /\| 02 \| shout \| 01 \| C2 \| ready \|/)
  refused(() => engine.advance(t, "17", "VERIFY"), /slice 02 \(shout\) is ready/)
  const two = engine.slice(dir, "17", "02").match(/^Worktree: (.+)$/m)[1]
  commit(two, "lib.mjs", `\nexport function shout(text) {\n  return text.toUpperCase() + "!"\n}\n`, "slice 02")
  sh(t, "merge", "-q", "--no-edit", "17-reverse-words--02")
  refused(() => engine.advance(t, "17", "VERIFY"), /slice worktrees still exist/)
  sh(dir, "worktree", "remove", one)
  sh(dir, "worktree", "remove", two)
  assert.match(engine.advance(t, "17", "VERIFY"), /17: VERIFY/)
})

// ── VERIFY: the guard runs and judges it ───────────────────────────────

test("verify: rows pass at HEAD, criteria bite, must-not-change rows hold, untested code survives and must be answered", async () => {
  const dir = repo()
  await toBuild(dir, "18")
  const t = tree(dir, "18")
  commit(t, "lib.mjs", `\nexport function reverse(text) {\n  if (text === undefined) {\n    return ""\n  }\n  return text.split(/\\s+/).filter(Boolean).reverse().join(" ")\n}\n`)
  refused(() => engine.verify(t, "18"), /runs at VERIFY/)
  engine.advance(t, "18", "VERIFY")
  const report = engine.verify(t, "18")
  assert.match(report, /\| C1 \| PASS \| fails \(BITES\) \| PASS \|/)
  assert.match(report, /\| K1 \| PASS \| passes \(holds\) \| PASS \|/)
  assert.match(report, /Problems: none/)
  const survivor = report.match(/\| (H\d+) \| block \| lib\.mjs:\d+-\d+ \| SURVIVES \|/)
  assert.ok(survivor, "the untested undefined-branch is found")
  assert.match(report, /\| block \| lib\.mjs:\d+-\d+ \| C1 \|/, "the function itself is caught by C1")
  assert.ok(fs.existsSync(path.join(sdir(dir, "18"), "evidence", "verify-1", "report.md")))
  refused(() => engine.advance(t, "18", "MERGE-READY"), /no evidence\/verify-1\/review\.md/)
  review(dir, "18", 1)
  refused(() => engine.advance(t, "18", "MERGE-READY"), new RegExp(`part ${survivor[1]} of the change survives every check`))
  engine.log(t, "18", `Survivor ${survivor[1]}: callers may pass nothing`)
  refused(() => engine.log(t, "18", "verified by hand [guard]"), /are written by the guard|guard/)
  refused(() => engine.log(t, "18", "Verify 2: all pass"), /guard/)
  engine.advance(t, "18", "MERGE-READY")
  assert.ok(!denied(t, "shell", "git push -u origin 18-reverse-words"), "after verify, the branch is pushed")
  for (const force of ["git push --force origin 18-reverse-words", "git push -f origin 18-reverse-words", "git push --force-with-lease", "git push origin +18-reverse-words"])
    assert.ok(denied(t, "shell", force), `${force} is refused even after verify`)
  refused(() => engine.gate(t, "18", 2, "merge?"), /no pr-body\.md/)
  write(path.join(sdir(dir, "18"), "pr-body.md"), "## Summary\nx\n## Evidence\nx\n## Merge Danger\nDoor: two-way\n## Contract\nx\n")
  refused(() => engine.gate(t, "18", 2, "merge?"), new RegExp(`does not name survivor ${survivor[1]}`))
  write(path.join(sdir(dir, "18"), "pr-body.md"), `## Summary\nx\n## Evidence\nNot caught: ${survivor[1]}\n## Merge Danger\nDoor: one-way\n## Contract\nx\n`)
  refused(() => engine.gate(t, "18", 2, "merge?"), /one-way door, so it is R2/)
  write(path.join(sdir(dir, "18"), "pr-body.md"), `## Summary\nx\n## Evidence\nNot caught: ${survivor[1]}\n## Merge Danger\nDoor: two-way\n## Contract\nx\n`)
  engine.gate(t, "18", 2, "merge?")
  assert.ok(denied(dir, "shell", "git merge 18-reverse-words"))
  await wait(5)
  engine.humanSaid(dir, "merge it")
  assert.ok(!denied(dir, "shell", "git merge 18-reverse-words"))
  assert.match(engine.report(t, "18"), /Grilling rounds 1, slices 1, verify rounds 1/)
})

test("verify: a test that passes without the change does not bite; a broken must-not-change row and a leaked secret fail", async () => {
  const dir = repo()
  await toBuild(dir, "19", {
    rows: [`| C1 | reversing | ok | run.mjs | \`node --test test/reverse.test.mjs\` | exit 0 |`, `| K1 | counting words | still 3 | run.mjs | \`node run.mjs wordCount " a b c"\` | output matches /^3$/m |`],
  })
  const t = tree(dir, "19")
  // C1's test is red at BASE (it does not exist yet), but it asserts nothing about reverse,
  // so it still passes with the source put back.
  commit(t, "test/reverse.test.mjs", `import test from "node:test"\nimport assert from "node:assert"\ntest("reverse", () => assert.ok(true))\n`, "test", false)
  commit(t, "lib.mjs", `${LIB}${REVERSE}`.replace("filter(Boolean).length", "length"), "change", false)
  commit(t, "config.mjs", `export const token = "ghp_${"a".repeat(36)}"\n`, "config", false)
  engine.advance(t, "19", "VERIFY")
  const report = engine.verify(t, "19")
  assert.match(report, /C1 DOES NOT BITE/)
  assert.match(report, /K1 FAILS at HEAD/)
  assert.match(report, /hygiene: secret in config\.mjs:1/)
  review(dir, "19", 1)
  refused(() => engine.advance(t, "19", "MERGE-READY"), /verify 1 has \d+ problem/)
})

test("verify goes stale with a new commit, refuses a contract changed after Gate 1, and stops after three failed rounds", async () => {
  const dir = repo()
  await toBuild(dir, "20")
  const t = tree(dir, "20")
  commit(t, "lib.mjs", REVERSE)
  engine.advance(t, "20", "VERIFY")
  engine.verify(t, "20")
  review(dir, "20", 1)
  commit(t, "lib.mjs", "\n// more\n")
  refused(() => engine.advance(t, "20", "MERGE-READY"), /the last verify was for/)
  const file = path.join(sdir(dir, "20"), "contract.md")
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('output contains "c b a"', "exit 0"))
  engine.verify(t, "20")
  review(dir, "20", 2)
  refused(() => engine.advance(t, "20", "MERGE-READY"), /contract\.md changed after Gate 1/)
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("| exit 0 |", '| output contains "nope" |'))
  const failing = repo()
  await toBuild(failing, "23", { rows: [`| C1 | x | y | run.mjs | \`node run.mjs reverse "a"\` | output contains "never" |`] })
  const f = tree(failing, "23")
  commit(f, "lib.mjs", REVERSE)
  engine.advance(f, "23", "VERIFY")
  for (let i = 0; i < 3; i++) assert.match(engine.verify(f, "23"), /C1 FAILS at HEAD/)
  refused(() => engine.verify(f, "23"), /3 verify rounds without a pass/)
})

test("verify refuses a dirty tree, a contract changed or swapped after Gate 1, a review of another commit or one axis, and R2 without security; the suite alone can catch a part", async () => {
  const dir = repo()
  toGrill(dir, "30")
  contract(dir, "30", { rows: [] })
  refused(() => engine.redRun(dir, "30"), /no criteria rows/)
  const r = repo()
  await toBuild(r, "30", { risk: 2, door: "one-way" })
  const t = tree(r, "30")
  const SHOUT = `\nexport function shout(text) {\n  return text.toUpperCase()\n}\n`
  commit(t, "test/shout.test.mjs", `import { test } from "node:test"\nimport assert from "node:assert"\nimport { shout } from "../lib.mjs"\ntest("shout", () => assert.equal(shout("a"), "A"))\n`, "test", false)
  commit(t, "lib.mjs", REVERSE + SHOUT)
  const file = path.join(sdir(r, "30"), "contract.md")
  const approved = fs.readFileSync(file, "utf8")
  fs.writeFileSync(file, approved.replace('output contains "c b a"', "exit 0"))
  refused(() => engine.advance(t, "30", "VERIFY"), /contract\.md changed after Gate 1: the contract changes only at a gate \(sdlc advance <key> GRILL/)
  fs.writeFileSync(file, approved)
  engine.advance(t, "30", "VERIFY")
  write(path.join(t, "scratch.txt"), "x")
  refused(() => engine.verify(t, "30"), /commit first: \?\? scratch\.txt/)
  fs.rmSync(path.join(t, "scratch.txt"))
  const report = engine.verify(t, "30")
  assert.match(report, /Problems: none/)
  assert.match(report, /\| block \| lib\.mjs:\d+-\d+ \| suite \|/, "only the suite notices shout undone")
  write(path.join(sdir(r, "30"), "evidence", "verify-1", "review.md"), "Commit: 0000000\n\n## Standards\nx\n## Spec\nx\n")
  refused(() => engine.advance(t, "30", "MERGE-READY"), /review\.md is not for HEAD/)
  write(path.join(sdir(r, "30"), "evidence", "verify-1", "review.md"), `Commit: ${sh(t, "rev-parse", "HEAD")}\n\n## Standards\nx\n`)
  refused(() => engine.advance(t, "30", "MERGE-READY"), /review\.md has no "## Spec" section/)
  review(r, "30", 1)
  refused(() => engine.advance(t, "30", "MERGE-READY"), /R2: no evidence\/verify-1\/security\.md/)
  write(path.join(sdir(r, "30"), "evidence", "verify-1", "security.md"), "Findings: none\n")
  // A verify of a different contract does not count, even once the file is put back.
  fs.writeFileSync(file, approved.replace('output contains "c b a"', "exit 0"))
  engine.verify(t, "30")
  fs.writeFileSync(file, approved)
  review(r, "30", 2)
  write(path.join(sdir(r, "30"), "evidence", "verify-2", "security.md"), "Findings: none\n")
  refused(() => engine.advance(t, "30", "MERGE-READY"), /the last verify ran a different contract/)
  engine.verify(t, "30")
  review(r, "30", 3)
  write(path.join(sdir(r, "30"), "evidence", "verify-3", "security.md"), "Findings: none\n")
  engine.advance(t, "30", "MERGE-READY")
})

test("verify fails a red suite, a flaky row, and a focused test", async () => {
  const dir = repo()
  await toBuild(dir, "31", {
    rows: [
      `| C1 | reversing "a b c" | "c b a" | run.mjs | \`node run.mjs reverse "a b c"\` | output contains "c b a" |`,
      `| C2 | flaky | x | run.mjs | \`test -f .seen \\|\\| { touch .seen; exit 1; }\` | exit 0 |`,
    ],
    slices: "## 01: both\nBlocked by: none\nDelivers: C1, C2\n",
  })
  const t = tree(dir, "31")
  commit(t, "lib.mjs", REVERSE)
  commit(t, "test/broken.test.mjs", `import { test } from "node:test"\nimport assert from "node:assert"\ntest.only("broken", () => assert.equal(1, 2))\n`, "test", false)
  engine.advance(t, "31", "VERIFY")
  const report = engine.verify(t, "31")
  assert.match(report, /the suite fails at HEAD/)
  assert.match(report, /C2 is FLAKY at HEAD/)
  assert.match(report, /hygiene: focused or skipped test in test\/broken\.test\.mjs:3/)
  assert.ok(!st(dir, "31").verify.at(-1).ok)
})

test("a wrong contract goes back to GRILL for Gate 1 again, which go does not skip; a K row that is the whole suite is refused", async () => {
  const dir = repo()
  toGrill(dir, "32", { said: "/ai-sdlc-pocock 32 go" })
  contract(dir, "32", { rows: [`| C1 | reversing "a b c" | "c b a" | run.mjs | \`node run.mjs reverse "a b c"\` | output contains "c b a" |`, `| K1 | old tests | pass | run.mjs | \`${SUITE}\` | exit 0 |`] })
  slices(dir, "32")
  noSkills(dir, "32")
  assert.match(engine.redRun(dir, "32"), /K1 is the whole suite/)
  refused(() => engine.advance(dir, "32", "BUILD"), /K1 is the whole suite/)
  contract(dir, "32")
  engine.redRun(dir, "32")
  assert.match(engine.advance(dir, "32", "BUILD"), /BUILD/, "go skips the first Gate 1")
  const t = tree(dir, "32")
  commit(t, "lib.mjs", REVERSE)
  engine.advance(t, "32", "VERIFY")
  refused(() => engine.advance(t, "32", "INTAKE"), /not a step of the loop/)
  engine.advance(t, "32", "GRILL", "C1 checks the wrong output")
  assert.ok(denied(t, "edit", path.join(t, "lib.mjs")), "no code edits while the contract is reopened")
  assert.ok(denied(t, "shell", "git commit -am more"))
  engine.redRun(dir, "32")
  refused(() => engine.advance(dir, "32", "BUILD"), /Gate 1 has not been opened/)
  engine.gate(dir, "32", 1, "the contract changed")
  await wait(5)
  engine.humanSaid(dir, "yes")
  engine.advance(dir, "32", "BUILD")
  assert.equal(Number(sh(t, "rev-list", "--count", "main..HEAD")), 1, "the commits stay")
  // A yes given at the first Gate 1 does not carry over to the reopened contract.
  const other = repo()
  await toBuild(other, "33")
  const o = tree(other, "33")
  commit(o, "lib.mjs", REVERSE)
  engine.advance(o, "33", "VERIFY")
  engine.advance(o, "33", "GRILL", "K1 pins the wrong thing")
  engine.redRun(other, "33")
  refused(() => engine.advance(other, "33", "BUILD"), /Gate 1 has not been opened/)
})

test("refactor rows are not expected to bite, and its changes are not load-bearing-checked", async () => {
  const dir = repo()
  await toBuild(dir, "24", {
    type: "refactor",
    risk: 0,
    rows: [`| C1 | counting | same | run.mjs | \`node run.mjs wordCount "a  b"\` | output contains "2" |`, `| K1 | counting | same | \`node --test test/word.test.mjs\` | exit 0 |`],
  })
  const t = tree(dir, "24")
  commit(t, "lib.mjs", `export function wordCount(text) {\n  const words = text.split(/\\s+/)\n  return words.filter(Boolean).length\n}\n`, "refactor", false)
  engine.advance(t, "24", "VERIFY")
  const report = engine.verify(t, "24")
  assert.match(report, /Problems: none/)
  assert.doesNotMatch(report, /Load-bearing/)
})

// ── Units: what "undone alone" means ───────────────────────────────────

test("units: every hunk, and inside added code every block with its closing brace", () => {
  const lines = ["export function f(x) {", "  if (x) {", "    return 1", "  }", "  return 2", "}", "", "def g():", "    pass"]
  assert.deepEqual(checks.blocks(lines), [
    { from: 1, to: 6 },
    { from: 2, to: 4 },
    { from: 8, to: 9 },
  ])
  assert.equal(checks.kindOf("src/lib/test/x.js"), "test")
  assert.equal(checks.kindOf("pkg/thing_test.go"), "test")
  assert.equal(checks.kindOf("src/Thing.test.ts"), "test")
  assert.equal(checks.kindOf("app/src/main/java/FooTest.java"), "test")
  assert.equal(checks.kindOf("README.md"), "doc")
  assert.equal(checks.kindOf("src/lib.ts"), "source")
  assert.equal(checks.kindOf("qa/check.js", ["qa/**"]), "test")
  const dir = repo()
  const base = sh(dir, "rev-parse", "HEAD")
  write(path.join(dir, "lib.mjs"), LIB.replace("filter(Boolean)", "filter((w) => w)") + REVERSE)
  sh(dir, "commit", "-qam", "x")
  const units = checks.units(dir, base, "HEAD", [{ file: "lib.mjs", status: "M" }])
  assert.deepEqual(
    units.map((u) => u.what),
    ["changed lines", "block"],
  )
  assert.deepEqual(units.map((u) => [u.line, u.to]), [[2, undefined], [5, 7]])
})

// ── Your own skills ────────────────────────────────────────────────────

test("your skills: found in every place, Matt Pocock's pre-marked core, other loops process; rules need S rows, review skills need review.md", async () => {
  const dir = repo()
  const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pocock-other-")))
  const skill = (folder, name, extra = "") => write(path.join(folder, name, "SKILL.md"), `---\nname: ${name}\ndescription: >\n  Rules for ${name}.\n  Second line.\n${extra}---\n# ${name}\n`)
  skill(path.join(dir, ".agents/skills"), "house-rules")
  skill(path.join(other, ".claude/skills"), "frontend-rules", "disable-model-invocation: true\n")
  skill(path.join(process.env.HOME, ".claude/skills"), "reviewer")
  skill(path.join(process.env.HOME, ".claude/plugins/cache/m/p/1.0/skills"), "ai-sdlc-superpowers")
  toGrill(dir, "25")
  engine.skills(dir, "25", [other])
  const text = fs.readFileSync(path.join(sdir(dir, "25"), "skills.md"), "utf8")
  assert.match(text, /^\| tdd \| core \|/m)
  assert.match(text, /^\| grilling \| core \|/m)
  assert.match(text, /^\| ai-sdlc-superpowers \| process \|/m)
  assert.match(text, /^\| house-rules \| \? \| +\| Rules for house-rules\. Second line\./m)
  assert.match(text, /^\| frontend-rules \| \? \| +\| \(manual only\)/m)
  assert.match(text, /^\| reviewer \| \? \|/m)
  contract(dir, "25")
  slices(dir, "25")
  engine.redRun(dir, "25")
  engine.gate(dir, "25", 1, "x")
  await wait(5)
  engine.humanSaid(dir, "yes")
  refused(() => engine.advance(dir, "25", "BUILD"), /rows without a decision.*house-rules/)
  const file = path.join(sdir(dir, "25"), "skills.md")
  fs.writeFileSync(file, text.replace("| house-rules | ? |", "| house-rules | rules, guidance |").replace("| frontend-rules | ? |", "| frontend-rules | none |").replace("| reviewer | ? |", "| reviewer | review |"))
  refused(() => engine.advance(dir, "25", "BUILD"), /marks house-rules as rules, but no S row/)
  contract(dir, "25", {
    rows: [
      `| C1 | reversing "a b c" | "c b a" | run.mjs | \`node run.mjs reverse "a b c"\` | exit 0 and output contains "c b a" |`,
      "| S1 | exported functions are documented | `grep -c '^/\\*\\*' lib.mjs` | output matches /^[1-9]/ | house-rules |",
    ],
  })
  engine.redRun(dir, "25")
  const good = fs.readFileSync(path.join(sdir(dir, "25"), "contract.md"), "utf8")
  write(path.join(sdir(dir, "25"), "contract.md"), good.replace("| house-rules |\n", "| house-rules |\n| S2 | x | `true` | exit 0 | reviewer |\n"))
  refused(() => engine.advance(dir, "25", "BUILD"), /S2 names reviewer, which skills\.md does not mark as rules/)
  write(path.join(sdir(dir, "25"), "contract.md"), good)
  engine.skills(dir, "25", [other])
  assert.match(fs.readFileSync(file, "utf8"), /^\| house-rules \| rules, guidance \|/m, "a rescan keeps decisions")
  engine.advance(dir, "25", "BUILD")
  refused(() => engine.skills(dir, "25", [other]), /skills are decided before Gate 1/)
  const t = tree(dir, "25")
  commit(t, "lib.mjs", `\n/** Reverses the words. */${REVERSE}`)
  engine.advance(t, "25", "VERIFY")
  assert.match(engine.verify(t, "25"), /\| S1 \| PASS \| — \| PASS \|/)
  review(dir, "25", 1)
  refused(() => engine.advance(t, "25", "MERGE-READY"), /skill reviewer is marked review, but review\.md does not show its findings/)
  review(dir, "25", 1, "reviewer: nothing found\n")
  engine.advance(t, "25", "MERGE-READY")
  assert.match(engine.report(t, "25"), /Your skills: caught nothing this time; passed first time: S1 house-rules/)
})

// ── The autopilot and its limits ───────────────────────────────────────

test("the idle nudge skips open gates and background work, stops at three per stage, and reminds once when the loop never started", () => {
  const dir = repo()
  engine.humanSaid(dir, "/ai-sdlc-pocock 26")
  assert.match(engine.idle(dir), /no issue was started with the guard/)
  assert.equal(engine.idle(dir), undefined, "one reminder only")
  engine.humanSaid(dir, "/ai-sdlc-pocock 26")
  engine.start(dir, "26", "x")
  assert.equal(engine.idle(dir, { background: true }), undefined)
  for (let i = 1; i <= 3; i++) assert.match(engine.idle(dir), /26 is at INTAKE/)
  assert.equal(engine.idle(dir), undefined)
  engine.humanSaid(dir, "carry on")
  assert.match(engine.idle(dir), /26 is at INTAKE/, "the person speaking resets the count")
  write(path.join(sdir(dir, "26"), "issue.md"), "x")
  engine.advance(dir, "26", "GROUND-TRUTH")
  engine.baseline(dir, "26", { none: "x" })
  write(path.join(sdir(dir, "26"), "reality.md"), "Verdict: CURRENT\n")
  engine.advance(dir, "26", "GRILL")
  engine.gate(dir, "26", 1, "x")
  assert.equal(engine.idle(dir), undefined, "never past an open gate")
})

test("a repository with no issue in the loop is left alone", () => {
  const dir = repo()
  assert.equal(engine.guard(dir, "shell", ["git push --force origin main"]), undefined)
  assert.equal(engine.guard(dir, "edit", [path.join(dir, "lib.mjs")]), undefined)
  assert.equal(engine.idle(dir), undefined)
})

// ── Hosts ──────────────────────────────────────────────────────────────

test("the command line and the Claude Code hook entry", () => {
  const dir = repo()
  const run = (args, input) => spawnSync("node", [cli, ...args], { cwd: dir, encoding: "utf8", input, env: process.env })
  assert.match(run(["start", "27", "Reverse", "words"]).stdout, /Started 27 at INTAKE[\s\S]*branch 27-reverse-words/)
  assert.equal(run(["advance", "27", "GRILL"]).status, 1)
  const hook = (event) => JSON.parse(run(["hook", "claude"], JSON.stringify({ cwd: dir, ...event })).stdout || "{}")
  const t = tree(dir, "27")
  assert.equal(hook({ hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(t, "lib.mjs") }, cwd: t }).hookSpecificOutput.permissionDecision, "deny")
  assert.equal(hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "git commit -m x" }, cwd: t }).hookSpecificOutput.permissionDecision, "deny")
  assert.deepEqual(hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } }), {})
  assert.equal(hook({ hook_event_name: "Stop", background_tasks: [{ status: "running" }] }).decision, undefined)
  assert.equal(hook({ hook_event_name: "Stop", background_tasks: [] }).decision, "block")
  assert.equal(run(["hook", "claude"], "not json").status, 0, "a broken event never breaks the host")
})

test("the OpenCode plugin registers the skill, both agents and the command, says when Matt Pocock's skills are missing, and guards", async () => {
  assert.equal(loops.pocock, plugin)
  assert.equal(rootPlugin.id, "ai-sdlc")
  const set = { skills: [], agents: {}, commands: [], prompts: [], hooks: {}, synthetic: [] }
  const dir = repo()
  const editor = {
    update: (id, fn) => {
      const item = set.agents[id] ?? { id, permissions: [{ action: "*", resource: "*", effect: "allow" }] }
      fn(item)
      set.agents[id] = item
    },
  }
  const ctx = (skillIds) => ({
    options: { loops: ["pocock"] },
    session: { hook: async (name, fn) => void (set.hooks[name] = fn), get: async () => ({ location: { directory: dir } }), prompt: async (m) => void set.prompts.push(m), synthetic: async (m) => void set.synthetic.push(m) },
    permission: { hook: async (name, fn) => void (set.hooks[`permission.${name}`] = fn) },
    skill: { list: async () => ({ data: skillIds.map((id) => ({ id })) }), transform: async (fn) => fn({ add: (s) => set.skills.push(s) }) },
    agent: { transform: async (fn) => fn(editor) },
    command: { transform: async (fn) => fn({ add: (c) => set.commands.push(c) }) },
  })
  // A package manager may drop the executable bit; setup puts it back.
  fs.chmodSync(cli, 0o644)
  try {
    await rootPlugin.setup(ctx(["tdd", "code-review", "grilling"]))
  } finally {
    const mode = fs.statSync(cli).mode
    fs.chmodSync(cli, 0o755)
    assert.equal(mode & 0o111, 0o111, "setup makes sdlc.mjs executable")
  }
  assert.deepEqual(set.skills.map((s) => s.id), ["ai-sdlc-pocock"], "options.loops keeps the Superpowers loop out")
  assert.ok(/^# Matt Pocock SDLC/m.test(set.skills[0].content))
  assert.deepEqual(Object.keys(set.agents).sort(), ["ai-sdlc-pocock-implementer", "ai-sdlc-pocock-security"])
  const rules = (id) => set.agents[id].permissions.slice(1).map((r) => `${r.action} ${r.resource} ${r.effect}`)
  assert.deepEqual(rules("ai-sdlc-pocock-security"), ["edit * deny", "shell * deny", "subagent * deny", "webfetch * deny"])
  assert.ok(rules("ai-sdlc-pocock-implementer").includes("shell git push* deny"))
  await set.commands[0].execute({ sessionID: "S", prompt: { text: " 42 go " }, delivery: "immediate" })
  assert.match(set.prompts[0].text, /follow it for: 42 go\n/)
  set.commands.length = 0
  await plugin.setup(ctx(["tdd"]))
  await set.commands[0].execute({ sessionID: "S", prompt: { text: "42" } })
  assert.match(set.prompts.at(-1).text, /^Matt Pocock's skills are not installed/)

  engine.start(dir, "28", "x")
  const permit = async (action, resources) => {
    const event = { sessionID: "S", action, resources, effect: "allow" }
    await set.hooks["permission.evaluate"](event)
    return event.effect
  }
  assert.equal(await permit("edit", ["lib.mjs"]), "deny")
  assert.equal(await permit("shell", ["ls"]), "allow")
  await set.hooks["experimental.idle"]({ sessionID: "S", background: [{ sessionID: "S" }] })
  assert.equal(set.synthetic.length, 0)
  await set.hooks["experimental.idle"]({ sessionID: "S", background: [] })
  assert.match(set.synthetic[0].text, /28 is at INTAKE/)
  write(path.join(sdir(dir, "28"), "issue.md"), "x")
  engine.advance(dir, "28", "GROUND-TRUTH")
  engine.baseline(dir, "28", { none: "x" })
  write(path.join(sdir(dir, "28"), "reality.md"), "Verdict: CURRENT\n")
  engine.advance(dir, "28", "GRILL")
  engine.gate(dir, "28", 1, "x")
  await wait(5)
  await set.hooks.prompt({ sessionID: "S", prompt: { text: "yes" }, metadata: { sessionOrigin: { sessionID: "OTHER" } } })
  assert.equal(st(dir, "28").gates["1"].answer, undefined, "a relayed prompt is not the person")
  await set.hooks.prompt({ sessionID: "S", prompt: { text: "yes" } })
  assert.equal(st(dir, "28").gates["1"].answer, "yes")
})
