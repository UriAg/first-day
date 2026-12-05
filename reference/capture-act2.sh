#!/usr/bin/env bash
# Act 2 extras the technical verifier asked for (iteration 6): IP after a recreation through
# nginx with Docker's resolver, compose restart, up -d <service>, up -d after rm -f.
# Usage: ./capture-act2.sh   (after ./capture.sh built the images; uses host port 80)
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
  file=$(printf '%s/act2-%02d-%s.txt' "$OUT" "$n" "$name")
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
ip='docker inspect -f "{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}"'

cp .env.example .env
docker compose down -v --remove-orphans >/dev/null 2>&1
docker compose build web >/dev/null 2>&1
docker compose up -d >/dev/null 2>&1
wait_healthy
sleep 5 # lumen-migrations exits and frees its address

cap ips-before "$ip \$(docker ps -aq)"
sed -i 's/^PAYMENT_API_KEY=.*/PAYMENT_API_KEY=demo-pay-new-4e5f/' .env
cap up-d-recreates-api "docker compose up -d"
cap ips-after "$ip \$(docker ps -aq)"
cap checkout-through-resolver "for i in 1 2 3; do curl -s -o /dev/null -w '%{http_code}\n' -X POST localhost/api/checkout; sleep 2; done"
cap compose-restart-api "docker compose restart api"
cap restart-count "docker inspect -f '{{.RestartCount}} {{.State.Health.Status}}' lumen-api"
cap compose-restart-all "docker compose restart"
cap compose-ps-a-after-restart "docker compose ps -a --format '{{.Name}} {{.Status}}'"
sed -i 's/^PAYMENT_API_KEY=.*/PAYMENT_API_KEY=demo-pay-other-9a9a/' .env
cap up-d-api "docker compose up -d api"
cap rm-f-api "docker rm -f lumen-api"
cap up-d-after-rm "docker compose up -d"
cap up-help "docker compose up --help | head -8"
cap p-without-file "cd /tmp && docker compose -p lumen up -d"
cap p-restart-without-file "cd /tmp && docker compose -p lumen restart api"
cap compose-up-to-grep "docker compose up -d | grep -c Running; echo grep-exit=\$?"

docker compose down -v >/dev/null 2>&1
cp .env.example .env
HERE_FS=$(pwd -W 2>/dev/null || pwd) # C:/Users/... on Windows, the same as pwd elsewhere
HERE_BS=${HERE_FS//\//\\}              # C:\Users\..., as Compose prints it on Windows
HERE_JSON=${HERE_BS//\\/\\\\}           # C:\\Users\\..., inside inspect's JSON
HERE_POSIX=$(pwd)
export HERE_FS HERE_BS HERE_JSON HERE_POSIX
perl -pi -e '
  for my $p (@ENV{qw(HERE_JSON HERE_BS HERE_FS HERE_POSIX)}) { s/\Q$p\E/\/srv\/lumen/g }
  s{/srv/lumen((?:\\{1,2}[\w.-]+)+)}{my $r = $1; $r =~ s/\\+/\//g; "/srv/lumen$r"}ge;
' "$OUT"/act2-*.txt
echo "done: $n outputs"
