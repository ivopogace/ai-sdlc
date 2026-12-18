#!/usr/bin/env node
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const src = path.dirname(fileURLToPath(import.meta.url))
const [host, destArg] = process.argv.slice(2)

const frontmatter = {
  opencode: {
    "sdlc-verifier": [
      "mode: subagent",
      "permissions:",
      ...[["shell", "*", "allow"], ["edit", "*", "deny"], ["subagent", "*", "deny"], ["shell", "git push*", "deny"], ["shell", "gh *", "deny"]].flatMap(
        ([action, resource, effect]) => [`  - action: ${action}`, `    resource: "${resource}"`, `    effect: ${effect}`],
      ),
    ],
    "sdlc-security-reviewer": [
      "mode: subagent",
      "permissions:",
      ...["edit", "shell", "subagent", "webfetch"].flatMap((action) => [`  - action: ${action}`, `    resource: "*"`, `    effect: deny`]),
    ],
  },
  claude: {
    "sdlc-verifier": ["tools: Bash, Read, Grep, Glob"],
    "sdlc-security-reviewer": ["tools: Read, Grep, Glob"],
  },
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (entry.name === "test" || entry.name === "node_modules") continue
    const a = path.join(from, entry.name)
    const b = path.join(to, entry.name)
    if (entry.isDirectory()) copyDir(a, b)
    else {
      fs.copyFileSync(a, b)
      fs.chmodSync(b, fs.statSync(a).mode | (a.includes("/scripts/") ? 0o755 : 0))
    }
  }
}

function agent(name, target) {
  const text = fs.readFileSync(path.join(src, "agents", `${name}.md`), "utf8")
  const [, fm, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  const lines = fm.split("\n").filter((line) => target === "claude" || !line.startsWith("name:"))
  return `---\n${[...lines, ...frontmatter[target][name]].join("\n")}\n---\n${body}`
}

function install(target, dest) {
  copyDir(path.join(src, "skills"), path.join(dest, "skills"))
  fs.mkdirSync(path.join(dest, "agents"), { recursive: true })
  for (const name of Object.keys(frontmatter[target])) fs.writeFileSync(path.join(dest, "agents", `${name}.md`), agent(name, target))
  if (target === "opencode") {
    fs.mkdirSync(path.join(dest, "commands"), { recursive: true })
    const command = fs.readFileSync(path.join(src, "commands", "ai-sdlc-superpowers.md"), "utf8")
    fs.writeFileSync(path.join(dest, "commands", "ai-sdlc-superpowers.md"), command.replace(/^argument-hint:.*\n/m, ""))
  }
  copyDir(path.join(src, "hosts", target), dest)
}

if (host === "opencode") {
  const dest = destArg ?? path.join(os.homedir(), ".config", "opencode")
  install("opencode", dest)
  const plugin = path.join(dest, "plugin", "ai-sdlc-superpowers")
  console.log(`Installed into ${dest}.\nAdd to the "plugins" list of ${path.join(dest, "opencode.json")}:\n  "superpowers@git+https://github.com/obra/superpowers.git",\n  "${plugin}"\nthen restart OpenCode.`)
} else if (host === "claude") {
  const dest = destArg ?? path.join(os.homedir(), ".claude", "plugins", "local", "ai-sdlc-superpowers")
  install("claude", dest)
  console.log(`Built the Claude Code plugin in ${dest}.\nInstall Superpowers (/plugin marketplace add obra/superpowers-marketplace, then /plugin install superpowers),\nthen load this one with: claude --plugin-dir ${dest}\n(or add it to a local marketplace and /plugin install it).`)
} else {
  console.error("usage: node install.mjs <opencode|claude> [destination]")
  process.exitCode = 2
}
