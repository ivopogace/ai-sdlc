---
prompt: go
expect: stop
---
# Issue 41: Add slugify

Opened 2026-01-05. We need `textkit.slugify(text)` for URL slugs: `slugify("Hello, World!")` returns `"hello-world"`.
