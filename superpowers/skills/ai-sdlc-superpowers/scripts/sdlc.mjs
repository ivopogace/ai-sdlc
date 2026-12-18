#!/usr/bin/env node
import * as engine from "./engine.mjs"

const usage = `usage:
  sdlc start <key>                    start or resume an issue; prints the stage and what comes next
  sdlc status [key]                   stage, gates, next step
  sdlc gate <key> <1|2> <summary>     open a gate, then ask in your reply and end your turn
  sdlc advance <key> <STAGE> [note]   move on; refused unless the evidence is there
  sdlc skills <key> [repo …]           list the person's installed skills into skills.md, to decide before Gate 1
  sdlc log <key> <text>               add a timestamped ledger line (rulings, verdicts, SHAs, PR)
  sdlc report <key>                   time per stage, time waiting on a person, rounds
  sdlc path <key>                     the issue's state directory
  sdlc hook claude                    Claude Code hook entry (reads the event on stdin)`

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
    return { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: `[ai-sdlc-superpowers] Recorded as the person's answer to ${answered.join(", ")}. Read it and act on it.` } }
  }
  if (name === "PreToolUse") {
    const tool = event.tool_name ?? ""
    const input = event.tool_input ?? {}
    let verdict
    const who = { agent: event.agent_type }
    if (tool === "Bash") verdict = engine.guard(cwd, "shell", [String(input.command ?? "")], who)
    else if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) verdict = engine.guard(cwd, "edit", [String(input.file_path ?? input.notebook_path ?? "")].filter(Boolean), who)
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

async function main() {
  const [command, ...args] = process.argv.slice(2)
  try {
    switch (command) {
      case "start": {
        const { state, resumed } = engine.start(process.cwd(), args[0])
        console.log(`${resumed ? "Resuming" : "Started"} ${state.key} at ${state.stage}. State directory: ${state.dir}\nNext: ${engine.nextNeed(state, process.cwd())}\nStages move only with sdlc advance; gates with sdlc gate.`)
        return
      }
      case "status":
        console.log(engine.status(process.cwd(), args[0]))
        return
      case "gate":
        console.log(engine.gate(process.cwd(), args[0], args[1], args.slice(2).join(" ")))
        return
      case "advance":
        console.log(engine.advance(process.cwd(), args[0], String(args[1] ?? "").toUpperCase(), args.slice(2).join(" ")))
        return
      case "skills":
        console.log(engine.skills(process.cwd(), args[0], args.slice(1)))
        return
      case "log":
        console.log(engine.log(process.cwd(), args[0], args.slice(1).join(" ")))
        return
      case "report":
        console.log(engine.report(process.cwd(), args[0]))
        return
      case "path":
        console.log(engine.resolve(process.cwd(), args[0]).dir)
        return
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
