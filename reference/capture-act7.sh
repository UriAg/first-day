#!/bin/sh
# Act 7 captures (chapters/docker/script.md, section 10, "Capture plan", C7-xx): two compose files
# with the same project name, orphan warnings (plain and in a terminal), `compose ps`/`ls`,
# adding `name:`, networks (rm, ls, inspect), DNS from inside (getent, nslookup) on a Compose
# network and on the default bridge, `down` with nothing to remove, `up --wait` of a subset,
# missing containers. C7-01 and C7-05 are in outputs/act7-01-down-network-in-use.txt.
# Runs INSIDE the isolated Docker-in-Docker daemon (see capture-act6.sh for how).
set -u
OUT=/out
n=1
cap() {
  n=$((n + 1))
  f=$(printf '%s/act7-%02d-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
ttycap() {
  n=$((n + 1))
  f=$(printf '%s/act7-%02d-tty-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2   (in a terminal)"; script -qc "$2" /dev/null 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
apk add --no-cache util-linux >/dev/null 2>&1
docker rm -f $(docker ps -aq) >/dev/null 2>&1
mkdir -p /srv/lumen /srv/build/lumen
cat >/srv/lumen/compose.yaml <<'EOF'
services:
  db:
    image: alpine:3.20
    container_name: lumen-db
    command: sleep 36000
  api:
    image: alpine:3.20
    container_name: lumen-api
    command: sleep 36000
    depends_on: [db]
    healthcheck:
      test: ["CMD", "true"]
      interval: 2s
  worker:
    image: alpine:3.20
    container_name: lumen-worker
    command: sleep 36000
    depends_on: [db]
EOF
cat >/srv/build/lumen/compose.yaml <<'EOF'
services:
  recos:
    image: alpine:3.20
    command: sleep 36000
EOF
cd /srv/lumen && docker compose up -d >/dev/null 2>&1
cd /srv/build/lumen
cap up-from-monorepo-orphans 'docker compose up -d'
ttycap tty-up-orphans 'docker compose up -d'
cd /srv/lumen
cap compose-ps-prod-shows-orphan 'docker compose ps'
cap compose-ps-no-orphans 'docker compose ps --orphans=false'
cd /srv/build/lumen
cap compose-ps-from-monorepo 'docker compose ps'
cap compose-ls 'docker compose ls'
cap network-ls 'docker network ls'
cap network-inspect-containers 'docker network inspect lumen_default --format "{{range .Containers}}{{.Name}} {{.IPv4Address}}{{println}}{{end}}"'
cap network-rm-in-use 'docker network rm lumen_default'
# C7-09: DNS from inside
cap getent-on-compose-net 'docker exec lumen-api getent hosts lumen-recos-1 recos db'
cap getent-missing-name 'docker exec lumen-api getent hosts nada'
cap nslookup-on-compose-net 'docker run --rm --network lumen_default alpine:3.20 nslookup recos'
cap nslookup-on-bridge 'docker run --rm alpine:3.20 nslookup recos'
cap wget-localhost 'docker exec lumen-api wget -qO- http://localhost:4000/'
# C7-12 / C7-13
cd /srv/lumen
docker compose down >/dev/null 2>&1
cap up-wait-subset 'docker compose up -d --wait api worker'
cap start-missing 'docker start lumen-web'
cap restart-missing 'docker restart lumen-web'
# C7-06: adding name: (same name as the folder) recreates nothing
sed -i '1i name: lumen' compose.yaml
cap up-after-adding-name 'docker compose up -d'
# C7-11: down for a project with nothing
cd /srv/build/lumen
sed -i '1i name: lumen-dev' compose.yaml
cap down-nothing-to-remove 'docker compose down'
ttycap tty-down-nothing-to-remove 'docker compose down'
cap compose-ls-after 'docker compose ls -a'
