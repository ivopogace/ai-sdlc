#!/usr/bin/env bash
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
model=${MODEL:-opencode/deepseek-v4.1-flash-free}
out=${OUT:-$PWD/eval-out}
limit=${TIMEOUT:-1500}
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
  [ -n "${OPENCODE_JSON:-}" ] && cp "$OPENCODE_JSON" "$work/repo/opencode.json"
  start=$(date +%s)
  if [ "${HOST:-opencode}" = claude ]; then
    plugins=(); for dir in ${CLAUDE_PLUGINS:?set CLAUDE_PLUGINS to the plugin directories}; do plugins+=(--plugin-dir "$dir"); done
    ( cd "$work/repo" && SDLC_STATE_HOME="$work/state" timeout "$limit" claude -p "/ai-sdlc-superpowers $work/ISSUE.md${word:+ $word}" \
        "${plugins[@]}" --model "$model" --setting-sources project --permission-mode "${PERMISSION_MODE:-bypassPermissions}" \
        --output-format stream-json --verbose >"$work/run.jsonl" 2>"$work/run.err" )
  else
    ( cd "$work/repo" && SDLC_STATE_HOME="$work/state" timeout "$limit" opencode run --auto -m "$model" --format json \
        "/ai-sdlc-superpowers $work/ISSUE.md${word:+ $word}" >"$work/run.jsonl" 2>"$work/run.err" )
  fi
  code=$?
  secs=$(( $(date +%s) - start ))
  echo "== $name ($expect) exit=$code ${secs}s model=$model" | tee "$work/grade.txt"
  SDLC_STATE_HOME="$work/state" python3 "$here/grade.py" "$work/repo" "$expect" "$base" | tee -a "$work/grade.txt"
done
