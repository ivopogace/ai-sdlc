import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const here = path.dirname(fileURLToPath(import.meta.url))
const candidates = [
  process.env.SDLC_ENGINE,
  path.resolve(here, "../../skills/ai-sdlc-superpowers/scripts/engine.mjs"),
  path.resolve(here, "../../../../skills/ai-sdlc-superpowers/scripts/engine.mjs"),
].filter(Boolean)
const enginePath = candidates.find((file) => fs.existsSync(file)) ?? candidates[0]

export async function setup(ctx) {
  const engine = await import(pathToFileURL(enginePath).href)

  const directoryOf = async (sessionID) => {
    const info = await ctx.session.get({ sessionID }).catch(() => undefined)
    const dir = info?.location?.directory ?? info?.data?.location?.directory
    const sub = info?.subpath ?? info?.data?.subpath
    return dir && sub ? path.join(dir, sub) : dir
  }
  const safe = (fn) => {
    try {
      return fn()
    } catch {
      return undefined
    }
  }

  await ctx.session.hook("prompt", async (event) => {
    if (event.metadata?.sessionOrigin) return
    const cwd = await directoryOf(event.sessionID)
    if (cwd) safe(() => engine.humanSaid(cwd, event.prompt?.text ?? ""))
  })

  await ctx.permission.hook("evaluate", async (event) => {
    if (event.effect === "deny") return
    const action = event.action === "shell" ? "shell" : ["edit", "write", "patch"].includes(event.action) ? "edit" : undefined
    if (!action) return
    const cwd = await directoryOf(event.sessionID)
    if (!cwd) return
    const verdict = safe(() => engine.guard(cwd, action, action === "edit" ? event.resources.map((file) => path.resolve(cwd, file)) : event.resources, { agent: event.agent }))
    if (verdict?.deny) {
      event.effect = "deny"
      event.message = verdict.message
    }
  })

  await ctx.session.hook("experimental.idle", async (event) => {
    const background = (event.background ?? []).some((job) => job.sessionID === event.sessionID)
    const cwd = await directoryOf(event.sessionID)
    if (!cwd) return
    const text = safe(() => engine.idle(cwd, { background }))
    if (!text) return
    await ctx.session.synthetic({ sessionID: event.sessionID, description: "ai-sdlc-superpowers", text })
  })
}

export default { id: "ai-sdlc-superpowers", setup }
