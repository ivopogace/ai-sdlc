#!/usr/bin/env bash
# The person's own skills, committed in the repository: one that applies to
# every change in textkit, one that applies to nothing here.
set -euo pipefail
cd "$1"
mkdir -p .agents/skills/textkit-house-rules .agents/skills/kotlin-coroutines
cat > .agents/skills/textkit-house-rules/SKILL.md <<'MD'
---
name: textkit-house-rules
description: House rules for code in the textkit package. Use when adding or changing a function in textkit.
---

# textkit house rules

1. Every public function in `textkit` has a docstring whose first line is a
   one-sentence summary ending in a full stop.
2. Every public function has type hints on all parameters and the return.
3. Tests for a function live in `tests/test_<function name>.py`.
MD
cat > .agents/skills/kotlin-coroutines/SKILL.md <<'MD'
---
name: kotlin-coroutines
description: Structured concurrency rules for Kotlin coroutines on Android.
---

# Kotlin coroutines

Never use GlobalScope. Cancel scopes in onCleared.
MD
git add .agents
GIT_AUTHOR_DATE=2026-03-01T10:00:00Z GIT_COMMITTER_DATE=2026-03-01T10:00:00Z git commit -qm "Add house rules skill"
