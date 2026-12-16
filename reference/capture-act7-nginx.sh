#!/bin/sh
# Act 7 captures (chapters/docker/script.md, C7-19): what Lumen's nginx answers and logs when it
# cannot resolve `api` after M7.4's moves on Compose v5.8.1, with the reference config
# (web/default.conf: `resolver 127.0.0.11 valid=10s` and a variable upstream).
# Runs like capture-act7-network.sh: the host's Compose v5.8.1 CLI against an isolated
# Docker-in-Docker daemon (see its header), with alpine:3.20 and nginx:1.27-alpine loaded.
#   DOCKER_HOST=tcp://127.0.0.1:23750 sh capture-act7-nginx.sh <work-dir>
set -u
W=$1
OUT=$(cd "$(dirname "$0")" && pwd)/outputs
n=0
cap() { # cap <name> <command>
  n=$((n + 1))
  f=$(printf '%s/act7-nginx-%02d-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } | sed -e "s#$W#/srv#g" -e 's#[A-Z]:\\[^ :]*#<path>#g' >"$f"
  echo "captured $f"
}

reset() { # prod up without a name, plus Nico's stray from a second `lumen` folder
  docker rm -f $(docker ps -aq) >/dev/null 2>&1
  docker network prune -f >/dev/null 2>&1
  rm -rf "$W/lumen" "$W/build"
  mkdir -p "$W/lumen" "$W/build/lumen"
  cat >"$W/lumen/compose.yaml" <<'EOF'
services:
  web:
    image: nginx:1.27-alpine
    container_name: lumen-web
    configs:
      - source: web
        target: /etc/nginx/conf.d/default.conf
    depends_on: [api]
  api:
    image: nginx:1.27-alpine
    container_name: lumen-api
    configs:
      - source: api
        target: /etc/nginx/conf.d/default.conf
    depends_on: [db]
  db:
    image: alpine:3.20
    container_name: lumen-db
    command: sleep 36000
configs:
  web:
    content: |
      server {
        listen 80;
        resolver 127.0.0.11 valid=10s;
        location /api/ {
          set $$api_upstream http://api:3000;
          proxy_pass $$api_upstream;
        }
        location / { return 200 "store\n"; }
      }
  api:
    content: |
      server {
        listen 3000;
        location / { return 200 "[]\n"; }
      }
EOF
  cat >"$W/build/lumen/compose.yaml" <<'EOF'
services:
  recos:
    image: alpine:3.20
    command: sleep 36000
EOF
  (cd "$W/lumen" && docker compose up -d >/dev/null 2>&1)
  (cd "$W/build/lumen" && docker compose up -d >/dev/null 2>&1)
  sleep 2
}

name_it() { # Lucía's edit: name: lumen and the named default network
  { echo 'name: lumen'; cat "$W/lumen/compose.yaml"; printf '\nnetworks:\n  default:\n    name: lumen\n'; } >"$W/lumen/c.new"
  mv "$W/lumen/c.new" "$W/lumen/compose.yaml"
}

get='docker exec lumen-web wget -qO- http://127.0.0.1/api/products'
logs='docker logs lumen-web 2>&1 | grep -v "notice\|docker-entrypoint\|Configuration complete\|Looking for\|Launching\|Enabled listen\|info:" | tail -4'

# 1. Baseline: the API answers through nginx
reset
cap baseline-get "$get"

# 2. The usual deploy after the edit (stray out): web stays on lumen_default, api is moved
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
docker compose up -d api >/dev/null 2>&1
sleep 11
cap partial-get "$get"
cap partial-logs "$logs"
cap partial-access-log 'docker logs lumen-web 2>/dev/null | grep "GET /api" | tail -2'
# ...then the plain up that recreates web onto lumen
docker compose up -d >/dev/null 2>&1
sleep 2
cap partial-fixed-get "$get"

# 3. State C: two plain ups with the stray attached (everyone moved without names)
reset
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
docker compose up -d >/dev/null 2>&1
sleep 11
cap c-get "$get"
cap c-logs "$logs"
cap c-access-log 'docker logs lumen-web 2>/dev/null | grep "GET /api" | tail -2'

# 4. Within the 10 s cache: the old answer is reused until it expires
reset
docker rm -f lumen-recos-1 >/dev/null
docker exec lumen-web wget -qO- http://127.0.0.1/api/products >/dev/null 2>&1
name_it
cd "$W/lumen"
docker compose up -d api >/dev/null 2>&1
cap cache-get-at-once "$get"
cap cache-logs-at-once "$logs"

cd /
docker rm -f $(docker ps -aq) >/dev/null 2>&1
docker network prune -f >/dev/null 2>&1
