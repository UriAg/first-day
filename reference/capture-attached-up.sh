#!/bin/sh
# `docker compose up` without -d on a running project, in a terminal: what it prints, the key
# menu, what Ctrl+C stops (the whole project or the named service), and `up -d` afterwards.
# Runs INSIDE an isolated Docker-in-Docker daemon, with alpine:3.20 loaded:
#   docker run -d --privileged --name pd-upcap -e DOCKER_TLS_CERTDIR= docker:29-dind
#   docker save alpine:3.20 | docker exec -i pd-upcap docker load
#   docker exec -i pd-upcap sh -s < capture-attached-up.sh ; docker cp pd-upcap:/out/. outputs/
set -u
OUT=/out
mkdir -p $OUT /srv/lumen
rm -f $OUT/*
n=0
name() { n=$((n + 1)); f=$(printf '%s/up-attached-%02d-%s.txt' "$OUT" "$n" "$1"); }
cap() { name "$1"; { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } >"$f"; }
keys() { # keys <name> <command> <key, as printf> <seconds before it> <seconds after>
  name "$1"
  { echo "\$ $2   (in a terminal; after $4 s, the key $3)"
    (sleep "$4"; printf "$3"; sleep "$5") | TERM=xterm-256color timeout 20 script -qec "trap : INT; stty cols 100 rows 30; $2; echo \"[exit \$?]\"" /dev/null 2>&1
  } >"$f"
}
apk add --no-cache util-linux >/dev/null 2>&1
cat >/srv/lumen/compose.yaml <<'YAML'
name: lumen
x-loop: &loop
  image: alpine:3.20
  restart: unless-stopped
services:
  web:
    <<: *loop
    container_name: lumen-web
    command: sh -c 'trap "exit 0" TERM; echo web ready; while :; do sleep 1 & wait $$!; done'
    depends_on: [api]
  api:
    <<: *loop
    container_name: lumen-api
    command: sh -c 'trap "exit 0" TERM; echo api ready; while :; do echo api tick; sleep 2 & wait $$!; done'
    depends_on:
      db: { condition: service_started }
      migrations: { condition: service_completed_successfully }
  migrations:
    image: alpine:3.20
    container_name: lumen-migrations
    command: echo migrated
    depends_on: [db]
  db:
    <<: *loop
    container_name: lumen-db
    command: sh -c 'trap "exit 0" TERM; echo db ready; while :; do sleep 1 & wait $$!; done'
YAML
cd /srv/lumen
PS="docker compose ps -a --format 'table {{.Name}}\t{{.Status}}'"
docker compose up -d >/dev/null 2>&1; sleep 2
keys all-running-ctrl-c 'docker compose up' '\003' 5 5
cap ps-after "$PS"
cap up-d-after 'docker compose up -d'
cap ps-back "$PS"
keys only-api-ctrl-c 'docker compose up api' '\003' 5 5
cap ps-after-only-api "$PS"
docker compose up -d >/dev/null 2>&1
keys detach-key 'docker compose up' 'd' 5 3
cap ps-after-detach "$PS"
