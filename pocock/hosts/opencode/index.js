// The OpenCode V2 plugin for ai-sdlc-pocock. The repository's entry
// ("ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git") loads it, and it
// registers everything the loop needs: the skill, the two agents, the
// /ai-sdlc-pocock command, and the guard's prompt, permission and idle hooks.
// Nothing is copied into ~/.config/opencode.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const ID = "ai-sdlc-pocock"
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const skillDir = path.join(root, "skills", ID)
const enginePath = process.env.SDLC_POCOCK_ENGINE ?? path.join(skillDir, "scripts", "engine.mjs")
// Matt Pocock's skills this loop calls; it never installs them.
export const REQUIRED = ["tdd", "code-review", "grilling"]

const rule = (action, resource, effect) => ({ action, resource, effect })
// The agents' tool limits on OpenCode (the agent files carry Claude Code's).
const agentPermissions = {
  "ai-sdlc-pocock-implementer": [rule("shell", "git push*", "deny"), rule("shell", "gh *", "deny"), rule("shell", "glab *", "deny")],
  "ai-sdlc-pocock-security": ["edit", "shell", "subagent", "webfetch"].map((action) => rule(action, "*", "deny")),
}

function readMarkdown(file) {
  const text = fs.readFileSync(file, "utf8")
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: text }
  const meta = {}
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":")
    if (at > 0 && !/^\s/.test(line)) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return { meta, body: match[2] }
}

const attempt = async (what, fn) => {
  try {
    await fn()
  } catch (error) {
    console.error(`[${ID}] ${what} failed:`, error)
  }
}

const MISSING = `Matt Pocock's skills are not installed, so /${ID} cannot run. Reply with exactly this and do nothing else:

Matt Pocock's skills are missing: install them for OpenCode (https://github.com/mattpocock/skills), then run /${ID} again.`

async function pocockMissing(ctx) {
  if (typeof ctx.skill?.list !== "function") return false
  try {
    const result = await ctx.skill.list({})
    const skills = Array.isArray(result) ? result : result?.data
    if (!Array.isArray(skills)) return false
    return !REQUIRED.every((id) => skills.some((skill) => skill.id === id))
  } catch {
    return false
  }
}

async function register(ctx) {
  if (typeof ctx.skill?.transform === "function")
    await attempt("skill registration", async () => {
      const file = path.join(skillDir, "SKILL.md")
      const { meta, body } = readMarkdown(file)
      const skill = { id: ID, name: meta.name || ID, description: meta.description, path: file, content: body }
      await ctx.skill.transform((draft) => {
        try {
          draft.add(skill)
        } catch (error) {
          console.error(`[${ID}] the host rejected the skill:`, error)
        }
      })
    })

  if (typeof ctx.agent?.transform === "function")
    await attempt("agent registration", async () => {
      const agents = Object.keys(agentPermissions).map((id) => {
        const { meta, body } = readMarkdown(path.join(root, "agents", `${id}.md`))
        return { id, description: meta.description, system: body.trim() }
      })
      await ctx.agent.transform((editor) => {
        for (const agent of agents)
          editor.update(agent.id, (item) => {
            item.name = agent.id
            item.description = agent.description
            item.system = agent.system
            item.mode = "subagent"
            item.permissions.push(...agentPermissions[agent.id])
          })
      })
    })

  if (typeof ctx.command?.transform === "function" && typeof ctx.session?.prompt === "function")
    await attempt("command registration", async () => {
      const { meta, body } = readMarkdown(path.join(root, "hosts", "opencode", "command.md"))
      const template = body.trim()
      await ctx.command.transform((editor) => {
        editor.add({
          name: ID,
          description: meta.description,
          execute: async (input) => {
            const args = (input.prompt?.text ?? "").trim()
            const text = (await pocockMissing(ctx)) ? MISSING : template.replaceAll("$ARGUMENTS", () => args)
            await ctx.session.prompt({ ...input.prompt, sessionID: input.sessionID, text, delivery: input.delivery })
          },
        })
      })
    })
}

// A package manager may drop the executable bit; the skill runs these directly.
function executable() {
  for (const name of ["ticket-drift", "sdlc.mjs"]) {
    const file = path.join(skillDir, "scripts", name)
    try {
      const mode = fs.statSync(file).mode
      if ((mode & 0o111) !== 0o111) fs.chmodSync(file, mode | 0o755)
    } catch {}
  }
}

export async function setup(ctx) {
  // OpenCode V1 also calls setup, with a context that lacks the V2 domains.
  if (!ctx?.session || typeof ctx.session.hook !== "function") return
  executable()
  await register(ctx)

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
    const verdict = safe(() => engine.guard(cwd, action, action === "edit" ? event.resources.map((file) => path.resolve(cwd, file)) : event.resources))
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
    await ctx.session.synthetic({ sessionID: event.sessionID, description: ID, text })
  })
}

export default { id: ID, setup }
