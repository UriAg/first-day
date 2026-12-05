#!/usr/bin/env bash
# Runs the script's situations against the real reference stack and saves each command's
# output in outputs/<NN>-<name>.txt ("$ command", output, "[exit N]").
# Usage: ./capture.sh   (needs Docker with Compose v2+; uses host port 80)
set -u
# Git Bash on Windows rewrites arguments that look like paths (/nope -> C:/Program Files/Git/nope).
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
OUT=outputs
mkdir -p "$OUT"
n=0

cap() { # cap <name> <command...>
  local name=$1
  shift
  n=$((n + 1))
  local file
  file=$(printf '%s/%02d-%s.txt' "$OUT" "$n" "$name")
  {
    echo "\$ $*"
    bash -c "$*" 2>&1
    echo "[exit $?]"
  } >"$file"
  echo "captured $file"
}

wait_healthy() {
  for _ in $(seq 1 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' lumen-api 2>/dev/null)" = healthy ] && return
    sleep 2
  done
}

cp .env.example .env
docker compose down -v --remove-orphans >/dev/null 2>&1

# --- Setup: two versions of each image; prod runs 4f2a91c, 9c1d2e0 stays unused ---
TAG=9c1d2e0 docker compose build >/dev/null
TAG=4f2a91c docker compose build >/dev/null
docker tag lumen-api:4f2a91c lumen-api:latest
docker tag lumen-web:4f2a91c lumen-web:latest
docker compose up -d >/dev/null 2>&1
wait_healthy
curl -s localhost/api/products >/dev/null
curl -s localhost/ >/dev/null

cap versions "docker version --format '{{.Server.Version}} / {{.Client.Version}}'; docker compose version"

# --- Act 1: read ---
cap ps "docker ps"
cap ps-a "docker ps -a"
cap ps-filter-exited "docker ps -a --filter status=exited"
cap images "docker images"
cap inspect-api "docker inspect lumen-api"
cap inspect-image-tag "docker inspect -f '{{.Config.Image}}' lumen-api"
cap inspect-restart "docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api lumen-migrations"
cap inspect-health "docker inspect -f '{{.State.Health.Status}}' lumen-api lumen-redis"
cap inspect-labels "docker inspect -f '{{json .Config.Labels}}' lumen-api"
cap inspect-memory "docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker"
cap inspect-unknown-field "docker inspect -f '{{.Nope}}' lumen-api"
cap logs-tail "docker logs --tail 3 lumen-api"
cap logs-migrations "docker logs lumen-migrations"
cap logs-no-args "docker logs"
cap ps-extra-arg "docker ps x"
cap inspect-no-args "docker inspect"
cap exec-printenv "docker exec lumen-api printenv DB_HOST"
cap exec-sh-no-it "docker exec lumen-api sh"
cap exec-curl-health "docker exec lumen-api curl -s localhost:3000/health"
cap exec-missing-binary "docker exec lumen-api bash"
cap exec-missing-path "docker exec lumen-api /nope"
cap redis-version "docker exec lumen-redis redis-server --version"
cap mysql-version "docker exec lumen-db mysql --version"
cap compose-ps "docker compose ps"
cap compose-ps-a "docker compose ps -a"
cap compose-ls "docker compose ls"
cap compose-ls-arg "docker compose ls x"
cap compose-config "docker compose config"
cap compose-logs "docker compose logs --tail 2 api redis"
cap compose-exec-stopped "docker compose exec migrations ls"
cap compose-exec-args "docker compose exec api"
cap compose-no-file "cd /tmp && docker compose ps"
cap compose-unknown-service "docker compose logs nope"

# --- Act 2: a variable changes in .env ---
cap checkout-ok "curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost/api/checkout"
sed -i 's/^PAYMENT_API_KEY=.*/PAYMENT_API_KEY=/' .env
cap up-d-key-removed "docker compose up -d"
cap checkout-500 "curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost/api/checkout"
cap logs-checkout-error "docker logs --tail 2 lumen-api"
sed -i 's/^PAYMENT_API_KEY=.*/PAYMENT_API_KEY=demo-pay-new-4e5f/' .env
cap restart-keeps-env "docker restart lumen-api && docker exec lumen-api printenv PAYMENT_API_KEY"
cap up-d-recreates-api "docker compose up -d"
cap env-after-up "docker exec lumen-api printenv PAYMENT_API_KEY"
cap up-d-nothing-changed "docker compose up -d"
cap up-d-force-recreate "docker compose up -d --force-recreate api"
cap stop "docker stop lumen-worker"
cap start "docker start lumen-worker"
cap rm-running "docker rm lumen-migrations-x; docker rm lumen-api"
cap compose-down-help "docker compose down --help | head -5"

# --- Act 3: memory, restart loop, port conflict ---
# More than memory + swap: with only mem_limit, Docker allows as much swap again (512 MiB).
echo 'BATCH_MB=800' >>.env
cap up-d-worker-batch "docker compose up -d worker"
# The restart loop moves fast: wait for "restarting" inside the captured command itself.
wait_restarting() {
  for _ in $(seq 1 600); do
    read -r status count < <(docker inspect -f '{{.State.Status}} {{.RestartCount}}' lumen-worker)
    [ "$status" = restarting ] && [ "$count" -ge 2 ] && return
    sleep 0.2
  done
}
export -f wait_restarting
cap ps-worker-restarting "wait_restarting; docker ps -a --filter name=lumen-worker; docker inspect -f '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}} {{.RestartCount}}' lumen-worker"
cap logs-worker-oom "docker logs --tail 3 lumen-worker"
cap stats "docker stats --no-stream"
cap update-restart "docker update --restart no lumen-worker"
sleep 15
cap ps-worker-stopped "docker ps -a --filter name=lumen-worker"
cap run-port-taken "docker run -d --name lumen-maintenance -p 80:80 nginx:1.27-alpine"
cap ps-created "docker ps -a --filter name=lumen-maintenance"
cap run-unknown-tag "docker run -d nginx:9.99-nope"

# --- Clean up ---
docker rm -f lumen-maintenance >/dev/null 2>&1
docker compose down -v >/dev/null 2>&1
cp .env.example .env

# The repo is public: the capturing machine's paths become the world's /srv/lumen.
HERE_FS=$(pwd -W 2>/dev/null || pwd) # C:/Users/... on Windows, the same as pwd elsewhere
HERE_BS=${HERE_FS//\//\\}              # C:\Users\..., as Compose prints it on Windows
HERE_JSON=${HERE_BS//\\/\\\\}           # C:\\Users\\..., inside inspect's JSON
HERE_POSIX=$(pwd)
export HERE_FS HERE_BS HERE_JSON HERE_POSIX
perl -pi -e '
  for my $p (@ENV{qw(HERE_JSON HERE_BS HERE_FS HERE_POSIX)}) { s/\Q$p\E/\/srv\/lumen/g }
  s{/srv/lumen((?:\\{1,2}[\w.-]+)+)}{my $r = $1; $r =~ s/\\+/\//g; "/srv/lumen$r"}ge;
' "$OUT"/[0-9]*.txt
echo "done: $n outputs in $OUT/"
