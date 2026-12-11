#!/bin/bash
# Act 9 captures (memory without limits), C9-xx. Runs ON prod-01 (a disposable Ubuntu 24.04 VM,
# no swap) as a sudo user in the docker group, with the Lumen stack in /srv/lumen (reference/
# compose.yaml without build: sections, plus the recos service; compose.orig.yaml is its copy).
# Several captures fill the machine's memory and trigger the OOM killer: NEVER run on a real host.
# Usage: ./capture-act9.sh C9-01 [C9-02 ...]   (or "all"). Outputs: ~/out/C9-xx.txt
set -u
OUT=~/out
TMP=$(mktemp -d)
mkdir -p "$OUT"
cd /srv/lumen || exit 1
ROOTPW=$(sed -n 's/^DB_ROOT_PASSWORD=//p' .env)

# cap <id> <command>: appends the command, stdout, stderr, exit code and duration to OUT/<id>.txt
cap() {
  local f="$OUT/$1.txt" t0 t1 rc
  t0=$(date +%s.%N)
  bash -c "$2" >"$TMP/o" 2>"$TMP/e"
  rc=$?
  t1=$(date +%s.%N)
  {
    echo "\$ $2"
    echo "--- stdout"
    cat "$TMP/o"
    echo "--- stderr"
    cat "$TMP/e"
    printf '[exit %s] [%.1f s]\n\n' "$rc" "$(echo "$t1 - $t0" | bc)"
  } >>"$f"
}
note() { printf '# %s\n' "$2" >>"$OUT/$1.txt"; }
start() { : >"$OUT/$1.txt"; echo "== $1"; }

avail() { awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo; }
grow() { docker exec lumen-recos wget -qO- "http://127.0.0.1:3001/grow?mb=$1" >/dev/null 2>&1; }
# grow recos until MemAvailable drops to $1 MB
grow_until() { while [ "$(avail)" -gt "$1" ]; do grow "${2:-100}" || break; done; }
recos_rss() { docker stats --no-stream --format '{{.MemUsage}}' lumen-recos; }
# fresh recos from the given compose file (default: compose.yaml), no leak, no limit unless the file says so
reset_recos() {
  docker update --restart no lumen-recos >/dev/null 2>&1
  docker rm -f lumen-recos >/dev/null 2>&1
  LEAK_MB_PER_SEC=${LEAK:-0} HANDLE_SIGTERM=${HSIG:-0} docker compose -f "${CF:-compose.yaml}" up -d recos >/dev/null 2>&1
  sleep 3
}
# the last kernel OOM block (from "invoked oom-killer" to "oom_reaper") in a dmesg-like file
# block ends at "Killed process" (plus the oom_reaper line when the kernel prints one)
cat >"$TMP/block.awk" <<'AWK'
/invoked oom-killer/ {b = ""; on = 1}
grab && /oom_reaper/ {last = last $0 "\n"; grab = 0; next}
{grab = 0}
on {b = b $0 "\n"}
on && /Killed process/ {last = b; on = 0; grab = 1}
END {printf "%s", last}
AWK
last_block() { awk -f "$TMP/block.awk" "$1"; }

c9_01() {
  start C9-01
  note C9-01 "idle (stack up, recos with no leak)"
  cap C9-01 'free'
  cap C9-01 'free -m'
  cap C9-01 'free -h'
  grow_until 600
  note C9-01 "recos grown (VM has 4 GB, not 8: ~2.3 GB instead of ~6 GB); recos MemUsage: $(recos_rss)"
  cap C9-01 'free'
  cap C9-01 'free -m'
  cap C9-01 'free -h'
  cap C9-01 "free -b | awk '/^Mem/{printf \"total-available=%d used=%d equal=%s\\n\", \$2-\$7, \$3, (\$2-\$7==\$3)?\"yes\":\"no\"}'"
  cap C9-01 "awk '/MemTotal|MemFree|MemAvailable|^Buffers|^Cached|SReclaimable|Shmem:/' /proc/meminfo"
  cap C9-01 'free -V'
  reset_recos
}

c9_02() {
  start C9-02
  LEAK=25 reset_recos
  note C9-02 "recos recreated with LEAK_MB_PER_SEC=25 (no limit)"
  sleep 20
  cap C9-02 'docker stats --no-stream'
  sleep 30
  cap C9-02 'docker stats --no-stream'
  cap C9-02 'docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}"'
  reset_recos
}

# C9-03 (global OOM) + C9-04 (inspect) + C9-05 (events) + C9-18 (journal without -k)
c9_03() {
  start C9-03; start C9-04; start C9-05; start C9-18-global
  local try victim invoker since
  for try in 1 2 3 4 5 6; do
    reset_recos
    docker exec lumen-db mysql -uroot -p"$ROOTPW" -e "SET GLOBAL max_allowed_packet=1073741824" 2>/dev/null
    since=$(date '+%Y-%m-%d %H:%M:%S')
    (timeout 200 docker events --filter event=oom >"$TMP/events" 2>&1) &
    # no polling (it allocates and becomes the invoker): inspect runs when the "die" event arrives,
    # and again 1 s later, after the restart policy
    (timeout 200 docker events --filter container=lumen-recos --filter event=die --format '{{.Time}}' |
      while read -r _; do
        for _ in 1 2; do docker inspect -f '{{.State.Status}} OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}} RestartCount={{.RestartCount}} FinishedAt={{.State.FinishedAt}} StartedAt={{.State.StartedAt}}' lumen-recos; sleep 1; done
      done >"$TMP/insp" 2>&1) &
    local wpid=$!
    SECONDS=0
    # MySQL connection threads wait 90 s, then each allocates 350 MB at once, when recos has
    # already taken the memory: so the allocation that runs out is MySQL's ("connection")
    for _ in 1 2 3 4; do
      docker exec lumen-db mysql -uroot -p"$ROOTPW" -e "DO SLEEP(90); SET @a=REPEAT('a',350000000); SELECT LENGTH(@a); DO SLEEP(10);" >/dev/null 2>&1 &
    done
    sleep 2
    grow_until 1300 200
    grow_until 900 50
    echo "try $try: recos $(recos_rss), available $(avail) MB, $SECONDS s"
    sleep 105
    wait 2>/dev/null
    kill $wpid 2>/dev/null
    sudo dmesg >"$TMP/dmesg"
    invoker=$(last_block "$TMP/dmesg" | sed -n 's/.*\] \(.*\) invoked oom-killer.*/\1/p' | head -1)
    victim=$(last_block "$TMP/dmesg" | sed -n 's/.*Killed process [0-9]* (\([^)]*\)).*/\1/p' | head -1)
    note C9-03 "try $try: invoker=$invoker victim=$victim"
    [ "$victim" = node ] && [ "$invoker" = connection ] && break
  done
  note C9-03 "since=$since"
  cap C9-03 "sudo journalctl -k --since '$since' --no-pager"
  cap C9-03 "sudo dmesg -T | awk -f $TMP/block.awk"
  cap C9-03 "sudo dmesg | awk -f $TMP/block.awk"
  # C9-04: the polling log around the kill, then inspect after the restart
  note C9-04 "docker inspect run as soon as the 'die' event arrived, then 1 s later:"
  {
    echo "\$ docker inspect -f '{{.State.Status}} OOMKilled=… ExitCode=… RestartCount=… FinishedAt=… StartedAt=…' lumen-recos   (on the die event, then +1 s)"
    cat "$TMP/insp"
    echo
  } >>"$OUT/C9-04.txt"
  cap C9-04 "docker inspect -f 'OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}} RestartCount={{.RestartCount}} FinishedAt={{.State.FinishedAt}} StartedAt={{.State.StartedAt}} Status={{.State.Status}}' lumen-recos"
  cap C9-04 "docker inspect --format '{{json .State}}' lumen-recos"
  { echo '$ docker events --filter event=oom   (running during the kill)'; cat "$TMP/events"; echo; } >>"$OUT/C9-05.txt"
  cap C9-18-global "sudo journalctl --since '$since' --no-pager | grep -v ' kernel: ' | head -60"
  cap C9-18-global "sudo journalctl --since '$since' --no-pager | grep -i oom"
  cap C9-18-global "sudo journalctl | grep -i oom | grep -v ' kernel: ' | tail -20"
  reset_recos
}

c9_06() {
  start C9-06
  reset_recos
  grow 700
  note C9-06 "unlimited recos grown to: $(recos_rss)"
  local since; since=$(date '+%Y-%m-%d %H:%M:%S')
  cap C9-06 'docker update --memory 512m --memory-swap 512m lumen-recos'
  cap C9-06 "docker inspect -f 'Status={{.State.Status}} OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}} RestartCount={{.RestartCount}} Memory={{.HostConfig.Memory}} MemorySwap={{.HostConfig.MemorySwap}}' lumen-recos"
  sleep 3
  cap C9-06 "docker inspect -f 'Status={{.State.Status}} OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}} RestartCount={{.RestartCount}} Memory={{.HostConfig.Memory}} MemorySwap={{.HostConfig.MemorySwap}}' lumen-recos"
  cap C9-06 'docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}" lumen-recos'
  cap C9-06 "sudo journalctl -k --since '$since' --no-pager"
  reset_recos
  note C9-06 "fresh unlimited recos, -m alone:"
  cap C9-06 'docker update -m 512m lumen-recos'
  cap C9-06 "docker inspect -f 'Memory={{.HostConfig.Memory}} MemorySwap={{.HostConfig.MemorySwap}}' lumen-recos"
  reset_recos
}

c9_07() {
  start C9-07
  local c
  for c in 'id' 'dmesg' 'journalctl -k' 'journalctl' 'cat /var/log/kern.log' 'grep oom /var/log/kern.log' 'tail /var/log/kern.log' 'ls -l /var/log/kern.log'; do
    cap C9-07 "sudo -u dev -H bash -c 'cd ~; $c' | head -20"
  done
  note C9-07 "pipelines above end in 'head -20' only to cut long output; exit codes of the dev command alone:"
  for c in 'dmesg' 'journalctl -k' 'journalctl' 'cat /var/log/kern.log' 'grep oom /var/log/kern.log' 'tail /var/log/kern.log'; do
    cap C9-07 "sudo -u dev -H bash -c 'cd ~; $c >/dev/null'"
  done
  cap C9-07 'sudo grep -m2 " kernel: " /var/log/kern.log'
}

c9_09() {
  start C9-09
  cap C9-09 "docker run --rm -m 256m node:20-alpine node -e 'console.log(v8.getHeapStatistics().heap_size_limit)'"
  cap C9-09 "docker run --rm -m 512m node:20-alpine node -e 'console.log(v8.getHeapStatistics().heap_size_limit)'"
  cap C9-09 "docker run --rm node:20-alpine node -e 'console.log(v8.getHeapStatistics().heap_size_limit)'"
  cap C9-09 "docker run --rm node:20-alpine node --version"
}

c9_10() {
  start C9-10
  # limits file: mem_limit on every service
  awk '{print} /container_name: lumen-(web|api|recos|redis|db)$/{n=$2; l=(n=="lumen-db")?"1g":(n=="lumen-web")?"128m":(n=="lumen-redis")?"128m":"512m"; print "    mem_limit: " l}' compose.orig.yaml >compose.limits.yaml
  cap C9-10 'diff compose.orig.yaml compose.limits.yaml'
  local probe
  probe() { # curl every 0.1 s, print the failure window
    (end=$((SECONDS + 60)); while [ $SECONDS -lt $end ]; do
      if curl -s -o /dev/null -m 1 http://localhost/; then echo "$(date +%s.%N) ok"; else echo "$(date +%s.%N) FAIL"; fi; sleep 0.1
    done) >"$TMP/probe" &
    PROBE=$!
  }
  summarize_probe() {
    awk '{t=$1; s=$2} s=="FAIL"&&!f{f=t} s=="FAIL"{l=t; n++} END{if(n) printf "curl http://localhost/ failed %d times, first %.1f s, last %.1f s after start: window %.1f s\n", n, f-T0, l-T0, l-f+0.1; else print "curl never failed"}' T0="$1" "$TMP/probe"
  }
  docker compose -f compose.orig.yaml up -d >/dev/null 2>&1
  sleep 5
  note C9-10 "(a) limits file, --no-deps; curl probe every 0.1 s"
  local t0; t0=$(date +%s.%N); probe; sleep 1
  cp compose.limits.yaml compose.yaml
  cap C9-10 'docker compose up -d --no-deps web api worker recos'
  sleep 20; kill $PROBE 2>/dev/null; wait 2>/dev/null
  note C9-10 "$(summarize_probe "$t0") (probe started 1 s before the command)"
  cap C9-10 'docker compose ps --format "table {{.Name}}\t{{.Status}}"'
  note C9-10 "(b) back to the original file (no limits), then the limits file WITHOUT --no-deps"
  cp compose.orig.yaml compose.yaml
  docker compose up -d --force-recreate >/dev/null 2>&1; sleep 10
  cp compose.limits.yaml compose.yaml
  cap C9-10 'docker compose up -d web api worker recos'
  cap C9-10 'docker compose ps --format "table {{.Name}}\t{{.Status}}"'
  note C9-10 "(c) original file again, then a plain up -d with the limits file"
  cp compose.orig.yaml compose.yaml
  docker compose up -d --force-recreate >/dev/null 2>&1; sleep 10
  cp compose.limits.yaml compose.yaml
  cap C9-10 'docker compose up -d'
  cap C9-10 'docker compose ps --format "table {{.Name}}\t{{.Status}}"'
  note C9-10 "(d) plain up -d again, nothing changed"
  cap C9-10 'docker compose up -d'
  cp compose.orig.yaml compose.yaml
  docker compose up -d --force-recreate >/dev/null 2>&1
}

c9_11() {
  start C9-11
  local since; since=$(date '+%Y-%m-%d %H:%M:%S'); sleep 1
  docker compose up -d --force-recreate recos >/dev/null 2>&1; sleep 2
  cap C9-11 "sudo journalctl -k --since '$since' --no-pager"
  cap C9-11 'docker network ls --filter name=lumen'
}

c9_12() {
  start C9-12
  docker compose stop recos worker >/dev/null 2>&1
  cat >"$TMP/buf.js" <<'EOF'
const m = new Map();
for (let i = 0; i < 2300; i++) {
  const b = Buffer.allocUnsafe(1048576); b.fill(i & 255); m.set('k' + i, b);
  if (i % 500 === 0 || i === 2299) {
    const u = process.memoryUsage();
    console.log(i + 1, 'MB', JSON.stringify(Object.fromEntries(Object.entries(u).map(([k, v]) => [k, Math.round(v / 1048576) + ' MB']))));
  }
}
console.log(process.memoryUsage());
EOF
  note C9-12 "Buffer cache past 2 GB, no memory limit:"
  cap C9-12 "docker run --rm -v $TMP/buf.js:/buf.js:ro node:20-alpine node /buf.js"
  note C9-12 "pure heap leak with -m 256m, node as PID 1:"
  cap C9-12 "docker run --name heapleak -m 256m node:20-alpine node -e 'const a=[]; for(;;) a.push(new Array(1e6).fill(1))'"
  cap C9-12 "docker inspect -f 'ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}' heapleak"
  docker rm -f heapleak >/dev/null 2>&1
  note C9-12 "same leak with -m 512m (V8's heap limit, ~259 MB, is now below the container's limit):"
  cap C9-12 "docker run --name heapleak -m 512m node:20-alpine node -e 'const a=[]; for(;;) a.push(new Array(1e6).fill(1))'"
  cap C9-12 "docker inspect -f 'ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}' heapleak"
  docker rm -f heapleak >/dev/null 2>&1
  docker compose up -d >/dev/null 2>&1
}

c9_13() {
  start C9-13
  cap C9-13 'sudo journalctl -k | head -3'
  cap C9-13 'sudo journalctl -k --no-pager | head -3'
  cap C9-13 'sudo journalctl -k --grep OOM --no-pager | tail -8'
  cap C9-13 'sudo journalctl -k --grep oom --no-pager | tail -8'
  cap C9-13 'sudo journalctl -k --grep OOM --no-pager | wc -l'
  cap C9-13 'sudo journalctl -k --grep oom --no-pager | wc -l'
  cap C9-13 'sudo journalctl -k --grep Oom --no-pager | wc -l'
  cap C9-13 'sudo journalctl -k --grep oom --case-sensitive=true --no-pager | wc -l'
  cap C9-13 'sudo journalctl -k | cat | head -3'
}

# C9-14 (cgroup OOM) + C9-16 (client error while recos is in a policy restart) + C9-18 (scope line)
c9_14() {
  start C9-14; start C9-16; start C9-18-cgroup
  awk '{print} /container_name: lumen-recos$/{print "    mem_limit: 512m"}' compose.orig.yaml >compose.recos512.yaml
  cp compose.recos512.yaml compose.yaml
  local since; since=$(date '+%Y-%m-%d %H:%M:%S')
  LEAK=40 reset_recos
  cap C9-14 "docker inspect -f 'Memory={{.HostConfig.Memory}} MemorySwap={{.HostConfig.MemorySwap}}' lumen-recos"
  # the api (Node) calls recos every 0.2 s while it dies and comes back
  docker exec -d lumen-api sh -c 'node -e "
    const http = require(\"node:http\");
    const go = () => http.get(\"http://recos:3001/health\", (r) => { r.resume(); console.log(new Date().toISOString(), \"recos\", r.statusCode); })
      .on(\"error\", (e) => console.error(new Date().toISOString(), \"Error:\", e.message, \"code=\" + e.code));
    setInterval(go, 200); setTimeout(() => process.exit(0), 150000);" >/tmp/calls.log 2>&1'
  sleep 140
  cap C9-14 "sudo journalctl -k --since '$since' --no-pager | awk '/invoked oom-killer/{n++} n==1'"
  cap C9-14 "docker inspect -f 'OOMKilled={{.State.OOMKilled}} ExitCode={{.State.ExitCode}} RestartCount={{.RestartCount}} Status={{.State.Status}}' lumen-recos"
  cap C9-16 "docker exec lumen-api sh -c 'grep -v \" recos 200\" /tmp/calls.log | head -40'"
  cap C9-16 "docker exec lumen-api sh -c 'sed -E \"s/^[^ ]+ //\" /tmp/calls.log | sort | uniq -c'"
  cap C9-18-cgroup "sudo journalctl --since '$since' --no-pager | grep -v ' kernel: ' | grep -iE 'oom|scope' | head -20"
  cp compose.orig.yaml compose.yaml
  reset_recos
}

c9_15() {
  start C9-15
  cap C9-15 'docker image ls lumen-recos'
  cap C9-15 'RECOS_TAG=f2d7a60 docker compose up -d'
  cap C9-15 'RECOS_TAG=f2d7a60 docker compose up -d recos'
  docker compose up -d >/dev/null 2>&1
}

c9_17() {
  start C9-17
  local h
  for h in 0 1; do
    HSIG=$h reset_recos
    note C9-17 "HANDLE_SIGTERM=$h ($([ $h = 1 ] && echo "with process.on('SIGTERM', () => process.exit(0))" || echo 'no handler'))"
    cap C9-17 'docker stop lumen-recos'
    cap C9-17 "docker inspect -f 'ExitCode={{.State.ExitCode}} Status={{.State.Status}}' lumen-recos"
    docker start lumen-recos >/dev/null; sleep 2
    cap C9-17 "HANDLE_SIGTERM=$h docker compose up -d --force-recreate recos"
    cap C9-17 "docker compose ps -a --format '{{.Name}} {{.Status}}' recos"
  done
  reset_recos
}

ids=("$@"); [ "${1:-}" = all ] && ids=(C9-01 C9-02 C9-03 C9-06 C9-07 C9-09 C9-10 C9-11 C9-12 C9-13 C9-14 C9-15 C9-17)
for id in "${ids[@]}"; do "c9_${id#C9-}"; done
rm -rf "$TMP"
