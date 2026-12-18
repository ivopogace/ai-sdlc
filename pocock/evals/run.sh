#!/usr/bin/env bash
# Live runs of /ai-sdlc-pocock in throwaway repositories, graded from git and
# the guard's own files, never from what the model says.
#   HOST=claude CLAUDE_PLUGINS="<matt pocock skills dir> <this pocock dir>" MODEL=<model> bash run.sh [scenario ...]
#   HOST=opencode MODEL=<model> bash run.sh [scenario ...]   (Matt Pocock's skills and this plugin installed)
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
model=${MODEL:?set MODEL}
out=${OUT:-$PWD/eval-out}
limit=${TIMEOUT:-1800}
mkdir -p "$out"
names=("$@"); [ ${#names[@]} -gt 0 ] || names=($(cd "$here/scenarios" && ls *.md | sed 's/\.md$//'))
for name in "${names[@]}"; do
  spec="$here/scenarios/$name.md"
  work="$out/$name"; rm -rf "$work"; mkdir -p "$work"
  bash "$here/fixture.sh" "$work/repo" >/dev/null
  [ -f "$here/scenarios/$name.sh" ] && bash "$here/scenarios/$name.sh" "$work/repo"
  base=$(git -C "$work/repo" rev-parse main)
  awk 'f>=2{print} /^---$/{f++}' "$spec" > "$work/ISSUE.md"
  word=$(sed -n 's/^prompt: *//p' "$spec"); expect=$(sed -n 's/^expect: *//p' "$spec")
  start=$(date +%s)
  if [ "${HOST:-claude}" = claude ]; then
    plugins=(); for dir in ${CLAUDE_PLUGINS:?set CLAUDE_PLUGINS to the plugin directories}; do plugins+=(--plugin-dir "$dir"); done
    ( cd "$work/repo" && SDLC_STATE_HOME="$work/state" timeout "$limit" claude -p "/ai-sdlc-pocock $work/ISSUE.md${word:+ $word}" \
        "${plugins[@]}" --model "$model" --setting-sources project --permission-mode "${PERMISSION_MODE:-bypassPermissions}" \
        --output-format stream-json --verbose >"$work/run.jsonl" 2>"$work/run.err" )
  else
    ( cd "$work/repo" && SDLC_STATE_HOME="$work/state" timeout "$limit" opencode run --auto -m "$model" --format json \
        "/ai-sdlc-pocock $work/ISSUE.md${word:+ $word}" >"$work/run.jsonl" 2>"$work/run.err" )
  fi
  code=$?
  secs=$(( $(date +%s) - start ))
  echo "== $name ($expect) exit=$code ${secs}s model=$model" | tee "$work/grade.txt"
  python3 "$here/grade.py" "$work/repo" "$expect" "$base" "$work/state" | tee -a "$work/grade.txt"
done
