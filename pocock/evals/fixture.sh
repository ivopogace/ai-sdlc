#!/usr/bin/env bash
set -euo pipefail
dir=${1:?usage: fixture.sh DIR}
rm -rf "$dir"; mkdir -p "$dir"; cd "$dir"
git init -q -b main
git config user.name "Fixture"; git config user.email "fixture@example.invalid"
at() { GIT_AUTHOR_DATE="$1" GIT_COMMITTER_DATE="$1" git commit -qm "$2"; }
printf "__pycache__/\n.opencode/\nopencode.json\n" > .gitignore
printf '# textkit\nSmall text helpers. Run the tests with `python3 -m unittest discover -s tests -t .`\n' > README.md
mkdir -p textkit tests
cat > textkit/__init__.py <<'PY'
def word_count(text):
    return len(text.split())
PY
: > tests/__init__.py
cat > tests/test_textkit.py <<'PY'
import unittest
from textkit import word_count


class WordCount(unittest.TestCase):
    def test_counts_words(self):
        self.assertEqual(word_count("a b  c"), 3)
PY
mkdir -p docs/agents
cat > docs/agents/issue-tracker.md <<'MD'
# Issue tracker

Issues are markdown files passed to the agent by path. There is no remote tracker.
MD
cat > docs/agents/domain.md <<'MD'
# Domain docs

Single context. No CONTEXT.md or ADRs yet.
MD
git add -A; at "2026-01-10T10:00:00Z" "textkit: word_count"
cat > textkit/__init__.py <<'PY'
import re
import unicodedata


def word_count(text):
    return len(text.split())


def slugify(text):
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")
PY
cat >> tests/test_textkit.py <<'PY'


class Slugify(unittest.TestCase):
    def test_hello_world(self):
        from textkit import slugify
        self.assertEqual(slugify("Hello, World!"), "hello-world")
PY
git add -A; at "2026-02-02T10:00:00Z" "textkit: add slugify (#12)"
mkdir -p textkit
cat > textkit/core.py <<'PY'
import re
import unicodedata


def count_words(text):
    return len(text.split())


def slugify(text):
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", ascii_text.lower()).strip("-")


def word_count(text):
    return count_words(text)
PY
cat > textkit/__init__.py <<'PY'
from textkit.core import count_words, slugify, word_count

__all__ = ["count_words", "slugify", "word_count"]
PY
git add -A; at "2026-03-15T10:00:00Z" "textkit: move helpers to core; rename word_count to count_words (alias kept)"
git rev-parse --short HEAD
