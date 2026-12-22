#!/bin/sh
# Checks that the built pomo explains itself on a Node that is too old.
# Usage: check-old-node.sh <command that runs the old node>, e.g.
#   docker/check-old-node.sh docker run --rm -v "$PWD:/repo:ro" -w /repo node:20-slim node
set -u
"$@" --version
output=$("$@" apps/cli/dist/main.mjs status 2>&1)
code=$?
echo "$output"
if [ "$code" -ne 1 ]; then
  echo "Expected exit code 1, got $code" >&2
  exit 1
fi
case "$output" in
  "pomo: needs Node.js "*) ;;
  *) echo "Expected a message about the Node version" >&2; exit 1 ;;
esac
if [ "$(printf '%s\n' "$output" | wc -l)" -ne 1 ]; then
  echo "Expected a single line" >&2
  exit 1
fi
