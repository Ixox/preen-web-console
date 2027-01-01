#!/usr/bin/env bash
#
# Upload the folders served by the console to the deployment host, one after the
# other: news, firmware, banks, scala and dx7. For each one, the new and changed
# files are listed, then sent only after a confirmation.
#
# The remote side is only added to: files that exist there and not locally are
# listed but never deleted.
#
# Usage: ./utils/sync_all.sh [--dry-run]

set -euo pipefail

REMOTE="${REMOTE:-xavier@192.168.1.4}"
REMOTE_ROOT="${REMOTE_ROOT:-preen-web-console}"

FOLDERS=(news firmware banks scala dx7)

# Files the console reads in each folder (case ignored). On the SD card, names
# are 8.3: the console does not show the others.
NAME83='[^./[:space:]]{1,8}'
declare -A PATTERN=(
    [news]='^announce_.*\.md$'
    [firmware]="^$NAME83\.bin\$"
    [banks]="^$NAME83\.(bnk|txt)\$"
    [scala]="^$NAME83\.scl\$"
    [dx7]="^$NAME83\.syx\$"
)

DRY_RUN=0

usage() {
    cat <<'EOF'
Usage: ./utils/sync_all.sh [--dry-run]

Go through news, firmware, banks, scala and dx7. For each folder, show the new
and changed files, then ask:
  y  upload them
  n  skip this folder, go to the next one
  q  quit

Options:
  --dry-run   show what would be uploaded, ask and upload nothing
  -h, --help  this message

Environment:
  REMOTE       ssh target               (default xavier@192.168.1.4)
  REMOTE_ROOT  folder on the host       (default ~/preen-web-console)

The ssh password is asked once, at the start. Nothing is deleted on the host.
EOF
}

die() {
    echo "error: $*" >&2
    exit 1
}

for arg in "$@"; do
    case "$arg" in
    --dry-run) DRY_RUN=1 ;;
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
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# One password prompt for the whole run: every ssh/rsync below reuses this
# master connection through the shared socket.
SOCKET_DIR="$(mktemp -d)"
SSH_OPTS=(
    -o ControlMaster=auto
    -o "ControlPath=$SOCKET_DIR/ssh"
    -o ControlPersist=600
)
# rsync takes a single command string for its remote shell.
RSYNC_SSH="ssh ${SSH_OPTS[*]}"

cleanup() {
    ssh -O exit "${SSH_OPTS[@]}" "$REMOTE" 2>/dev/null || true
    rm -rf "$SOCKET_DIR"
}
trap cleanup EXIT

# Not from our stdin: it holds the answers to the questions.
remote() {
    ssh "${SSH_OPTS[@]}" "$REMOTE" "$1" </dev/null
}

matches() { # folder, file name
    local name="${2,,}"
    [[ "$name" =~ ${PATTERN[$1]} ]]
}

# y, n or q in ANSWER. The end of the input counts as q.
ask() {
    while true; do
        printf '%s [y/n/q] ' "$1"
        read -r ANSWER || ANSWER=q
        case "${ANSWER,,}" in
        y | yes) ANSWER=y; return ;;
        n | no) ANSWER=n; return ;;
        q | quit) ANSWER=q; return ;;
        *) echo "Please answer y (yes), n (next folder) or q (quit)." ;;
        esac
    done
}

SUMMARY=()

finish() {
    echo
    echo "=== summary ==="
    printf '  %s\n' "${SUMMARY[@]}"
    exit 0
}

sync_folder() {
    local folder="$1" list name size mtime path
    local -A remote_size=() remote_mtime=() is_local=()
    local upload=() same=0

    echo
    echo "=== $folder ==="
    if [ ! -d "$folder" ]; then
        echo "  no local folder, skipped"
        SUMMARY+=("$folder: no local folder")
        return
    fi

    # name|size|mtime. A missing folder is an empty one, any other error stops.
    list="$(remote "[ -d ~/'$REMOTE_ROOT/$folder' ] || exit 0; cd ~/'$REMOTE_ROOT/$folder' && find . -maxdepth 1 -type f -printf '%f|%s|%T@\n' | sort")" ||
        die "could not list ~/$REMOTE_ROOT/$folder"
    while IFS='|' read -r name size mtime; do
        [ -n "$name" ] || continue
        matches "$folder" "$name" || continue
        remote_size["$name"]="$size"
        remote_mtime["$name"]="${mtime%%.*}"
    done <<<"$list"

    for path in "$folder"/*; do
        [ -f "$path" ] || continue
        name="${path##*/}"
        if ! matches "$folder" "$name"; then
            echo "  ! ignored  $name   (the console would not show it)"
            continue
        fi
        is_local["$name"]=1
        if [ -z "${remote_size[$name]+x}" ]; then
            echo "  + NEW      $name"
            upload+=("$path")
        elif [ "${remote_size[$name]}" != "$(stat -c %s "$path")" ] ||
            [ "${remote_mtime[$name]}" != "$(stat -c %Y "$path")" ]; then
            echo "  ~ CHANGED  $name"
            upload+=("$path")
        else
            same=$((same + 1))
        fi
    done
    [ "$same" -eq 0 ] || echo "  = $same file(s) already up to date"

    while IFS='|' read -r name _; do
        [ -n "$name" ] || continue
        [ -n "${remote_size[$name]:-}" ] && [ -z "${is_local[$name]:-}" ] || continue
        echo "  - remote   $name   (only on the host, untouched)"
    done <<<"$list"

    if [ ${#upload[@]} -eq 0 ]; then
        echo "  nothing to upload"
        SUMMARY+=("$folder: up to date")
        return
    fi
    if [ "$DRY_RUN" -eq 1 ]; then
        SUMMARY+=("$folder: ${#upload[@]} file(s) to upload (dry run)")
        return
    fi

    ask "Upload ${#upload[@]} file(s) to $REMOTE:~/$REMOTE_ROOT/$folder ?"
    case "$ANSWER" in
    n)
        SUMMARY+=("$folder: skipped, ${#upload[@]} file(s) not uploaded")
        return
        ;;
    q)
        SUMMARY+=("$folder: not uploaded, stopped here")
        finish
        ;;
    esac

    remote "mkdir -p ~/'$REMOTE_ROOT/$folder'" || die "could not create ~/$REMOTE_ROOT/$folder"
    # Readable by nginx, whatever the local permissions.
    rsync -t --chmod=F644 --out-format='  uploaded %n' -e "$RSYNC_SSH" \
        "${upload[@]}" "$REMOTE:$REMOTE_ROOT/$folder/" </dev/null ||
        die "upload of $folder failed"
    SUMMARY+=("$folder: ${#upload[@]} file(s) uploaded")
}

echo "--- connecting to $REMOTE ---"
ssh "${SSH_OPTS[@]}" "$REMOTE" true || die "could not connect to $REMOTE"

for folder in "${FOLDERS[@]}"; do
    sync_folder "$folder"
done
finish
