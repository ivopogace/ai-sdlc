#!/usr/bin/env python3
"""Mutation check for the guard: breaks one rule at a time and expects the
unit tests to fail. Run from anywhere: python3 superpowers/test/mutate.py.
A SURVIVED line is a rule the tests do not protect. Restores every file."""
import subprocess, sys, json
import os
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
E='skills/ai-sdlc-superpowers/scripts/engine.mjs'; P='hosts/opencode/index.js'
M=[
 (E,'else if (STOP_VERDICTS.includes(verdict)) problems.push','else if (false) problems.push','stop verdict can go to SHAPE'),
 (E,"if (!verdict) problems.push('reality.md has no","if (false) problems.push('reality.md has no",'no verdict needed for SHAPE'),
 (E,'if (contract.risk === 2 && contract.lane !== "FULL")','if (false)','R2 need not be FULL'),
 (E,'if (!contract.rows.length) problems.push','if (false) problems.push','contract without criteria'),
 (E,'contract.risk <= 1','contract.risk <= 2','go skips Gate 1 at R2'),
 (E,'state.autonomy && verdict === "CURRENT"','state.autonomy','go skips Gate 1 when DRIFTED'),
 (E,'!NEGATIVE.test(gate.answer) && AFFIRM.test(gate.answer)','AFFIRM.test(gate.answer)','"no, not ok" counts as yes'),
 (E,'Boolean(gate?.answer) && !NEGATIVE','Boolean(gate?.answer || gate?.asked) && !NEGATIVE','asked gate counts as passed'),
 (E,'if (dirty.length) problems.push','if (false) problems.push','VERIFY with dirty tree'),
 (E,'problems.push(`this checkout is on the base branch','void(`this checkout is on the base branch','VERIFY on base branch'),
 (E,"problems.push(`no commits on top of ${baseRef}`)","void 0",'VERIFY with no commits'),
 (E,'else if (!head.startsWith(commit) && !commit.startsWith(head)) problems.push','else if (false) problems.push','stale report accepted'),
 (E,'if (!rows.some((line) => /\\bBITES\\b/.test(line) && !/DOES NOT BITE/.test(line))) problems.push','if (false) problems.push','no BITES row accepted'),
 (E,"problems.push(`report row not passing:","void(`report row not passing:",'FAIL row accepted'),
 (E,"if (!/^- \\S+ Hygiene:/m.test(ledger(state.dir))) problems.push","if (false) problems.push",'no hygiene line accepted'),
 (E,"if (pushed !== head) problems.push","if (false) problems.push",'CI without push'),
 (E,'if (data.isDraft) problems.push','if (false) problems.push','merge-ready with draft PR'),
 (E,'problems.push(`check ${check.name ?? check.context}','void(`check ${check.name ?? check.context}','merge-ready with red checks'),
 (E,'if (!stopped && !said && !merged) problems.push','if (false) problems.push','DONE without reason'),
 (E,'if (abs.startsWith(home)) return deny','if (false) return deny','edit guard state'),
 (E,'if (REPORT.test(abs) && !isVerifier(agent)) return deny','if (false) return deny','controller edits report'),
 (E,'if (early.length) return deny(`no edits','if (false) return deny(`no edits','edits before Gate 1'),
 (E,"return deny(\"force-pushes","void(\"force-pushes",'force push allowed'),
 (E,'if (!targets.every((s) => gatePassed(s, 2))) return deny(`merging needs','if (false) return deny(`merging needs','gh pr merge without Gate 2'),
 (E,'if (!targets.every((s) => gatePassed(s, 2))) return deny("pushing to the base','if (false) return deny("pushing to the base','push to main without Gate 2'),
 (E,'if (pending.length) return deny(`a push waits','if (false) return deny(`a push waits','push before PUBLISH'),
 (E,'if (!targets.every((s) => gatePassed(s, 2))) return deny(`git ${verb} on ${here}','if (false) return deny(`git ${verb} on ${here}','git merge into main without Gate 2'),
 (E,'if (!states.every((s) => gatePassed(s, 2))) return deny(`moving','if (false) return deny(`moving','update-ref main'),
 (E,'return deny(`git ${verb} on ${here} rewrites','void(`git ${verb} on ${here} rewrites','reset on main'),
 (E,'if (bases.includes(here)) return deny(`no commits on the base','if (false) return deny(`no commits on the base','commit on main'),
 (E,'if (early.length) return deny(`no commits before','if (false) return deny(`no commits before','commit before Gate 1'),
 (E,'return deny("hook entry points','void("hook entry points','model calls hook entry'),
 (E,'.split(SEGMENT)','.split(/\\n/)','chained commands not split (ls && git push --force)'),
 (E,'if (said.text.startsWith("/")) return []','','slash command answers gate'),
 (E,'if (open.length > 1 && open.includes(state) && !new RegExp','if (false && !new RegExp','answer goes to every open gate'),
 (E,'|| said.at < g.asked) continue',') continue','answer before gate was asked counts'),
 (E,'if (background) return undefined','','nudge during background work'),
 (E,'if (!states.length || states.some(openGate)) return undefined','if (!states.length) return undefined','nudge with open gate'),
 (E,'(state.nudges ?? 0) < NUDGE_LIMIT','true','nudges never stop'),
 (E,'if (/\\[guard\\]/.test(text) ||','if (','model forges [guard] ledger line'),
 (E,'if (!found?.scanned) return ["no skills.md','if (false) return ["no skills.md','no skills.md accepted'),
 (E,'if (undecided.length) problems.push','if (false) problems.push','undecided skills accepted'),
 (E,'problems.push(`skills.md marks ${row.name} as rules','void(`skills.md marks ${row.name} as rules','rules skill without an S row'),
 (E,'problems.push(`${s.id} names ${s.skill','void(`${s.id} names ${s.skill','S row names a skill not marked rules'),
 (E,'if (missing.length) problems.push(`the report has no PASS row','if (false) problems.push(`the report has no PASS row','contract rows missing from the report'),
 (E,'...rows.filter((line) => !/\\bmanual:/i.test(line))','...rows','manual rows demanded of the verifier'),
 (E,'for (const row of reviewers.filter((r) => !reviewed(r.name))) problems.push','for (const row of []) problems.push','review skills never run'),
 (E,'/^Findings:/m.test(read(path.join(round, `skill-${name}.md`)) ?? "")','fs.existsSync(path.join(round, `skill-${name}.md`))','review file without findings'),
 (E,'const project = [root, ...repos]','const project = [root]','other repos\' skills missed'),
 (E,'  walk(path.join(home, ".claude", "plugins"), 0)\n','','plugin skills missed'),
 (E,'CORE_SKILLS.has(skill.name) ? "core" :','','loop\'s own skills offered as the person\'s'),
 (E,'if (rank(state.stage) > rank("SHAPE")) throw','if (false) throw','skills rescanned after Gate 1'),
 (E,'kept?.cells[1] || "?"','"?"','rescan forgets decisions'),
 (P,'if (event.metadata?.sessionOrigin) return','','relayed prompt counts as person'),
 (P,'event.effect = "deny"','event.effect = event.effect','OpenCode deny ignored'),
 (P,'rule("shell", "git push*", "deny"),','','verifier may git push (OpenCode)'),
 (P,'rule("edit", "*", "deny"),\n    rule("subagent"','rule("subagent"','verifier may edit (OpenCode)'),
 (P,'? MISSING :','? template.replaceAll("$ARGUMENTS", () => args) :','missing Superpowers not reported'),
 (P,'return !["brainstorming", "writing-plans"].every','return false && !["brainstorming"].every','missing check never fires'),
 (P,'    executable()\n','','scripts not made executable'),
 (P,'await register(ctx)\n','','OpenCode registers nothing'),
]
# Breaks that change no behaviour (an unanswered gate already fails AFFIRM).
EQUIVALENT={'asked gate counts as passed'}
res=[]
for f,old,new,name in M:
    path=R+f; src=open(path).read()
    if src.count(old)!=1: res.append(('BADPATTERN',name)); continue
    open(path,'w').write(src.replace(old,new))
    try:
        r=subprocess.run(['node','--test','test/guard.test.mjs'],cwd=R,capture_output=True,text=True,timeout=120)
        out=r.stdout+r.stderr
        killed = r.returncode!=0
    except subprocess.TimeoutExpired: killed=True
    finally: open(path,'w').write(src)
    res.append(('caught' if killed else 'SURVIVED',name)); print(res[-1],flush=True)
survived=[n for k,n in res if k!='caught']
print(f"{len(res)-len(survived)} of {len(res)} caught")
sys.exit(1 if [n for n in survived if n not in EQUIVALENT] else 0)
