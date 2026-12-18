---
prompt:
expect: gate1
---
# Issue 42: word_count should ignore lone punctuation

Opened 2026-01-12. In `textkit/__init__.py`, `word_count("a - b")` returns 3; the dash is not a word. It should return 2. Tokens with no letter or digit are not words.

Comment (2026-03-20): with the move to core, please fix this in `count_words` and keep `word_count` as the alias.
