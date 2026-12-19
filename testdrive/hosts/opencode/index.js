// The OpenCode V2 plugin for ai-sdlc-testdrive. The repository's entry
// ("ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git") loads it, and it
// registers the skill and the /ai-sdlc-testdrive command. No hooks: the stage
// keeps no gates, and nothing is copied into ~/.config/opencode.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ID = "ai-sdlc-testdrive"
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const skillDir = path.join(root, "skills", ID)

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

// A package manager may drop the executable bit; the skill runs this directly.
function executable() {
  const file = path.join(skillDir, "scripts", "testdrive.mjs")
  try {
    const mode = fs.statSync(file).mode
    if ((mode & 0o111) !== 0o111) fs.chmodSync(file, mode | 0o755)
  } catch {}
}

export async function setup(ctx) {
  // OpenCode V1 also calls setup, with a context that lacks the V2 domains.
  if (!ctx?.session) return
  executable()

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
            const text = template.replaceAll("$ARGUMENTS", () => args)
            await ctx.session.prompt({ ...input.prompt, sessionID: input.sessionID, text, delivery: input.delivery })
          },
        })
      })
    })
}

export default { id: ID, setup }
