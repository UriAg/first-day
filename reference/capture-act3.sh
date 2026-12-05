#!/usr/bin/env bash
# Act 3 extras the technical verifier asked for: the restart loop's backoff, inspect/ps/stats in the
# Restarting wait, update/stop/kill/compose on a restarting worker, update -m, the 512m recreation,
# the standalone nginx (pull, name conflict, port taken, welcome page), redis-cli llen and -p 8080:8080.
# Usage: ./capture-act3.sh   (after ./capture.sh built the images; uses host ports 80 and 8080)
# prod-01 has no swap: the loop's worker gets --memory-swap equal to its limit (256m), so it dies
# about 8 s after each start, like the world's short runs (under the 10 s that reset the backoff).
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
OUT=outputs
n=0
cap() { # cap <name> <command...>
  local name=$1
  shift
  n=$((n + 1))
  local file
  file=$(printf '%s/act3-%02d-%s.txt' "$OUT" "$n" "$name")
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
# wait_state <status> <min RestartCount>: polls until the worker is in that state.
wait_state() {
  for _ in $(seq 1 3000); do
    read -r s c < <(docker inspect -f '{{.State.Status}} {{.RestartCount}}' lumen-worker)
    [ "$s" = "$1" ] && [ "$c" -ge "$2" ] && return 0
    sleep 0.1
  done
  return 1
}
# watch_worker <seconds> <format>: prints the format's value each time it changes, with the time.
watch_worker() {
  local last='' t0
  t0=$(date +%s)
  while [ $(($(date +%s) - t0)) -lt "$1" ]; do
    line=$(docker inspect -f "$2" lumen-worker 2>&1)
    [ "$line" != "$last" ] && echo "$(date +%T.%3N) $line" && last=$line
    sleep 0.2
  done
}
# watch_ps <seconds>: docker ps -a for the worker, printed when its STATUS column changes kind.
watch_ps() {
  local last='' t0
  t0=$(date +%s)
  while [ $(($(date +%s) - t0)) -lt "$1" ]; do
    line=$(docker ps -a --filter name=lumen-worker --format '{{.Status}}' | sed -E 's/[0-9]+ seconds?|Less than a second|About a minute|[0-9]+ minutes?/T/')
    [ "$line" != "$last" ] && echo "$(date +%T.%3N) $(docker ps -a --filter name=lumen-worker --format '{{.ID}} {{.Status}}')" && last=$line
    sleep 1
  done
}
# waits: from watch_worker lines "time count status StartedAt FinishedAt". RestartCount goes up when
# the container enters Restarting, so a "running" line holds the start of run N (StartedAt) and the
# death of run N-1 (FinishedAt): the wait is their difference, the run is FinishedAt - previous StartedAt.
waits() {
  awk '/^[0-9][0-9]:/ && $3 == "running" { s[$2] = $4; f[$2] = $5 } END { for (c in s) print c, s[c], f[c] }' "$1" |
    sort -n | while read -r c s f; do
    echo "$c $(date -d "$s" +%s.%N) $(date -d "$f" +%s.%N)"
  done | awk 'NR > 1 { printf "restart %d: waited %.2f s (after a %.2f s run)\n", $1, $2 - $3, $3 - ps }
              { ps = $2 }'
}
start_loop() { # a fresh worker in the OOM loop, without swap
  docker compose up -d --force-recreate worker >/dev/null 2>&1
  docker update --memory-swap 256m lumen-worker >/dev/null
}
export -f wait_state watch_worker watch_ps
F='{{.RestartCount}} {{.State.Status}} {{.State.StartedAt}} {{.State.FinishedAt}}'
S='{{.State.OOMKilled}} {{.State.ExitCode}} {{.State.Status}} {{.State.Restarting}}'
export F S
restore() { sed -i 's/mem_limit: 512m/mem_limit: 256m/' compose.yaml; }
trap restore EXIT

cp .env.example .env
docker rm -f status >/dev/null 2>&1
docker compose down -v --remove-orphans >/dev/null 2>&1
docker compose up -d >/dev/null 2>&1
wait_healthy
echo 'BATCH_MB=800' >>.env
start_loop

# --- 1. Backoff: 200 s of the loop, then the waits computed from StartedAt/FinishedAt ---
cap backoff-watch "watch_worker 200 \"\$F\""
n=$((n + 1))
waits "$OUT/act3-01-backoff-watch.txt" >"$(printf '%s/act3-%02d-backoff-waits.txt' "$OUT" "$n")"
echo "captured waits"

# --- 2, 3, 6, 7. In the Restarting wait (now about 60 s long) ---
cap inspect-restarting "wait_state restarting 1; docker inspect -f \"\$S\" lumen-worker; docker inspect -f \"\$F\" lumen-worker"
cap ps-restarting "docker ps; docker ps -a --filter name=lumen-worker"
cap stats-all-restarting "docker inspect -f '{{.State.Status}}' lumen-worker; docker stats --no-stream; docker inspect -f '{{.State.Status}}' lumen-worker"
cap stats-worker-restarting "docker inspect -f '{{.State.Status}}' lumen-worker; docker stats --no-stream lumen-worker; docker inspect -f '{{.State.Status}}' lumen-worker"
cap compose-up-d-worker-restarting "docker inspect -f '{{.State.Status}} {{.RestartCount}} {{.Id}}' lumen-worker; docker compose up -d worker; docker inspect -f '{{.State.Status}} {{.RestartCount}} {{.Id}}' lumen-worker"
# --- 2, 3. While it is up ---
cap inspect-up "wait_state running 1; docker inspect -f \"\$S\" lumen-worker; docker inspect -f \"\$F\" lumen-worker"
cap ps-up "docker ps; docker ps -a --filter name=lumen-worker"

# --- 4. update --restart no in the Restarting wait: does the scheduled restart still happen? ---
cap update-restart-no-while-restarting "wait_state restarting 1; docker inspect -f \"\$F\" lumen-worker; date +%T.%3N; docker update --restart no lumen-worker; watch_worker 80 \"\$F {{.HostConfig.RestartPolicy.Name}}\""
cap ps-a-after-update-no "docker ps -a --filter name=lumen-worker; docker inspect -f \"\$S {{.RestartCount}}\" lumen-worker"

# --- 1b. Reset: a run of 10 s or more brings the wait back to 100 ms ---
start_loop
wait_state running 6
docker update --memory-swap 512m lumen-worker >/dev/null # this run lasts about 16 s
cap backoff-reset-watch "echo '(memory-swap 512m on the running worker at restart 6: that run lasts ~16 s)'; watch_worker 45 \"\$F\""
n=$((n + 1))
waits "$OUT/$(printf 'act3-%02d' $((n - 1)))-backoff-reset-watch.txt" >"$(printf '%s/act3-%02d-backoff-reset-waits.txt' "$OUT" "$n")"
echo "captured reset waits"

# --- 5. stop and kill on a Restarting container ---
start_loop
cap stop-while-restarting "wait_state restarting 6; docker inspect -f \"\$F\" lumen-worker; time docker stop lumen-worker; echo \"stop-exit=\$?\"; docker inspect -f \"\$S \$F\" lumen-worker; docker ps -a --filter name=lumen-worker; echo '--- 30 s later'; sleep 30; docker inspect -f \"\$S \$F\" lumen-worker; docker ps -a --filter name=lumen-worker"
start_loop
cap kill-while-restarting "wait_state restarting 6; docker inspect -f \"\$F\" lumen-worker; time docker kill lumen-worker; echo \"kill-exit=\$?\"; docker inspect -f \"\$S \$F\" lumen-worker; docker ps -a --filter name=lumen-worker; echo '--- 30 s later'; sleep 30; docker inspect -f \"\$S \$F\" lumen-worker; docker ps -a --filter name=lumen-worker"
# --- 7. compose stop on a Restarting container ---
start_loop
cap compose-stop-while-restarting "wait_state restarting 6; docker inspect -f \"\$F\" lumen-worker; docker compose stop worker; echo \"stop-exit=\$?\"; docker inspect -f \"\$S \$F\" lumen-worker; docker ps -a --filter name=lumen-worker; echo '--- 30 s later'; sleep 30; docker ps -a --filter name=lumen-worker"

# --- 8. update -m with compose's MemorySwap (512 MiB) ---
docker compose up -d --force-recreate worker >/dev/null 2>&1
cap update-memory "docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker; docker update -m 1g lumen-worker; echo \"exit=\$?\"; docker update -m 512m lumen-worker; echo \"exit=\$?\"; docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker; docker update -m 1g lumen-worker; echo \"exit=\$?\""
cap update-no-flags "docker update lumen-worker"

# --- 9. mem_limit 512m in compose.yaml: up -d worker, plain and in a terminal ---
start_loop
sed -i 's/mem_limit: 256m/mem_limit: 512m/' compose.yaml
cap up-d-worker-mem-512 "docker inspect -f '{{.State.Status}}' lumen-worker; docker compose up -d worker; docker inspect -f '{{.State.Status}} {{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker"
restore
start_loop
wait_state restarting 2
sed -i 's/mem_limit: 256m/mem_limit: 512m/' compose.yaml
n=$((n + 1))
tty=$(printf '%s/act3-%02d-tty-up-d-worker-mem-512.txt' "$OUT" "$n")
{
  echo "\$ docker compose up -d worker   (in a terminal, 80 columns, worker $(docker inspect -f '{{.State.Status}}' lumen-worker))"
  docker run --rm -t -e COLUMNS=80 -v "$(pwd -W 2>/dev/null || pwd)":/srv/lumen -w /srv/lumen \
    -v /var/run/docker.sock:/var/run/docker.sock docker:cli docker compose up -d worker
} >"$tty" 2>&1
echo "captured $tty"
restore

# --- 10. A standalone nginx: pull, port taken, name conflict, start, welcome page, logs ---
docker rmi nginx:latest >/dev/null 2>&1
cap run-status-port-80 "docker run -d --name status -p 80:80 nginx"
cap ps-a-status "docker ps -a --filter name=status"
cap run-status-name-conflict "docker run -d --name status -p 8080:80 nginx"
cap start-status-port-taken "docker start status"
cap rm-status "docker rm status"
cap run-status-8080 "docker run -d --name status -p 8080:80 nginx"
sleep 2
cap curl-status "curl -s -i http://localhost:8080/"
cap curl-status-favicon "curl -s -i http://localhost:8080/favicon.ico | head -1"
cap logs-status "docker logs status"
cap rm-f-status "docker rm -f status"

# --- 11. redis-cli llen with and without a terminal ---
docker exec lumen-redis redis-cli rpush queue:emails a b c >/dev/null
cap redis-llen-no-tty "docker exec lumen-redis redis-cli llen queue:emails"
cap redis-llen-tty "docker exec -t lumen-redis redis-cli llen queue:emails"

# --- 12. -p 8080:8080 where nginx listens on 80 ---
docker run -d --name status -p 8080:8080 nginx >/dev/null
sleep 2
cap curl-wrong-container-port "curl -sS http://localhost:8080/; echo curl-exit=\$?"
cap curl-wrong-container-port-in-vm "docker run --rm --network host lumen-api:4f2a91c curl -sS http://localhost:8080/; echo curl-exit=\$?"
docker rm -f status >/dev/null 2>&1

# --- Clean up: stack down, images kept, port 80 free ---
docker compose down -v >/dev/null 2>&1
cp .env.example .env
HERE_FS=$(pwd -W 2>/dev/null || pwd) # C:/Users/... on Windows, the same as pwd elsewhere
HERE_BS=${HERE_FS//\//\\}              # C:\Users\..., as Compose prints it on Windows
HERE_JSON=${HERE_BS//\\/\\\\}           # C:\\Users\\..., inside inspect's JSON
HERE_POSIX=$(pwd)
HOST_NAME=$(hostname)
export HERE_FS HERE_BS HERE_JSON HERE_POSIX HOST_NAME
perl -pi -e '
  for my $p (@ENV{qw(HERE_JSON HERE_BS HERE_FS HERE_POSIX)}) { s/\Q$p\E/\/srv\/lumen/g }
  s{/srv/lumen((?:\\{1,2}[\w.-]+)+)}{my $r = $1; $r =~ s/\\+/\//g; "/srv/lumen$r"}ge;
  s/\Q$ENV{HOST_NAME}\E/prod-01/g;
' "$OUT"/act3-*.txt
echo "done: $n outputs"
