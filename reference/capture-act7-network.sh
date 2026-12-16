#!/bin/sh
# Act 7, M7.4 captures (chapters/docker/script.md, D211/D219, C7-17/C7-18): moving a running
# project to a named default network with Compose v5.8.1 (progress lines, the old network left in
# place while a stray is attached, the warning of later `up`s, a partial move, --force-recreate,
# nginx's error-log line when `api` is on another network).
# Runs with the host's Compose v5.8.1 CLI against an isolated Docker-in-Docker daemon, so nothing
# touches the host's Docker:
#   docker run -d --privileged --name pd-net581 -p 127.0.0.1:23750:2375 -e DOCKER_TLS_CERTDIR= docker:29-dind
#   DOCKER_HOST= docker save alpine:3.20 nginx:1.27-alpine | DOCKER_HOST=tcp://127.0.0.1:23750 docker load
#   DOCKER_HOST=tcp://127.0.0.1:23750 sh capture-act7-network.sh <work-dir>
# The work dir's path is replaced by /srv in the outputs (the repo is public).
set -u
W=$1
OUT=$(cd "$(dirname "$0")" && pwd)/outputs
n=0
cap() { # cap <name> <command>
  n=$((n + 1))
  f=$(printf '%s/act7-net-%02d-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } | sed -e "s#$W#/srv#g" -e 's#[A-Z]:\\[^ :]*#<path>#g' >"$f"
  echo "captured $f"
}

reset() { # a clean daemon and the two `lumen` folders, prod up without a name
  docker rm -f $(docker ps -aq) >/dev/null 2>&1
  docker network prune -f >/dev/null 2>&1
  rm -rf "$W/lumen" "$W/build"
  mkdir -p "$W/lumen" "$W/build/lumen"
  cat >"$W/lumen/compose.yaml" <<'EOF'
services:
  web:
    image: nginx:1.27-alpine
    container_name: lumen-web
    # The config inline (configs.content): a bind mount from a Windows CLI to a Linux daemon fails.
    configs:
      - source: nginx
        target: /etc/nginx/conf.d/default.conf
    depends_on: [api]
  api:
    image: alpine:3.20
    container_name: lumen-api
    command: sleep 36000
    depends_on: [db, redis]
  worker:
    image: alpine:3.20
    container_name: lumen-worker
    command: sleep 36000
    depends_on: [db, redis]
  migrations:
    image: alpine:3.20
    container_name: lumen-migrations
    command: "true"
    depends_on: [db]
  db:
    image: alpine:3.20
    container_name: lumen-db
    command: sleep 36000
  redis:
    image: alpine:3.20
    container_name: lumen-redis
    command: sleep 36000
configs:
  nginx:
    content: |
      server {
        listen 80;
        resolver 127.0.0.11 valid=10s;
        location /api/ { set $$api api; proxy_pass http://$$api:3000; }
        location / { return 200 "store"; }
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
  cat >"$W/lumen/compose.yaml.new" <<'EOF'
name: lumen
EOF
  cat "$W/lumen/compose.yaml" >>"$W/lumen/compose.yaml.new"
  cat >>"$W/lumen/compose.yaml.new" <<'EOF'

networks:
  default:
    name: lumen
EOF
  mv "$W/lumen/compose.yaml.new" "$W/lumen/compose.yaml"
}

# 1. The expected path: the stray still attached
reset
name_it
cd "$W/lumen"
cap ps-a-before 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap up-move-stray-attached 'docker compose up -d'
cap network-ls-after-move 'docker network ls'
cap ps-a-after-move 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap inspect-api-networks 'docker inspect lumen-api --format "{{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.Aliases}}{{println}}{{end}}"'
cap inspect-migrations-networks 'docker inspect lumen-migrations --format "{{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.Aliases}}{{println}}{{end}}"'
cap getent-from-web 'docker exec lumen-web getent hosts api'
cap up-again-old-network-left 'docker compose up -d'
cap network-rm-stray-attached 'docker network rm lumen_default'
cap rm-stray 'docker rm -f lumen-recos-1'
cap network-rm-old 'docker network rm lumen_default'
cap up-after-old-removed 'docker compose up -d'
cap network-rm-not-found 'docker network rm lumen_default'

# 2. The stray removed first
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
cap up-move-clean 'docker compose up -d'

# 3. A partial move (named services), then the plain up that fixes it
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
cap up-move-partial 'docker compose up -d api worker'
cap network-ls-partial 'docker network ls'
docker exec lumen-web wget -qO- http://localhost/api/ >/dev/null 2>&1
sleep 1
cap web-wget-api 'docker exec lumen-web wget -qO- http://localhost/api/products'
cap web-logs-502 'docker logs lumen-web 2>&1 | tail -3'
cap up-after-partial 'docker compose up -d'

# 4. --force-recreate
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
cap up-move-force-recreate 'docker compose up -d --force-recreate'

# 5. --no-recreate
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
cap up-move-no-recreate 'docker compose up -d --no-recreate'

# 6. --force-recreate with the stray still attached
reset
name_it
cd "$W/lumen"
cap up-move-force-recreate-stray 'docker compose up -d --force-recreate'
cap ps-a-after-force-recreate-stray 'docker ps -a --format "{{.Names}} {{.Status}}"'

# 7. The clean move's aftermath: what a second plain up does, and what recovers it
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
cap ps-a-after-clean-move 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap inspect-db-network-mode 'docker inspect lumen-db --format "{{.HostConfig.NetworkMode}} / {{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.Aliases}}{{end}}"'
cap up-again-after-clean-move 'docker compose up -d'
cap up-force-recreate-recovers 'docker compose up -d --force-recreate'

# 8. After the failed move with the stray attached: a second plain up, then DNS from the API
reset
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
cap up-second-after-failed-move 'docker compose up -d'
cap inspect-api-after-second-up 'docker inspect lumen-api --format "{{.HostConfig.NetworkMode}} / {{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.Aliases}} {{end}}"'
cap getent-db-from-api 'docker exec lumen-api getent hosts db lumen-db'
cap network-inspect-old-after-second-up 'docker network inspect lumen_default --format "{{range .Containers}}{{.Name}} {{end}}"'

# 9. After the failed move with the stray attached: remove the stray, then --force-recreate
reset
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
docker rm -f lumen-recos-1 >/dev/null
cap up-force-recreate-after-failed-stray-removed 'docker compose up -d --force-recreate'
cap network-ls-after-recovery 'docker network ls --format "{{.Name}}"'
cap getent-db-after-recovery 'docker exec lumen-api getent hosts db'

# 10. The same, with a plain up instead of --force-recreate
reset
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
docker rm -f lumen-recos-1 >/dev/null
cap up-plain-after-failed-stray-removed 'docker compose up -d'
cap getent-db-after-plain 'docker exec lumen-api getent hosts db'

# 11. --force-recreate with the stray removed first, then DNS
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
docker compose up -d --force-recreate >/dev/null 2>&1
cap getent-db-after-force-recreate 'docker exec lumen-api getent hosts db'
cap ps-after-force-recreate 'docker ps -a --format "{{.Names}} {{.Status}}"'

# 12. A stopped stray: Compose's removal, then network rm
reset
docker stop lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
cap up-move-stray-stopped 'docker compose up -d'
cap network-rm-stray-stopped 'docker network rm lumen_default'

# 13. Recovery from the half-recreated state: the stray out, then --force-recreate
reset
name_it
cd "$W/lumen"
docker compose up -d --force-recreate >/dev/null 2>&1
docker rm -f lumen-recos-1 >/dev/null
cap up-force-recreate-from-half 'docker compose up -d --force-recreate'
cap ps-a-after-half-recovery 'docker ps -a --format "{{.Names}} {{.Status}}"'

# 14. docker start / compose restart after the old network was removed
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
cap docker-start-network-gone 'docker start lumen-db'
cap compose-restart-network-gone 'docker compose restart'

# 15. State D end to end, one run: --force-recreate with the stray attached, then its way out
reset
name_it
cd "$W/lumen"
cap d-up-force-recreate-stray 'docker compose up -d --force-recreate'
cap d-ps-a-half 'docker ps -a --format "{{.ID}} {{.Names}} {{.Status}}"'
docker rm -f lumen-recos-1 >/dev/null
cap d-up-force-recreate-after 'docker compose up -d --force-recreate'
cap d-ps-a-after 'docker ps -a --format "{{.ID}} {{.Names}} {{.Status}}"'
cap d-up-plain-after 'docker compose up -d'
cap d-ps-a-final 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap d-network-rm 'docker network rm lumen_default'
cap d-getent-db 'docker exec lumen-api getent hosts db'

# 16. migrations with a changed hash in the rename plan (states A and B)
reset
name_it
sed -i 's/command: "true"/command: ["true", "changed"]/' "$W/lumen/compose.yaml"
cd "$W/lumen"
cap mig-changed-state-a 'docker compose up -d'
cap mig-changed-ps-a 'docker ps -a --format "{{.Names}} {{.Status}}"'
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
sed -i 's/command: "true"/command: ["true", "changed"]/' "$W/lumen/compose.yaml"
cd "$W/lumen"
cap mig-changed-state-b 'docker compose up -d'

# 17. start/restart variants
reset
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
cap start-old-network-exists 'docker start lumen-db'
cap compose-start-old-network-exists 'docker compose start'
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
docker compose up -d >/dev/null 2>&1
cap compose-start-network-gone 'docker compose start'
cap docker-restart-network-gone 'docker restart lumen-db'

# 18. The usual deploy with --wait (the trap of M7.1's habit)
reset
docker rm -f lumen-recos-1 >/dev/null
name_it
cd "$W/lumen"
cap up-wait-api-worker 'docker compose up -d --wait api worker'

# 19. A plain up straight after state D (stray still attached), then with the stray out
reset
name_it
cd "$W/lumen"
docker compose up -d --force-recreate >/dev/null 2>&1
cap d-up-plain-straight 'docker compose up -d'
cap d-ps-a-plain-straight 'docker ps -a --format "{{.Names}} {{.Status}}"'
docker rm -f lumen-recos-1 >/dev/null
cap d-up-plain-stray-out 'docker compose up -d'
cap d-ps-a-plain-stray-out 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap d-getent-plain 'docker exec lumen-api getent hosts db'

# 20. --force-recreate from the temporary name: left Created, then running
reset
name_it
cd "$W/lumen"
docker compose up -d --force-recreate >/dev/null 2>&1
docker compose up -d >/dev/null 2>&1
docker rm -f lumen-recos-1 >/dev/null
cap tmp-ps-a-created 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap tmp-force-recreate-from-created 'docker compose up -d --force-recreate'
cap tmp-ps-a-after-created 'docker ps -a --format "{{.Names}} {{.Status}}"'
docker compose up -d >/dev/null 2>&1
cap tmp-ps-a-running 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap tmp-force-recreate-from-running 'docker compose up -d --force-recreate'
cap tmp-ps-a-after-running 'docker ps -a --format "{{.Names}} {{.Status}}"'

# 21. After state D: web's networks; a temporary-named container running; its ways out
reset
name_it
cd "$W/lumen"
docker compose up -d --force-recreate >/dev/null 2>&1
cap d2-ps-a-half 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap d2-inspect-web 'docker inspect lumen-web --format "{{.HostConfig.NetworkMode}} / {{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.Aliases}} {{end}}"'
cap d2-up-plain 'docker compose up -d'
cap d2-inspect-web-after 'docker inspect lumen-web --format "{{.HostConfig.NetworkMode}} / {{range \$k, \$v := .NetworkSettings.Networks}}{{\$k}} {{\$v.Aliases}} {{end}}"'
docker rm -f lumen-recos-1 >/dev/null
cap d2-up-plain-stray-out 'docker compose up -d'
cap d2-ps-a-tmp-running 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap d2-getent-web-from-api 'for c in $(docker ps --format "{{.Names}}" | grep lumen-api); do docker exec $c getent hosts web db; done'
TMP=$(docker ps -a --format "{{.Names}}" | grep "^[0-9a-f]\{12\}_" | head -1)
cap d2-rm-tmp "docker rm -f $TMP"
cap d2-up-after-rm-tmp 'docker compose up -d'
cap d2-ps-a-final 'docker ps -a --format "{{.Names}} {{.Status}}"'

# 22. A temporary-named container running, then --force-recreate
reset
name_it
cd "$W/lumen"
docker compose up -d --force-recreate >/dev/null 2>&1
docker compose up -d >/dev/null 2>&1
docker rm -f lumen-recos-1 >/dev/null
docker compose up -d >/dev/null 2>&1
cap d3-ps-a-tmp-running 'docker ps -a --format "{{.Names}} {{.Status}}"'
cap d3-force-recreate-tmp-running 'docker compose up -d --force-recreate'
cap d3-ps-a-after 'docker ps -a --format "{{.Names}} {{.Status}}"'

cd /
docker rm -f $(docker ps -aq) >/dev/null 2>&1
docker network prune -f >/dev/null 2>&1
