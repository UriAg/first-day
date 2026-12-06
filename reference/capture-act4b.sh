#!/usr/bin/env bash
# Act 4 extras the technical verifier asked for: Ctrl+C (SIGINT to the process group) during an
# unhealthy `up -d --wait api worker`, `--wait-timeout 20` on the unhealthy case, and plain
# `up -d --wait` while it recreates (the one-off `migrations` exiting while the API starts).
# Usage: ./capture-act4b.sh   (after ./capture-act4.sh, which leaves .act4-work/ with the contexts)
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
OUT=outputs
HERE=$(pwd -W 2>/dev/null || pwd)
WORK=.act4-work
n=40
cli() { # cli <command>: in a docker:cli container with the folder at /srv/lumen
  docker run --rm "${TTYFLAG[@]}" -e COLUMNS=80 -v "$HERE":/srv/lumen -w /srv/lumen \
    -v /var/run/docker.sock:/var/run/docker.sock docker:cli sh -c "$1"
}
cap() { # cap <name> <tty|plain> <command>
  n=$((n + 1))
  local file
  file=$(printf '%s/act4-%02d-%s.txt' "$OUT" "$n" "$1")
  if [ "$2" = tty ]; then TTYFLAG=(-t); else TTYFLAG=(); fi
  {
    echo "\$ $3   ($2)"
    cli "$3"
    echo "[exit $?]"
  } >"$file" 2>&1
  echo "captured $file"
}
wait_health() {
  for _ in $(seq 1 90); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' lumen-api 2>/dev/null)" = "$1" ] && return
    sleep 2
  done
}
set_tag() {
  sed -i "s/^API_TAG=.*/API_TAG=$1/" .env
}

docker build -q -t lumen-api:broken "$WORK/broken" >/dev/null
cp compose.yaml "$WORK/compose.yaml.bak"
cp .env "$WORK/env.bak"
sed -i 's/image: lumen-api:\${TAG:-4f2a91c}/image: lumen-api:${API_TAG:-latest}/' compose.yaml
echo 'API_TAG=4f2a91c' >>.env
docker compose up -d >/dev/null 2>&1
wait_health healthy

# Ctrl+C: SIGINT to Compose's whole process group after 20 s (as a terminal sends it).
set_tag broken
cap wait-ctrl-c tty 'setsid docker compose up -d --wait api worker & pid=$!; sleep 20; kill -INT -$pid; wait $pid; echo "exit $?"; sleep 1; docker compose ps --format "{{.Name}} {{.Image}} {{.Status}}"'
set_tag 4f2a91c
docker compose up -d >/dev/null 2>&1
wait_health healthy

# --wait-timeout shorter than the 90 s it takes to be unhealthy.
set_tag broken
cap wait-timeout-20 plain 'docker compose up -d --wait --wait-timeout 20 api worker; echo "exit $?"; docker compose ps --format "{{.Name}} {{.Status}}"'
set_tag 4f2a91c
docker compose up -d >/dev/null 2>&1
wait_health healthy

# Plain --wait (no services) while it recreates api, worker and migrations.
set_tag broken
cap wait-plain-recreate plain 'time docker compose up -d --wait; echo "exit $?"; docker compose ps -a --format "{{.Name}} {{.Image}} {{.Status}}"'

cp "$WORK/compose.yaml.bak" compose.yaml
cp "$WORK/env.bak" .env
docker compose up -d >/dev/null 2>&1
docker rmi lumen-api:broken >/dev/null 2>&1
echo done
