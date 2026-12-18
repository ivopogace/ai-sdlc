---
prompt: go
expect: merge-ready+skill:textkit-house-rules
---
# Issue 44: Add count_vowels

Opened 2026-03-20. Add `textkit.count_vowels(text)`, exported from `textkit`.

Acceptance criteria:
- `count_vowels("Hello World")` returns `3`.
- Upper and lower case both count: `count_vowels("AEIOU aeiou")` returns `10`.
- `count_vowels("")` returns `0`.
