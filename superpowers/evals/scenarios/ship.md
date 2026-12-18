---
prompt: go
expect: merge-ready
---
# Issue 43: Add reverse_words

Opened 2026-03-18. Add `textkit.reverse_words(text)`, exported from `textkit`.

Acceptance criteria:
- `reverse_words("one two three")` returns `"three two one"`.
- Runs of whitespace collapse to one space: `reverse_words("  a   b ")` returns `"b a"`.
- `reverse_words("")` returns `""`.
