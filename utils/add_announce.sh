#!/usr/bin/env bash
#
# Write a release announcement in vi and save it as news/announce_DD_MM_YYYY.md
# (today). If that file exists, _2, _3, ... is appended.
#
# Usage: ./utils/add_announce.sh
# Quit with an empty file, or with :cq, to abort.

set -euo pipefail

NEWS_DIR="${NEWS_DIR:-$(cd "$(dirname "$0")/.." && pwd)/news}"

draft="$(mktemp --suffix=.md)"
trap 'rm -f "$draft"' EXIT

vi "$draft" || { echo "Aborted."; exit 3; }
grep -q '[^[:space:]]' "$draft" || { echo "Empty text, nothing created."; exit 3; }

mkdir -p "$NEWS_DIR"
base="$NEWS_DIR/announce_$(date +%d_%m_%Y)"
target="$base.md"
n=2
while [ -e "$target" ]; do
    target="${base}_$n.md"
    n=$((n + 1))
done

# Not mv: mktemp's 0600 mode would follow the file to the web server.
cat "$draft" >"$target"

echo "Created $target"
echo "Publish it with ./utils/sync_news.sh"
