#!/usr/bin/env python3
"""Mutation check for the guard: breaks one rule at a time and expects the
unit tests to fail. Run from anywhere: python3 pocock/test/mutate.py [filter].
A SURVIVED line is a rule the tests do not protect. Restores every file."""
import os, subprocess, sys

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + "/"
E = "skills/ai-sdlc-pocock/scripts/engine.mjs"
C = "skills/ai-sdlc-pocock/scripts/checks.mjs"
P = "hosts/opencode/index.js"
V = "void("
M = [
    # The contract
    (E, 'if (contract.door === "one" && contract.risk !== 2) problems.push', "if (false) problems.push", "one-way door below R2"),
    (E, "if (!c.length) problems.push(", "if (false) problems.push(", "contract without criteria"),
    (E, "if (commandC.length && !contract.seams.length) problems.push", "if (false) problems.push", "no seams agreed"),
    (E, "problems.push(`${row.id} tests through", V + "`${row.id} tests through", "a row tests through an unagreed seam"),
    (E, "if (!repro) problems.push('a bug needs", "if (false) problems.push('a bug needs", "a bug without a repro row"),
    # Red before green
    (E, 'if (row.kind === "C" && r.pass && contract.type !== "refactor") problems.push', "if (false) problems.push", "criterion already green at BASE"),
    (E, 'if (row.kind === "K" && !r.pass) problems.push', "if (false) problems.push", "must-not-change row red at BASE"),
    (E, "(r.pass || (r.missing ?? checks.missingCommand(r)))", "r.pass", "a missing command counts as a red repro"),
    (E, "if (!cp.length) problems.push(...redProblems(state, contract))", "", "red never checked at Gate 1"),
    # Gates
    (E, "return Boolean(gate?.answer) && !NEGATIVE.test(gate.answer) && AFFIRM.test(gate.answer)", "return Boolean(gate?.answer) && AFFIRM.test(gate.answer)", '"no, not ok" counts as yes'),
    (E, 'if (!g?.asked) problems.push(\'Gate 1 has not been opened', 'if (false) problems.push(\'Gate 1 has not been opened', "Gate 1 never opened"),
    (E, '    if (state.approved && contract?.hash !== state.approved) problems.push("contract.md changed after Gate 1', '    if (false) problems.push("contract.md changed after Gate 1', "contract changed after Gate 1 (advance)"),
    (E, "if (rank(from) >= rank(\"BUILD\") && from !== \"DONE\") allowed.add(\"GRILL\")", "", "no way back to GRILL"),
    (E, "delete state.gates[\"1\"]\n    delete state.gates[\"2\"]", "delete state.gates[\"2\"]", "reopened contract keeps the old Gate 1"),
    (E, "const skip = !state.regrilled && state.autonomy", "const skip = state.autonomy", "go skips a reopened contract's Gate 1"),
    (E, ".filter((row) => row.kind === \"K\" && norm(row.command) === suite)", ".filter(() => false)", "K row may be the whole suite"),
    (E, 'if (last.contract !== state.approved && state.approved) problems.push', "if (false) problems.push", "verify of another contract accepted"),
    (E, "if (problems.length) throw new Refusal(`Gate 2 needs the review brief first", "if (false) throw new Refusal(`Gate 2 needs the review brief first", "Gate 2 opened without a brief"),
    (E, "if (door === \"one\" && contract?.risk !== 2) problems.push(\"the brief calls it", "if (false) problems.push(\"the brief calls it", "brief's one-way door below R2"),
    (E, "for (const id of state.verify.at(-1)?.survivors ?? []) if (!new RegExp(`\\\\b${id}\\\\b`).test(text)) problems.push", "for (const id of []) problems.push", "survivor not named in the brief"),
    # Slices
    (E, "problems.push(`slices form a cycle", V + "`slices form a cycle", "slice cycle accepted"),
    (E, "if (!slices.some((s) => s.delivers.includes(row.id))) problems.push(`no slice delivers", "if (false) problems.push(`no slice delivers", "criterion no slice delivers"),
    (E, 'if (s.status === "blocked") throw new Refusal', "if (false) throw new Refusal", "blocked slice started"),
    (E, 'if (s.status !== "merged") problems.push(`slice ${s.id}', "if (false) problems.push(`slice ${s.id}", "VERIFY with unmerged slices"),
    (E, "if (left.length) problems.push(`slice worktrees still exist", "if (false) problems.push(`slice worktrees still exist", "slice worktrees left behind"),
    # Verify
    (E, "if (!last.ok) problems.push(`verify ${last.round} has", "if (false) problems.push(`verify ${last.round} has", "failed verify accepted"),
    (E, "if (!review) problems.push(`no evidence/verify-", "if (false) problems.push(`no evidence/verify-", "no code review needed"),
    (E, 'if (!commit || !head.startsWith(commit)) problems.push(`review.md is not for HEAD', "if (false) problems.push(`review.md is not for HEAD", "review of another commit"),
    (E, 'for (const axis of ["Standards", "Spec"])', "for (const axis of [])", "review without both axes"),
    (E, "for (const row of reviewers) if (!review.includes(row.name)) problems.push", "for (const row of []) problems.push", "your review skills never shown in review.md"),
    (E, 'if (contract?.risk === 2 && !/^Findings:/m.test(read(path.join(round, "security.md"))', 'if (false && !/^Findings:/m.test(read(path.join(round, "security.md"))', "R2 without security review"),
    (E, "for (const id of last.survivors ?? []) if (!new RegExp(`^- \\\\S+ Survivor ${id}:`", "for (const id of []) if (!new RegExp(`^- \\\\S+ Survivor ${id}:`", "survivor not acknowledged"),
    (E, "throw new Refusal(`${VERIFY_LIMIT} verify rounds without a pass", "void(`${VERIFY_LIMIT} verify rounds without a pass", "verify rounds never capped"),
    (E, "if (dirty.length) throw new Refusal(`commit first:", "if (false) throw new Refusal(`commit first:", "verify with uncommitted changes"),
    (C, "const ok = expectFail ? !r.pass : r.pass", "const ok = true", "bite never judged"),
    (C, 'const expectFail = row.kind === "C" && behaviour', 'const expectFail = row.kind === "C"', "refactor rows must bite"),
    (C, "if (!result.rows[row.id].pass) result.problems.push", "if (false) result.problems.push", "row failing at HEAD accepted"),
    (C, "if (r.exit !== 0) result.problems.push(`the suite fails at HEAD", "if (false) result.problems.push(`the suite fails at HEAD", "suite failing at HEAD accepted"),
    (C, "for (const f of result.hygiene) result.problems.push", "for (const f of []) result.problems.push", "hygiene findings ignored"),
    (C, "if (!judge(row.pass, r)) {\n              caught = row.id", "if (false) {\n              caught = row.id", "load-bearing never caught by a row"),
    (C, 'if (r.exit !== 0) caught = "suite"', "", "load-bearing never caught by the suite"),
    (C, "result.survivors = result.hunks.filter((h) => !h.caught)", "result.survivors = [].filter((h) => !h.caught)", "survivors never reported"),
    (C, "if (p.kind === \"lacks\") return !output.includes(p.text)", "if (p.kind === \"lacks\") return true", "'output lacks' never checked"),
    (C, "if (p.kind === \"exit\") return exit === p.code", "if (p.kind === \"exit\") return exit === 0", "'exit N' read as exit 0"),
    (C, "if (judge(row.pass, again)) flaky = true", "if (judge(row.pass, again)) pass = true", "flaky row counts as pass"),
    (C, 'for (const b of fileBlocks) if (added.length && b.from >= h.line && b.from <= last)', "for (const b of []) if (true)", "no blocks inside a hunk"),
    (C, "if (!applied) caught = undefined", 'if (!applied) caught = "?"', "a part that cannot be undone counts as caught"),
    (C, '["secret", /', '["secret", /^$NEVER/, /', "secrets not scanned"),
    (C, 'if (scope === "test" && kind !== "test") continue', 'if (scope === "test") continue', "focused tests not scanned"),
    # Edits and commands
    (E, 'if (abs.startsWith(home)) return deny("the guard\'s own state', 'if (false) return deny("the guard\'s own state', "edit guard state"),
    (E, "if (REPORT.test(abs) && !YOURS.test(abs)) return deny", "if (false) return deny", "model writes the verify evidence"),
    (E, "if (early.length) return deny(`no edits to the code before Gate 1", "if (false) return deny(`no edits to the code before Gate 1", "edits before Gate 1"),
    (E, "return deny(\"force-pushes", "void(\"force-pushes", "force push allowed"),
    (E, "if (!targets.every((s) => gatePassed(s, 2))) return deny(`merging needs", "if (false) return deny(`merging needs", "gh pr merge without Gate 2"),
    (E, 'return deny("the PR leaves draft only', 'void("the PR leaves draft only', "PR out of draft before CI"),
    (E, 'if (!states.every((s) => gatePassed(s, 2))) return deny("pushing to the base', 'if (false) return deny("pushing to the base', "push to main without Gate 2"),
    (E, "if (pending.length) return deny(`a push waits", "if (false) return deny(`a push waits", "push before PUBLISH"),
    (E, "if (!targets.every((s) => gatePassed(s, 2))) return deny(`git ${verb} on ${here} changes", "if (false) return deny(`git ${verb} on ${here} changes", "git merge into main without Gate 2"),
    (E, "if (bases.includes(here)) return deny(`no commits on the base", "if (false) return deny(`no commits on the base", "commit on main"),
    (E, "if (gated.length) return deny(`no commits before Gate 1", "if (false) return deny(`no commits before Gate 1", "commit before Gate 1"),
    (E, 'return deny("hook entry points', 'void("hook entry points', "model calls hook entry"),
    (E, "if (/\\[guard\\]/.test(text) ||", "if (", "model forges a [guard] ledger line"),
    # Your own skills
    (E, "if (undecided.length) problems.push", "if (false) problems.push", "undecided skills accepted"),
    (E, "for (const row of ruled) if (!sRows.some((s) => s.skill === row.name)) problems.push", "for (const row of []) problems.push", "rules skill without an S row"),
    (E, "problems.push(`${s.id} names ${s.skill", V + "`${s.id} names ${s.skill", "S row names a skill not marked rules"),
    (E, 'if (rank(state.stage) > rank("GRILL")) throw new Refusal(`skills are decided', 'if (false) throw new Refusal(`skills are decided', "skills rescanned after Gate 1"),
    # Nudges
    (E, "if (background) return undefined", "", "nudge during background work"),
    (E, "(state.nudges ?? 0) < NUDGE_LIMIT", "true", "nudges never stop"),
    # OpenCode
    (P, "(await pocockMissing(ctx)) ? MISSING :", "false ? MISSING :", "missing Pocock skills not reported"),
    (P, 'rule("shell", "git push*", "deny"),', "", "implementer may git push (OpenCode)"),
    (P, '["edit", "shell", "subagent", "webfetch"]', '["shell", "subagent", "webfetch"]', "security reviewer may edit (OpenCode)"),
    (P, "  executable()\n  await register", "  await register", "scripts not made executable"),
]
# Breaks that change no behaviour: a part's undo is a reverse patch or a
# splice on the commit's own file in a fresh checkout, which always applies.
EQUIVALENT = {"a part that cannot be undone counts as caught"}

only = sys.argv[1] if len(sys.argv) > 1 else ""
res = []
for f, old, new, name in M:
    if only and only not in name:
        continue
    path = R + f
    src = open(path).read()
    if src.count(old) != 1:
        res.append(("BADPATTERN", name))
        print(res[-1], flush=True)
        continue
    open(path, "w").write(src.replace(old, new))
    try:
        r = subprocess.run(["node", "--test", "test/guard.test.mjs"], cwd=R, capture_output=True, text=True, timeout=600)
        killed = r.returncode != 0
    except subprocess.TimeoutExpired:
        killed = True
    finally:
        open(path, "w").write(src)
    res.append(("caught" if killed else "SURVIVED", name))
    print(res[-1], flush=True)
survived = [n for k, n in res if k != "caught"]
print(f"{len(res) - len(survived)} of {len(res)} caught")
sys.exit(1 if [n for n in survived if n not in EQUIVALENT] else 0)
