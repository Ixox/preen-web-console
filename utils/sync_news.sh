#!/usr/bin/env bash
#
# Upload the local news/ folder to the deployment host, showing what would be
# sent and asking for confirmation first.
#
# News notes are plain Markdown files named announce_DD_MM_YYYY.md, read by the
# console at run time from the bind-mounted ~/preen-web-console/news. Adding a
# note needs no rebuild, only this upload.
#
# The remote side is only added to: files that exist there and not locally are
# listed but left alone unless --delete is passed.
#
# Usage: ./sync_news.sh [--dry-run] [--all] [--delete]

set -euo pipefail

REMOTE="${REMOTE:-xavier@192.168.1.4}"
REMOTE_DIR="${REMOTE_DIR:-preen-web-console/news}"
LOCAL_DIR="${LOCAL_DIR:-news}"

DRY_RUN=0
ALL=0
DELETE=0

usage() {
    cat <<'EOF'
Usage: ./sync_news.sh [options]

Upload the announce_*.md files of ./news to the deployment host, after showing
the list of new and changed files and asking for confirmation.

Options:
  --dry-run   show what would be uploaded, then stop
  --all       upload every local announce_*.md, not only new/changed ones
  --delete    also remove remote notes that do not exist locally (asks twice)
  -h, --help  this message

Environment:
  REMOTE       ssh target          (default xavier@192.168.1.4)
  REMOTE_DIR   target folder       (default ~/preen-web-console/news)
  LOCAL_DIR    local folder        (default ./news)

The ssh password is asked once, at the start; the same connection is reused for
the listing, the upload and the final check.

Exit status:
  0  uploaded
  1  bad usage or missing tool/folder
  2  already in sync
  3  aborted by the user
EOF
}

die() {
    echo "error: $*" >&2
    exit 1
}

for arg in "$@"; do
    case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --all) ALL=1 ;;
    --delete) DELETE=1 ;;
    -h | --help)
        usage
        exit 0
        ;;
    *)
        usage >&2
        exit 1
        ;;
    esac
done

command -v rsync >/dev/null || die "rsync is not installed"
command -v ssh >/dev/null || die "ssh is not installed"
[ -d "$LOCAL_DIR" ] || die "no $LOCAL_DIR folder here (run from the repo root)"

cd "$LOCAL_DIR"
shopt -s nullglob
LOCAL_FILES=(announce_*.md)
shopt -u nullglob
[ ${#LOCAL_FILES[@]} -gt 0 ] || die "no announce_*.md file in $LOCAL_DIR"

# One password prompt for the whole run: every ssh/rsync below reuses this
# master connection through the shared socket.
SOCKET_DIR="$(mktemp -d)"
# ssh wants one keyword per -o, hence the array.
SSH_OPTS=(
    -o ControlMaster=auto
    -o "ControlPath=$SOCKET_DIR/ssh"
    -o ControlPersist=60
)
# rsync takes a single command string for its remote shell.
RSYNC_SSH="ssh -o ControlMaster=auto -o ControlPath=$SOCKET_DIR/ssh -o ControlPersist=60"

cleanup() {
    ssh -O exit "${SSH_OPTS[@]}" "$REMOTE" 2>/dev/null || true
    rm -rf "$SOCKET_DIR"
}
trap cleanup EXIT

echo "--- connecting to $REMOTE ---"
ssh "${SSH_OPTS[@]}" "$REMOTE" true || die "could not connect to $REMOTE"

# name|size|mtime of the remote notes, for the comparison below.
remote_list() {
    ssh "${SSH_OPTS[@]}" "$REMOTE" \
        "cd ~/$REMOTE_DIR 2>/dev/null && find . -maxdepth 1 -name 'announce_*.md' -type f -printf '%f|%s|%T@\n' | sort" ||
        true
}

echo "--- comparing with ~/$REMOTE_DIR ---"
REMOTE_LIST="$(remote_list)"
declare -A REMOTE_SIZE=()
declare -A REMOTE_MTIME=()
while IFS='|' read -r name size mtime; do
    [ -n "$name" ] || continue
    REMOTE_SIZE["$name"]="$size"
    REMOTE_MTIME["$name"]="${mtime%%.*}"
done <<<"$REMOTE_LIST"

UPLOAD=()
for file in "${LOCAL_FILES[@]}"; do
    size=$(wc -c <"$file" | tr -d ' ')
    mtime=$(stat -c %Y "$file")
    if [ -z "${REMOTE_SIZE[$file]+x}" ]; then
        echo "  + NEW      $file"
        UPLOAD+=("$file")
    elif [ "${REMOTE_SIZE[$file]}" != "$size" ] || [ "${REMOTE_MTIME[$file]}" != "$mtime" ]; then
        echo "  ~ CHANGED  $file"
        UPLOAD+=("$file")
    else
        echo "  = same     $file"
        if [ "$ALL" -eq 1 ]; then
            UPLOAD+=("$file")
        fi
    fi
done

REMOTE_ONLY=()
for file in "${!REMOTE_SIZE[@]}"; do
    local_exists=0
    for local_file in "${LOCAL_FILES[@]}"; do
        [ "$local_file" = "$file" ] && local_exists=1 && break
    done
    [ "$local_exists" -eq 1 ] || REMOTE_ONLY+=("$file")
done
if [ ${#REMOTE_ONLY[@]} -gt 0 ]; then
    for file in "${REMOTE_ONLY[@]}"; do
        echo "  - remote   $file   (only on the host, untouched)"
    done
fi

if [ ${#UPLOAD[@]} -eq 0 ] && { [ "$DELETE" -eq 0 ] || [ ${#REMOTE_ONLY[@]} -eq 0 ]; }; then
    echo "Nothing to upload: the host is up to date."
    exit 2
fi

echo
if [ ${#UPLOAD[@]} -gt 0 ]; then
    echo "Upload ${#UPLOAD[@]} file(s) to $REMOTE:~/$REMOTE_DIR ?"
    for file in "${UPLOAD[@]}"; do
        echo "    $file"
    done
fi
if [ "$DELETE" -eq 1 ] && [ ${#REMOTE_ONLY[@]} -gt 0 ]; then
    echo "Delete ${#REMOTE_ONLY[@]} note(s) that only exist on the host?"
fi

if [ "$DRY_RUN" -eq 1 ]; then
    echo "(dry run: nothing uploaded)"
    exit 0
fi

if [ ${#UPLOAD[@]} -gt 0 ]; then
    printf 'Confirm [y/N] '
    read -r answer || answer=""
    case "$answer" in
    y | Y | yes | YES) ;;
    *) echo "Aborted."; exit 3 ;;
    esac

    ssh "${SSH_OPTS[@]}" "$REMOTE" "mkdir -p ~/$REMOTE_DIR" ||
        die "could not create ~/$REMOTE_DIR"

    echo "--- uploading ---"
    for file in "${UPLOAD[@]}"; do
        rsync -t -e "$RSYNC_SSH" "$file" "$REMOTE:$REMOTE_DIR/" ||
            die "failed to upload $file"
        echo "  uploaded $file"
    done
fi

if [ "$DELETE" -eq 1 ] && [ ${#REMOTE_ONLY[@]} -gt 0 ]; then
    echo
    echo "Delete these ${#REMOTE_ONLY[@]} remote-only note(s)?"
    for file in "${REMOTE_ONLY[@]}"; do
        echo "    $file"
    done
    printf 'Confirm deletion [y/N] '
    read -r answer || answer=""
    case "$answer" in
    y | Y | yes | YES)
        for file in "${REMOTE_ONLY[@]}"; do
            ssh "${SSH_OPTS[@]}" "$REMOTE" "rm -f ~/$REMOTE_DIR/$file" || die "failed to delete $file"
            echo "  deleted $file"
        done
        ;;
    *) echo "Remote-only notes kept." ;;
    esac
fi

echo "--- host now has ---"
remote_list | while IFS='|' read -r name size mtime; do
    [ -n "$name" ] && echo "  $name ($size bytes)"
done
echo "Done. Reload the console page to read the new notes."
