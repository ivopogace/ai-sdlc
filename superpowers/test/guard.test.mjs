import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as engine from "../skills/ai-sdlc-superpowers/scripts/engine.mjs"
import plugin from "../hosts/opencode/index.js"
import rootPlugin from "../../index.js"

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const cli = path.join(root, "skills/ai-sdlc-superpowers/scripts/sdlc.mjs")
const sh = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function repo() {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sdlc-guard-")))
  process.env.SDLC_STATE_HOME = path.join(dir, ".state-home")
  sh(dir, "init", "-q", "-b", "main")
  sh(dir, "config", "user.email", "t@example.invalid")
  sh(dir, "config", "user.name", "t")
  fs.writeFileSync(path.join(dir, ".gitignore"), ".state-home/\n")
  fs.writeFileSync(path.join(dir, "a.py"), "x = 1\n")
  sh(dir, "add", ".")
  sh(dir, "commit", "-qm", "base")
  return dir
}
const issue = (dir, key) => engine.issueDir(engine.repoRoot(dir), key)
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
const contract = (dir, key, { risk = 1, lane = "EXPRESS" } = {}) =>
  write(
    path.join(issue(dir, key), "contract.md"),
    `# Contract: ${key}\n\nRisk: R${risk} (small)\nReality: CURRENT\nLane: ${lane}\nBase: main @ ${sh(dir, "rev-parse", "--short", "main")}\n\n## Criteria\n\n| # | When | then | Check | Pass when |\n|---|---|---|---|---|\n| C1 | x | y | \`pytest\` | exit 0 |\n`,
  )
const refused = (fn, pattern) => assert.throws(fn, (e) => e instanceof engine.Refusal && pattern.test(e.message))
const denied = (dir, action, resource) => engine.guard(dir, action, [resource])?.deny === true

function toShape(dir, key, verdict = "CURRENT", said = `/ai-sdlc-superpowers ${key}`) {
  engine.humanSaid(dir, said)
  engine.start(dir, key)
  engine.advance(dir, key, "GROUND-TRUTH")
  write(path.join(issue(dir, key), "reality.md"), `Notes.\n\nVerdict: ${verdict} — reason\n`)
  engine.advance(dir, key, "SHAPE")
}

test("a stop verdict cannot go on to SHAPE and ends at DONE", () => {
  const dir = repo()
  engine.start(dir, "7")
  engine.advance(dir, "7", "GROUND-TRUTH")
  write(path.join(issue(dir, "7"), "reality.md"), "Already shipped.\n\n**Verdict:** DONE — merged in #3\n")
  refused(() => engine.advance(dir, "7", "SHAPE"), /verdict is DONE/)
  assert.match(engine.advance(dir, "7", "DONE"), /7: DONE/)
})

test("Gate 1 passes only on the person's own message, never on the model's word", async () => {
  const dir = repo()
  toShape(dir, "8", "DRIFTED")
  contract(dir, "8")
  refused(() => engine.advance(dir, "8", "BUILD"), /Gate 1 has not been opened/)
  engine.gate(dir, "8", 1, "design + contract")
  refused(() => engine.advance(dir, "8", "BUILD"), /no answer from the person/)
  refused(() => engine.log(dir, "8", "Gate 1: answered by the person — yes"), /written by the guard/)
  await wait(5)
  engine.humanSaid(dir, "no, the limit should be 50")
  refused(() => engine.advance(dir, "8", "BUILD"), /not a clear yes/)
  engine.gate(dir, "8", 1, "revised")
  await wait(5)
  engine.humanSaid(dir, "looks good, go ahead")
  assert.match(engine.advance(dir, "8", "BUILD"), /BUILD/)
})

test("go skips Gate 1 only for a CURRENT ticket at R0 or R1", () => {
  const dir = repo()
  toShape(dir, "9", "CURRENT", "/ai-sdlc-superpowers 9 go")
  contract(dir, "9", { risk: 2, lane: "FULL" })
  refused(() => engine.advance(dir, "9", "PLAN"), /Gate 1 has not been opened/)
  contract(dir, "9", { risk: 2, lane: "STANDARD" })
  refused(() => engine.advance(dir, "9", "PLAN"), /R2 work runs the FULL lane/)
  contract(dir, "9", { risk: 0, lane: "EXPRESS" })
  engine.advance(dir, "9", "BUILD")
  assert.match(fs.readFileSync(path.join(issue(dir, "9"), "ledger.md"), "utf8"), /Gate 1 skipped: go, CURRENT, R0/)
  const drifted = repo()
  toShape(drifted, "10", "DRIFTED", "/ai-sdlc-superpowers 10 go")
  contract(drifted, "10", { risk: 0 })
  refused(() => engine.advance(drifted, "10", "BUILD"), /Gate 1 has not been opened/)
})

test("edits and commits wait for Gate 1; the guard's own state is off limits", () => {
  const dir = repo()
  engine.start(dir, "11")
  assert.ok(denied(dir, "edit", path.join(dir, "a.py")))
  assert.ok(!denied(dir, "edit", path.join(issue(dir, "11"), "reality.md")))
  assert.ok(!denied(dir, "edit", path.join(dir, "docs/superpowers/specs/x.md")))
  assert.ok(!denied(dir, "edit", "/tmp/scratch.txt"))
  assert.ok(denied(dir, "shell", "git commit -m wip"))
  assert.ok(denied(dir, "shell", "cd sub && git commit -am wip"))
  assert.ok(!denied(dir, "shell", "python3 -m pytest -q"))
  assert.ok(denied(dir, "shell", `echo '{}' > ${engine.stateHome()}/x.json`))
  assert.ok(denied(dir, "edit", path.join(engine.stateHome(), "abc", "11.json")))
  assert.ok(denied(dir, "shell", "echo '{}' | node sdlc.mjs hook claude"))
})

test("VERIFY needs commits on a branch; PUBLISH a clean report for exactly HEAD; push and merge are guarded", async () => {
  const dir = repo()
  toShape(dir, "12", "CURRENT", "/ai-sdlc-superpowers 12 go")
  contract(dir, "12")
  engine.advance(dir, "12", "BUILD")
  refused(() => engine.advance(dir, "12", "VERIFY"), /base branch main/)
  assert.ok(denied(dir, "shell", "git commit -am change"))
  sh(dir, "switch", "-qc", "issue-12")
  fs.writeFileSync(path.join(dir, "a.py"), "x = 2\n")
  refused(() => engine.advance(dir, "12", "VERIFY"), /uncommitted/)
  sh(dir, "commit", "-qam", "change")
  assert.ok(denied(dir, "shell", "git push -u origin issue-12"))
  engine.advance(dir, "12", "VERIFY")
  const head = sh(dir, "rev-parse", "HEAD")
  const report = path.join(issue(dir, "12"), "evidence", "verify-1", "report.md")
  write(report, `Commit: ${head}\n\n| Check | Result | Evidence |\n|---|---|---|\n| C1 | PASS | c1.log |\n| Full suite | FAIL | suite.log |\n| Bite | BITES | bite.log |\n`)
  refused(() => engine.advance(dir, "12", "MERGE-READY"), /not passing: \| Full suite \| FAIL/)
  refused(() => engine.advance(dir, "12", "MERGE-READY"), /Hygiene/)
  write(report, `Commit: ${head.slice(0, 7)}\n\n| Check | Result | Evidence |\n|---|---|---|\n| C1 | PASS | c1.log |\n| Full suite | PASS | suite.log |\n| Bite | BITES | bite.log |\n`)
  engine.log(dir, "12", "Hygiene: clean")
  engine.advance(dir, "12", "MERGE-READY")
  assert.ok(denied(dir, "shell", "gh pr merge 5 --squash"))
  assert.ok(denied(dir, "shell", "git push --force origin issue-12"))
  sh(dir, "switch", "-q", "main")
  assert.ok(denied(dir, "shell", "git merge --ff-only issue-12"))
  assert.ok(denied(dir, "shell", "git branch -f main issue-12"))
  assert.ok(denied(dir, "shell", "git update-ref refs/heads/main issue-12"))
  assert.ok(denied(dir, "shell", "git push origin issue-12:main"))
  engine.gate(dir, "12", 2, "merge?")
  await wait(5)
  engine.humanSaid(dir, "yes, merge it")
  assert.ok(!denied(dir, "shell", "gh pr merge 5 --squash"))
  assert.ok(!denied(dir, "shell", "git merge --ff-only issue-12"))
  assert.ok(denied(dir, "shell", "git push --force origin issue-12"))
})

test("a report goes stale after a new commit", () => {
  const dir = repo()
  toShape(dir, "13", "CURRENT", "/ai-sdlc-superpowers 13 go")
  contract(dir, "13")
  engine.advance(dir, "13", "BUILD")
  sh(dir, "switch", "-qc", "issue-13")
  fs.writeFileSync(path.join(dir, "a.py"), "x = 3\n")
  sh(dir, "commit", "-qam", "one")
  engine.advance(dir, "13", "VERIFY")
  write(path.join(issue(dir, "13"), "evidence", "verify-1", "report.md"), `Commit: ${sh(dir, "rev-parse", "HEAD")}\n| C1 | PASS | x |\n| Bite | BITES | y |\n`)
  engine.log(dir, "13", "Hygiene: clean")
  fs.writeFileSync(path.join(dir, "a.py"), "x = 4\n")
  sh(dir, "commit", "-qam", "two")
  refused(() => engine.advance(dir, "13", "MERGE-READY"), /verify again/)
})

test("with two gates open, an answer goes only to the key it names", async () => {
  const dir = repo()
  for (const key of ["21", "22"]) {
    toShape(dir, key, "DRIFTED")
    contract(dir, key)
    engine.gate(dir, key, 1, "x")
  }
  await wait(5)
  engine.humanSaid(dir, "21 is fine, approve")
  engine.advance(dir, "21", "BUILD")
  refused(() => engine.advance(dir, "22", "BUILD"), /no answer from the person/)
})

test("the idle nudge skips open gates and background work, and stops after three per stage", () => {
  const dir = repo()
  engine.start(dir, "15")
  assert.equal(engine.idle(dir, { background: true }), undefined)
  const nudges = [1, 2, 3, 4, 5].map(() => engine.idle(dir)).filter(Boolean)
  assert.equal(nudges.length, 3)
  assert.match(nudges[0], /15 is at INTAKE/)
  engine.advance(dir, "15", "GROUND-TRUTH")
  assert.match(engine.idle(dir), /GROUND-TRUTH/)
  write(path.join(issue(dir, "15"), "reality.md"), "Verdict: CURRENT\n")
  engine.advance(dir, "15", "SHAPE")
  engine.gate(dir, "15", 1, "x")
  assert.equal(engine.idle(dir), undefined)
})

test("a repository with no issue in the loop is left alone", () => {
  const dir = repo()
  assert.ok(!denied(dir, "shell", "gh pr merge 1"))
  assert.ok(!denied(dir, "edit", path.join(dir, "a.py")))
  assert.equal(engine.idle(dir), undefined)
})

test("the command line and the Claude Code hook entry", () => {
  const dir = repo()
  const env = { ...process.env, SDLC_STATE_HOME: process.env.SDLC_STATE_HOME }
  const run = (args, input) => spawnSync("node", [cli, ...args], { cwd: dir, env, input, encoding: "utf8" })
  const hook = (event) => run(["hook", "claude"], JSON.stringify({ cwd: dir, ...event }))
  hook({ hook_event_name: "UserPromptSubmit", prompt: "/ai-sdlc-superpowers 31" })
  assert.match(run(["start", "31"]).stdout, /Started 31 at INTAKE/)
  const deny = JSON.parse(hook({ hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: path.join(dir, "a.py") } }).stdout)
  assert.equal(deny.hookSpecificOutput.permissionDecision, "deny")
  assert.equal(hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "ls" } }).stdout, "")
  const stop = JSON.parse(hook({ hook_event_name: "Stop", stop_hook_active: false }).stdout)
  assert.equal(stop.decision, "block")
  const bad = run(["advance", "31", "SHAPE"])
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /not a step of the loop/)
  run(["advance", "31", "ground-truth"])
  write(path.join(issue(dir, "31"), "reality.md"), "Verdict: CURRENT\n")
  run(["advance", "31", "SHAPE"])
  contract(dir, "31")
  run(["gate", "31", "1", "contract"])
  const answer = JSON.parse(hook({ hook_event_name: "UserPromptSubmit", prompt: "approved" }).stdout)
  assert.match(answer.hookSpecificOutput.additionalContext, /31 Gate 1/)
  assert.equal(run(["advance", "31", "BUILD"]).status, 0)
  assert.match(run(["report", "31"]).stdout, /refused advances 1, autopilot nudges 1/)
})

test("the OpenCode adapter: prompts, relayed prompts, permissions, idle", async () => {
  const dir = repo()
  const hooks = {}
  const synthetic = []
  const ctx = {
    session: {
      get: async () => ({ location: { directory: dir } }),
      hook: async (name, fn) => void (hooks[name] = fn),
      synthetic: async (m) => void synthetic.push(m),
    },
    permission: { hook: async (name, fn) => void (hooks[`permission.${name}`] = fn) },
  }
  await plugin.setup(ctx)
  const say = (text, metadata) => hooks.prompt({ sessionID: "S", prompt: { text }, metadata })
  const permit = async (action, resources) => {
    const event = { sessionID: "S", action, resources, effect: "allow" }
    await hooks["permission.evaluate"](event)
    return event
  }
  await say("/ai-sdlc-superpowers 41")
  engine.start(dir, "41")
  assert.equal((await permit("edit", ["a.py"])).effect, "deny")
  assert.equal((await permit("shell", ["ls"])).effect, "allow")
  engine.advance(dir, "41", "GROUND-TRUTH")
  write(path.join(issue(dir, "41"), "reality.md"), "Verdict: CURRENT\n")
  engine.advance(dir, "41", "SHAPE")
  contract(dir, "41")
  engine.gate(dir, "41", 1, "x")
  await wait(5)
  await say("approve", { sessionOrigin: { sessionID: "OTHER" } })
  refused(() => engine.advance(dir, "41", "BUILD"), /no answer/)
  await hooks["experimental.idle"]({ sessionID: "S", background: [] })
  assert.equal(synthetic.length, 0)
  await say("approve")
  engine.advance(dir, "41", "BUILD")
  await hooks["experimental.idle"]({ sessionID: "S", background: [{ kind: "shell", sessionID: "S" }] })
  assert.equal(synthetic.length, 0)
  await hooks["experimental.idle"]({ sessionID: "S", background: [] })
  assert.match(synthetic[0].text, /41 is at BUILD/)
})

test("the OpenCode plugin registers the skill, both agents and the command", async () => {
  assert.equal(rootPlugin, plugin)
  const skills = []
  const agents = {}
  const commands = []
  const prompts = []
  const editor = {
    update: (id, fn) => {
      const item = agents[id] ?? { id, permissions: [{ action: "*", resource: "*", effect: "allow" }] }
      fn(item)
      agents[id] = item
    },
  }
  await plugin.setup({
    session: { hook: async () => {}, get: async () => ({}), prompt: async (m) => void prompts.push(m) },
    permission: { hook: async () => {} },
    skill: { transform: async (fn) => fn({ add: (s) => skills.push(s) }) },
    agent: { transform: async (fn) => fn(editor) },
    command: { transform: async (fn) => fn({ add: (c) => commands.push(c) }) },
  })
  assert.equal(skills.length, 1)
  assert.equal(skills[0].id, "ai-sdlc-superpowers")
  assert.ok(fs.existsSync(skills[0].path) && /^# Superpowers SDLC/m.test(skills[0].content))
  assert.deepEqual(Object.keys(agents).sort(), ["sdlc-security-reviewer", "sdlc-verifier"])
  assert.equal(agents["sdlc-verifier"].mode, "subagent")
  assert.ok(!agents["sdlc-verifier"].system.startsWith("---"))
  const rules = (id) => agents[id].permissions.slice(1).map((r) => `${r.action} ${r.resource} ${r.effect}`)
  assert.deepEqual(rules("sdlc-verifier"), ["shell * allow", "edit * deny", "subagent * deny", "shell git push* deny", "shell gh * deny"])
  assert.deepEqual(rules("sdlc-security-reviewer"), ["edit * deny", "shell * deny", "subagent * deny", "webfetch * deny"])
  assert.equal(commands[0].name, "ai-sdlc-superpowers")
  await commands[0].execute({ sessionID: "S", prompt: { text: " 42 go " }, delivery: "immediate" })
  assert.match(prompts[0].text, /follow it for: 42 go\n/)
  assert.equal(prompts[0].sessionID, "S")

  const commandWith = async (skillIds) => {
    const added = []
    const sent = []
    await plugin.setup({
      session: { hook: async () => {}, get: async () => ({}), prompt: async (m) => void sent.push(m) },
      permission: { hook: async () => {} },
      skill: { list: async () => ({ data: skillIds.map((id) => ({ id })) }), transform: async () => {} },
      command: { transform: async (fn) => fn({ add: (c) => added.push(c) }) },
    })
    await added[0].execute({ sessionID: "S", prompt: { text: "42" }, delivery: "immediate" })
    return sent[0].text
  }
  assert.match(await commandWith(["opencode"]), /^Superpowers is not installed/)
  assert.match(await commandWith(["brainstorming", "writing-plans"]), /follow it for: 42/)
})

test("a slash command or a question is not a yes", async () => {
  const dir = repo()
  toShape(dir, "51", "DRIFTED")
  contract(dir, "51")
  engine.gate(dir, "51", 1, "x")
  await wait(5)
  engine.humanSaid(dir, "/ai-sdlc-superpowers 52 go")
  refused(() => engine.advance(dir, "51", "BUILD"), /no answer from the person/)
  engine.humanSaid(dir, "what does C2 check exactly?")
  refused(() => engine.advance(dir, "51", "BUILD"), /not a clear yes/)
  engine.gate(dir, "51", 1, "answered the question")
  await wait(5)
  engine.humanSaid(dir, "ok")
  engine.advance(dir, "51", "BUILD")
})

test("only the verifier writes the verifier's report", () => {
  const dir = repo()
  engine.start(dir, "61")
  const report = path.join(issue(dir, "61"), "evidence", "verify-1", "report.md")
  assert.equal(engine.guard(dir, "edit", [report])?.deny, true)
  assert.equal(engine.guard(dir, "shell", [`cat > ${report} <<'E'\nCommit: x\nE`])?.deny, true)
  assert.equal(engine.guard(dir, "shell", [`cat ${report}`]), undefined)
  assert.equal(engine.guard(dir, "shell", [`cat > ${report} <<'E'\nCommit: x\nE`], { agent: "ai-sdlc-superpowers:sdlc-verifier" }), undefined)
  assert.equal(engine.guard(dir, "edit", [report], { agent: "sdlc-verifier" }), undefined)
  assert.equal(engine.guard(dir, "edit", [report], { agent: "general" })?.deny, true)
})

test("a /ai-sdlc-superpowers request that never started the loop gets one reminder", () => {
  const dir = repo()
  engine.humanSaid(dir, "/ai-sdlc-superpowers ISSUE.md go")
  assert.match(engine.idle(dir), /no issue was started with the guard/)
  assert.equal(engine.idle(dir), undefined)
  engine.humanSaid(dir, "/ai-sdlc-superpowers 71")
  engine.start(dir, "71")
  assert.match(engine.idle(dir) ?? "", /71 is at INTAKE/)
})

// Each test below pins one rule that a deliberate break of the guard once
// slipped past (a mutation check: break the rule, the suite must fail).

function fakeGh(dir, json) {
  const bin = path.join(dir, ".fake-bin")
  write(path.join(bin, "gh"), `#!/bin/sh\ncat "${path.join(bin, "out.json")}"\n`)
  fs.chmodSync(path.join(bin, "gh"), 0o755)
  write(path.join(bin, "out.json"), JSON.stringify(json))
  if (!process.env.PATH.startsWith(bin)) process.env.PATH = `${bin}:${process.env.PATH}`
  return (next) => write(path.join(bin, "out.json"), JSON.stringify(next))
}

function toVerify(dir, key) {
  toShape(dir, key, "CURRENT", `/ai-sdlc-superpowers ${key} go`)
  contract(dir, key)
  engine.advance(dir, key, "BUILD")
  sh(dir, "switch", "-qc", `issue-${key}`)
  fs.writeFileSync(path.join(dir, "a.py"), `x = ${key}\n`)
  sh(dir, "commit", "-qam", "change")
  engine.advance(dir, key, "VERIFY")
}
const cleanReport = (dir, key) =>
  write(path.join(issue(dir, key), "evidence", "verify-1", "report.md"), `Commit: ${sh(dir, "rev-parse", "HEAD")}\n\n| Check | Result |\n|---|---|\n| C1 | PASS |\n| Bite | BITES |\n`)

test("SHAPE needs a verdict, and the contract needs criteria rows", () => {
  const dir = repo()
  engine.start(dir, "71")
  engine.advance(dir, "71", "GROUND-TRUTH")
  write(path.join(issue(dir, "71"), "reality.md"), "Looked at it, seems fine.\n")
  refused(() => engine.advance(dir, "71", "SHAPE"), /no "Verdict: <VERDICT>" line/)
  write(path.join(issue(dir, "71"), "reality.md"), "Verdict: CURRENT\n")
  engine.advance(dir, "71", "SHAPE")
  write(path.join(issue(dir, "71"), "contract.md"), "# Contract: 71\n\nRisk: R1\nLane: EXPRESS\n\nWe will make it work.\n")
  refused(() => engine.advance(dir, "71", "BUILD"), /no criteria rows/)
})

test("a no is not a yes, even with a yes-word in it, and an answer before the gate does not count", async () => {
  const dir = repo()
  toShape(dir, "72", "DRIFTED")
  contract(dir, "72")
  engine.humanSaid(dir, "yes")
  await wait(5)
  engine.gate(dir, "72", 1, "x")
  refused(() => engine.advance(dir, "72", "BUILD"), /no answer from the person/)
  engine.humanSaid(dir, "yes", Date.now() - 60_000)
  refused(() => engine.advance(dir, "72", "BUILD"), /no answer from the person/)
  await wait(5)
  engine.humanSaid(dir, "no, that is not okay")
  refused(() => engine.advance(dir, "72", "BUILD"), /not a clear yes/)
})

test("VERIFY needs commits; a report needs a BITES row", () => {
  const dir = repo()
  toShape(dir, "73", "CURRENT", "/ai-sdlc-superpowers 73 go")
  contract(dir, "73")
  engine.advance(dir, "73", "BUILD")
  sh(dir, "switch", "-qc", "issue-73")
  refused(() => engine.advance(dir, "73", "VERIFY"), /no commits on top of/)
  fs.writeFileSync(path.join(dir, "a.py"), "x = 73\n")
  sh(dir, "commit", "-qam", "change")
  engine.advance(dir, "73", "VERIFY")
  engine.log(dir, "73", "Hygiene: clean")
  write(path.join(issue(dir, "73"), "evidence", "verify-1", "report.md"), `Commit: ${sh(dir, "rev-parse", "HEAD")}\n\n| Check | Result |\n|---|---|\n| C1 | PASS |\n`)
  refused(() => engine.advance(dir, "73", "MERGE-READY"), /no BITES row/)
})

test("CI needs the branch pushed and a PR; MERGE-READY reads the PR: not draft, checks green", () => {
  const dir = repo()
  const remote = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sdlc-remote-")))
  sh(remote, "init", "-q", "--bare")
  sh(dir, "remote", "add", "origin", remote)
  sh(dir, "push", "-q", "origin", "main")
  toVerify(dir, "74")
  cleanReport(dir, "74")
  engine.log(dir, "74", "Hygiene: clean")
  engine.advance(dir, "74", "PUBLISH")
  refused(() => engine.advance(dir, "74", "CI"), /is not at HEAD .*push first/)
  sh(dir, "push", "-q", "origin", "issue-74")
  refused(() => engine.advance(dir, "74", "CI"), /no "PR: #<n>" line/)
  engine.log(dir, "74", "PR: #9")
  engine.advance(dir, "74", "CI")
  const head = sh(dir, "rev-parse", "HEAD")
  const pr = (over) => ({ isDraft: false, mergeable: "MERGEABLE", headRefOid: head, statusCheckRollup: [{ name: "test", conclusion: "SUCCESS" }], ...over })
  const setPr = fakeGh(dir, pr({ isDraft: true }))
  refused(() => engine.advance(dir, "74", "MERGE-READY"), /still a draft/)
  setPr(pr({ statusCheckRollup: [{ name: "test", conclusion: "FAILURE" }] }))
  refused(() => engine.advance(dir, "74", "MERGE-READY"), /check test: FAILURE/)
  setPr(pr({ statusCheckRollup: [{ name: "test", status: "IN_PROGRESS" }] }))
  refused(() => engine.advance(dir, "74", "MERGE-READY"), /check test: IN_PROGRESS/)
  setPr(pr({ mergeable: "CONFLICTING" }))
  refused(() => engine.advance(dir, "74", "MERGE-READY"), /conflicts with its base/)
  setPr(pr())
  engine.advance(dir, "74", "MERGE-READY")
})

test("DONE mid-loop needs the person's word or a merged PR", async () => {
  const dir = repo()
  toVerify(dir, "75")
  refused(() => engine.advance(dir, "75", "DONE"), /DONE needs/)
  engine.log(dir, "75", "PR: #11")
  const setPr = fakeGh(dir, { state: "OPEN" })
  refused(() => engine.advance(dir, "75", "DONE"), /DONE needs/)
  setPr({ state: "MERGED" })
  engine.advance(dir, "75", "DONE")
  const other = repo()
  toVerify(other, "76")
  await wait(5)
  engine.humanSaid(other, "drop this one, we don't need it")
  engine.advance(other, "76", "DONE")
})

test("past Gate 1 the guard's state is still off limits, an unanswered Gate 2 is not a yes, and main is not reset", () => {
  const dir = repo()
  toVerify(dir, "77")
  assert.ok(denied(dir, "edit", path.join(engine.stateHome(), "abc", "77.json")))
  cleanReport(dir, "77")
  engine.log(dir, "77", "Hygiene: clean")
  engine.advance(dir, "77", "MERGE-READY")
  engine.gate(dir, "77", 2, "merge?")
  assert.ok(denied(dir, "shell", "gh pr merge 5 --squash"))
  sh(dir, "switch", "-q", "main")
  assert.ok(denied(dir, "shell", "git reset --hard issue-77"))
  assert.ok(denied(dir, "shell", "git rebase issue-77"))
})

test("the model cannot write guard lines into the ledger", () => {
  const dir = repo()
  engine.start(dir, "78")
  refused(() => engine.log(dir, "78", "C1 checked, all fine [guard]"), /written by the guard/)
  refused(() => engine.log(dir, "78", "stage BUILD"), /written by the guard/)
  refused(() => engine.log(dir, "78", "refused nothing"), /written by the guard/)
  assert.equal(engine.log(dir, "78", "Ruling: use the v2 API"), "logged")
})
