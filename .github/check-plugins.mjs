#!/usr/bin/env node
// Checks that every loop installs as a plugin on both hosts: the OpenCode
// entry loads, the Claude Code marketplace and plugin manifests are whole,
// and nothing installs a loop's base skill set for the person.
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const problems = []
const fail = (message) => problems.push(message)
const json = (file) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, file), "utf8"))
  } catch (error) {
    fail(`${file}: ${error.message}`)
    return {}
  }
}
const frontmatter = (file) => {
  const match = fs.readFileSync(file, "utf8").match(/^---\n([\s\S]*?)\n---\n/)
  return Object.fromEntries((match?.[1] ?? "").split("\n").filter((l) => /^\w/.test(l)).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]))
}

// OpenCode: package.json main is a V2 plugin.
const pkg = json("package.json")
const main = path.join(root, pkg.main ?? "")
if (!pkg.main || !fs.existsSync(main)) fail(`package.json main ${pkg.main} does not exist`)
else {
  const plugin = (await import(pathToFileURL(main).href)).default
  if (!plugin?.id || typeof plugin.setup !== "function") fail(`${pkg.main} does not export { id, setup }`)
}

// Claude Code: the marketplace and each plugin it lists.
const market = json(".claude-plugin/marketplace.json")
if (!market.name || !market.owner?.name) fail("marketplace.json needs name and owner.name")
if (market.allowCrossMarketplaceDependenciesOn) fail("marketplace.json must not pull in other marketplaces")
for (const entry of market.plugins ?? []) {
  const dir = path.join(root, entry.source ?? "")
  const manifest = path.join(path.relative(root, dir), ".claude-plugin/plugin.json")
  if (!fs.existsSync(path.join(root, manifest))) {
    fail(`${entry.name}: ${manifest} is missing`)
    continue
  }
  const plugin = json(manifest)
  if (plugin.name !== entry.name) fail(`${manifest}: name ${plugin.name} is not ${entry.name}`)
  if (plugin.dependencies) fail(`${manifest}: a loop never installs its base skill set (remove "dependencies")`)
  if (!/^\d+\.\d+\.\d+/.test(plugin.version ?? "")) fail(`${manifest}: version is not semver`)

  const hooksFile = path.join(dir, "hooks/hooks.json")
  if (fs.existsSync(hooksFile)) {
    const hooks = json(path.relative(root, hooksFile)).hooks ?? {}
    for (const group of Object.values(hooks).flat())
      for (const hook of group.hooks ?? [])
        for (const ref of hook.command?.match(/\$\{CLAUDE_PLUGIN_ROOT\}\/[^"' ]+/g) ?? [])
          if (!fs.existsSync(path.join(dir, ref.replace("${CLAUDE_PLUGIN_ROOT}/", "")))) fail(`${entry.name}: hook runs missing ${ref}`)
  }
  for (const sub of ["skills", "agents"]) {
    const base = path.join(dir, sub)
    if (!fs.existsSync(base)) continue
    for (const name of fs.readdirSync(base)) {
      const file = sub === "skills" ? path.join(base, name, "SKILL.md") : path.join(base, name)
      if (sub === "skills" && !fs.existsSync(file)) continue
      const meta = frontmatter(file)
      if (!meta.name || !meta.description) fail(`${path.relative(root, file)}: needs name and description`)
      if (sub === "skills" && meta.name !== name) fail(`${path.relative(root, file)}: name ${meta.name} is not ${name}`)
    }
  }
  for (const script of ["clean-room", "ticket-drift", "sdlc.mjs", "testdrive.mjs"].map((s) => path.join(dir, "skills", entry.name, "scripts", s)))
    if (fs.existsSync(script) && !(fs.statSync(script).mode & 0o100)) fail(`${path.relative(root, script)} is not executable`)
}

if (problems.length) {
  for (const problem of problems) console.error(`✗ ${problem}`)
  process.exit(1)
}
console.log(`✓ OpenCode entry and ${market.plugins.length} Claude Code plugin(s) check out`)
