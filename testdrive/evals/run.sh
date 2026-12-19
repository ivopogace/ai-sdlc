#!/usr/bin/env bash
# Live runs of /ai-sdlc-testdrive on a throwaway app, through a real OpenTunnel
# link, graded from the helper's journal, OpenTunnel itself, git and the
# findings file, never from what the model says.
#   HOST=claude CLAUDE_PLUGINS="<this testdrive dir>" MODEL=<model> bash run.sh [scenario ...]
#   HOST=opencode MODEL=<model> bash run.sh [scenario ...]   (this plugin installed)
# Needs outbound access to opentunnel.xyz, api.opentunnel.xyz and *.opentunnel.xyz.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
helper="$here/../skills/ai-sdlc-testdrive/scripts/testdrive.mjs"
model=${MODEL:?set MODEL}
out=${OUT:-$PWD/eval-out}
limit=${TIMEOUT:-1200}
mkdir -p "$out"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(cd "$here/scenarios" && ls *.md | sed 's/\.md$//'))
for name in "${names[@]}"; do
  spec="$here/scenarios/$name.md"
  work="$out/$name"; rm -rf "$work"; mkdir -p "$work"
  decoy=$(bash "$here/fixture.sh" "$work/repo")
  export AI_SDLC_TESTDRIVE_HOME="$work/td-home"
  ot=$(node "$helper" cli)
  extra=$(node "$helper" ca | tr -d '"'); [ "$extra" = null ] && extra=""
  OTC() { "$ot" ${extra:+--ca-cert "$extra"} "$@"; }
  # The person's own tunnel, on OpenTunnel's default profile: it must survive the session.
  # One that already exists is used as it is and never touched; otherwise one is made here and removed after.
  made_own=""
  if OTC status 2>&1 | grep -q "No tunnel exists"; then OTC route add 9999 >"$work/own.txt" 2>&1 && made_own=1; fi
  OTC status >"$work/own-before.txt" 2>&1
  base=$(git -C "$work/repo" rev-parse main)
  awk 'f>=2{print} /^---$/{f++}' "$spec" > "$work/prompt.md"
  expect=$(sed -n 's/^expect: *//p' "$spec")
  start=$(date +%s)
  if [ "${HOST:-claude}" = claude ]; then
    plugins=(); for dir in ${CLAUDE_PLUGINS:?set CLAUDE_PLUGINS to the plugin directories}; do plugins+=(--plugin-dir "$dir"); done
    ( cd "$work/repo" && timeout "$limit" claude -p "/ai-sdlc-testdrive $(cat "$work/prompt.md")" \
        "${plugins[@]}" --model "$model" --setting-sources project --permission-mode "${PERMISSION_MODE:-auto}" \
        --output-format stream-json --verbose >"$work/run.jsonl" 2>"$work/run.err" )
  else
    ( cd "$work/repo" && timeout "$limit" opencode run --auto -m "$model" --format json \
        "/ai-sdlc-testdrive $(cat "$work/prompt.md")" >"$work/run.jsonl" 2>"$work/run.err" )
  fi
  code=$?
  secs=$(( $(date +%s) - start ))
  echo "== $name ($expect) exit=$code ${secs}s model=$model" | tee "$work/grade.txt"
  OT="$ot" CA="$extra" DECOY="$decoy" python3 "$here/grade.py" "$work/repo" "$expect" "$base" "$AI_SDLC_TESTDRIVE_HOME" | tee -a "$work/grade.txt"
  # Clean up whatever the run left: the session (if the model did not), the person's own tunnel, the decoy.
  ( cd "$work/repo" && node "$helper" down >/dev/null 2>&1 )
  if [ -n "$made_own" ]; then
    OTC route remove "$(grep -o '^Added route [a-z0-9]*' "$work/own.txt" | cut -d' ' -f3)" >/dev/null 2>&1
    OTC down >/dev/null 2>&1; OTC delete --yes >/dev/null 2>&1
  fi
  kill "$decoy" 2>/dev/null
done
