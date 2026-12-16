#!/bin/sh
# A copy of Tafac's own database (tafac.db: the bureaux des étudiants, who
# runs them, their events, « J'y vais »; docs/BDE.md), taken while the
# server runs: SQLite writes it in one read (VACUUM INTO), so it is the
# database as it was at one moment, never half of a change. Copying
# tafac.db as a file while the server writes it is not.
#
# Run on the server, as root, by cron (docs/BDE.md, « Backups »):
#
#   backup-tafac-db.sh                 the database of the `lent` service of
#                                      the docker-compose.yml beside this script
#   backup-tafac-db.sh /path/tafac.db  that database (a server without Docker)
#
# Needs sqlite3 on the server (apt install sqlite3).
#
# Settings (environment):
#   BACKUP_DIR   where the copies go (default: backups/, beside this script)
#   BACKUP_KEEP  how many are kept, the newest (default 14). The privacy
#                policy says how long a copy lives (« jusqu'à 14 jours »,
#                src/components/PrivacyPolicyPage.jsx): run once a day, and
#                change the two together.
#
# A copy holds what the database holds (logins of the BDEs' managers, the
# fingerprints of « J'y vais »): the folder is made for root alone. Copy it
# off the server too: a backup beside what it backs up is lost with it.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
BACKUP_DIR=${BACKUP_DIR:-"$here/backups"}
BACKUP_KEEP=${BACKUP_KEEP:-14}

command -v sqlite3 >/dev/null || { echo "backup-tafac-db: sqlite3 is not installed (apt install sqlite3)" >&2; exit 1; }
case "$BACKUP_KEEP" in '' | *[!0-9]* | 0) echo "backup-tafac-db: BACKUP_KEEP is a number, 1 or more" >&2; exit 1 ;; esac
# The folder's name is written into SQLite's command, between quotes.
case "$BACKUP_DIR" in *\'*) echo "backup-tafac-db: BACKUP_DIR can't hold a quote" >&2; exit 1 ;; esac

database=${1:-}
if [ -z "$database" ]; then
    # Where the server's /app/data is on this machine (its volume).
    container=$(docker compose -f "$here/docker-compose.yml" ps -q lent)
    [ -n "$container" ] || { echo "backup-tafac-db: the lent service isn't running" >&2; exit 1; }
    data=$(docker inspect -f '{{ range .Mounts }}{{ if eq .Destination "/app/data" }}{{ .Source }}{{ end }}{{ end }}' "$container")
    [ -n "$data" ] || { echo "backup-tafac-db: /app/data is not a volume: the database would be lost with the container" >&2; exit 1; }
    database="$data/tafac.db"
fi
[ -f "$database" ] || { echo "backup-tafac-db: no database at $database" >&2; exit 1; }

umask 077
mkdir -p "$BACKUP_DIR"
copy="$BACKUP_DIR/tafac-$(date -u +%Y%m%d-%H%M%S).db"
# Written under another name first: a copy that failed is never kept as one.
rm -f "$copy.part"
trap 'rm -f "$copy.part"' EXIT
sqlite3 "$database" ".timeout 10000" "VACUUM INTO '$copy.part'"
checked=$(sqlite3 "$copy.part" "PRAGMA integrity_check")
[ "$checked" = "ok" ] || { echo "backup-tafac-db: the copy is damaged ($checked)" >&2; exit 1; }
mv "$copy.part" "$copy"

# The newest BACKUP_KEEP stay: their names sort by date, the oldest first.
set -- "$BACKUP_DIR"/tafac-*.db
while [ "$#" -gt "$BACKUP_KEEP" ]; do
    rm -f "$1"
    shift
done
echo "backup-tafac-db: $copy"
