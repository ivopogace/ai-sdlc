#!/usr/bin/env node
import * as engine from "./engine.mjs"

const usage = `usage:
  sdlc start <key> "<title>" [--host-lists-them]   start or resume an issue; makes its worktree; prints what comes next
  sdlc status [key]                               stage, gates, next step
  sdlc baseline <key> [--setup CMD] [--build CMD] -- <suite command...>
  sdlc baseline <key> --none "<why>"              the suite at BASE, run by the guard in a clean room
  sdlc skills <key> [repo …]                      list the person's installed skills into skills.md, to decide before Gate 1
  sdlc red <key>                                  run every criterion at BASE: each must fail today, each must-not-change row hold
  sdlc gate <key>[,<key>…] <1|2> <summary>        open a gate (a grilling round, or the merge); then ask and end your turn
  sdlc advance <key> <STAGE> [note]               move on; refused unless the evidence is there
  sdlc frontier <key>                             the slices and which are ready to build now
  sdlc slice <key> <id>                           make the worktree and branch for one ready slice
  sdlc verify <key>                               run the contract at HEAD in a clean room: bite, load-bearing hunks, suite, hygiene
  sdlc log <key> <text>                           add a timestamped ledger line (rulings, survivors, SHAs, PR)
  sdlc report <key>                               time per stage, time waiting on a person, rounds
  sdlc path <key>                                 the issue's state directory
  sdlc hook claude                                Claude Code hook entry (reads the event on stdin)`

async function stdin() {
  let data = ""
  for await (const chunk of process.stdin) data += chunk
  return data
}

function claudeHook(event) {
  const cwd = event.cwd || process.cwd()
  const name = event.hook_event_name
  if (name === "UserPromptSubmit") {
    const answered = engine.humanSaid(cwd, event.prompt ?? "")
    if (!answered.length) return undefined
    return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: `[${engine.LOOP}] Recorded as the person's answer to ${answered.join(", ")}. Read it and act on it.` } }
  }
  if (name === "PreToolUse") {
    const tool = event.tool_name ?? ""
    const input = event.tool_input ?? {}
    let verdict
    if (tool === "Bash") verdict = engine.guard(cwd, "shell", [String(input.command ?? "")])
    else if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) verdict = engine.guard(cwd, "edit", [String(input.file_path ?? input.notebook_path ?? "")].filter(Boolean))
    if (!verdict?.deny) return undefined
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: verdict.message } }
  }
  if (name === "Stop") {
    const background = (event.background_tasks ?? []).some((task) => task?.status === "running" || task?.status === "pending")
    const text = engine.idle(cwd, { background })
    return text ? { decision: "block", reason: text } : undefined
  }
  return undefined
}

function options(args) {
  const out = { rest: [] }
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--") {
      out.command = args.slice(i + 1).join(" ")
      break
    }
    if (args[i] === "--setup" || args[i] === "--build" || args[i] === "--none") out[args[i].slice(2)] = args[++i]
    else if (args[i] === "--host-lists-them") out.hostListsThem = true
    else out.rest.push(args[i])
  }
  return out
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  const cwd = process.cwd()
  try {
    switch (command) {
      case "start": {
        const o = options(args)
        const { state, resumed } = engine.start(cwd, o.rest[0], o.rest.slice(1).join(" "), o)
        console.log(`${resumed ? "Resuming" : "Started"} ${state.key} at ${state.stage}.\nState: ${state.dir}\nWorktree: ${state.tree} (branch ${state.branch}, from ${state.base} @ ${state.baseSha.slice(0, 7)}): work there from now on.\nNext: ${engine.nextNeed(state, cwd)}`)
        return
      }
      case "status":
        return console.log(engine.status(cwd, args[0]))
      case "baseline": {
        const o = options(args.slice(1))
        return console.log(engine.baseline(cwd, args[0], { setup: o.setup, build: o.build, suite: o.command, none: o.none }))
      }
      case "skills":
        return console.log(engine.skills(cwd, args[0], args.slice(1)))
      case "red":
        return console.log(engine.redRun(cwd, args[0]))
      case "gate":
        return console.log(engine.gate(cwd, args[0], args[1], args.slice(2).join(" ")))
      case "advance":
        return console.log(engine.advance(cwd, args[0], String(args[1] ?? "").toUpperCase(), args.slice(2).join(" ")))
      case "frontier":
        return console.log(engine.frontier(cwd, args[0]))
      case "slice":
        return console.log(engine.slice(cwd, args[0], args[1]))
      case "verify": {
        const text = engine.verify(cwd, args[0])
        console.log(text)
        if (!/^Problems: none$/m.test(text)) process.exitCode = 1
        return
      }
      case "log":
        return console.log(engine.log(cwd, args[0], args.slice(1).join(" ")))
      case "report":
        return console.log(engine.report(cwd, args[0]))
      case "path":
        return console.log(engine.resolve(cwd, args[0]).dir)
      case "hook": {
        if (args[0] !== "claude") throw new engine.Refusal("hook: claude")
        let event = {}
        try {
          event = JSON.parse((await stdin()) || "{}")
        } catch {}
        const out = claudeHook(event)
        if (out) process.stdout.write(JSON.stringify(out))
        return
      }
      default:
        console.log(usage)
        process.exitCode = command ? 2 : 0
    }
  } catch (error) {
    if (command === "hook") return
    console.error(error instanceof engine.Refusal ? error.message : `sdlc: ${error.stack ?? error}`)
    process.exitCode = error instanceof engine.Refusal ? 1 : 3
  }
}

main()
