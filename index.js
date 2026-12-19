// OpenCode V2 entry for the whole repository: "ai-sdlc@git+https://github.com/ivopogace/ai-sdlc.git"
// in opencode.json loads this file through package.json's "main", and a local
// clone loads it when opencode.json names the clone's directory. OpenCode loads
// one plugin per package, so this one sets up every loop, or only the ones named
// in its options: { "package": "ai-sdlc@git+…", "options": { "loops": ["pocock"] } }.
import superpowers from "./superpowers/hosts/opencode/index.js"
import pocock from "./pocock/hosts/opencode/index.js"
import testdrive from "./testdrive/hosts/opencode/index.js"

export const loops = { superpowers, pocock, testdrive }

export async function setup(ctx) {
  const wanted = Array.isArray(ctx?.options?.loops) ? ctx.options.loops : Object.keys(loops)
  for (const name of wanted) if (loops[name]) await loops[name].setup(ctx)
}

export default { id: "ai-sdlc", setup }
