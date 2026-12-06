#!/bin/sh
# Act 8 captures (chapters/docker/script.md, section 11, "Capture plan", C8-xx): `system df` and
# `-v`, LogPath/LogConfig and the log file, `up -d` after adding `logging`, `rm` versus `truncate`
# of a live json log, image/builder/system prunes with their prompts, dangling images under the
# containerd store. The disk-full cases (C8-01, C8-04, C8-09, C8-10) need a real Ubuntu host.
# Runs INSIDE the isolated Docker-in-Docker daemon (see capture-act6.sh for how).
set -u
OUT=/out
n=0
cap() {
  n=$((n + 1))
  f=$(printf '%s/act8-%02d-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
ttycap() {
  n=$((n + 1))
  f=$(printf '%s/act8-%02d-tty-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2   (in a terminal)"; script -qc "$2" /dev/null 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
apk add --no-cache util-linux >/dev/null 2>&1
docker rm -f $(docker ps -aq) >/dev/null 2>&1
mkdir -p /srv/lumen /w/app
cat >/srv/lumen/compose.yaml <<'EOF'
name: lumen
services:
  api:
    image: alpine:3.20
    container_name: lumen-api
    command: sh -c 'while true; do echo "GET /api/products 200 3ms debug=payload-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"; sleep 0.01; done'
EOF
cd /srv/lumen && docker compose up -d >/dev/null 2>&1
sleep 5
# Two builds of one app, so one becomes dangling, plus build cache
cat >/w/app/Dockerfile <<'EOF'
FROM alpine:3.20
RUN head -c 3000000 /dev/urandom > /blob
COPY v.txt /v.txt
EOF
echo 1 >/w/app/v.txt; docker build -q -t lumen-api:old /w/app >/dev/null 2>&1
echo 2 >/w/app/v.txt; docker build -q -t lumen-api:old /w/app >/dev/null 2>&1
docker tag alpine:3.20 lumen-api:9c1d2e0
cap system-df 'docker system df'
cap system-df-v 'docker system df -v'
cap images-a 'docker images -a'
cap logpath 'docker inspect lumen-api --format "{{.LogPath}} {{json .HostConfig.LogConfig}}"'
cap log-file-ls 'ls -l $(docker inspect lumen-api --format "{{.LogPath}}"); ls -ld /var/lib/docker /var/lib/docker/containers'
# C8-07: add logging and apply
cat >>/srv/lumen/compose.yaml <<'EOF'
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
EOF
cap up-after-logging 'docker compose up -d'
cap logconfig-after 'docker inspect lumen-api --format "{{json .HostConfig.LogConfig}}"'
# C8-08: rm vs truncate of a live log (on a container without rotation)
docker run -d --name noisy alpine:3.20 sh -c 'while true; do echo line; sleep 0.01; done' >/dev/null; sleep 3
LP=$(docker inspect noisy --format '{{.LogPath}}')
cap truncate-live-log "truncate -s 0 $LP; sleep 1; ls -l $LP; docker logs --tail 2 noisy"
cap rm-live-log "rm $LP; sleep 1; ls -l $LP; docker logs --tail 2 noisy"
cap logs-after-stop "docker stop -t 1 noisy >/dev/null; docker logs --tail 2 noisy"
docker rm -f noisy >/dev/null
# C8-11 / C8-12 / C8-13: prunes
cap image-prune-n 'echo N | docker image prune'
cap image-prune-y 'docker image prune -f'
cap image-prune-a-n 'echo N | docker image prune -a'
cap system-prune-n 'echo N | docker system prune'
cap system-prune-a-n 'echo N | docker system prune -a'
cap system-prune-a-volumes-n 'echo N | docker system prune -a --volumes'
cap builder-prune-n 'echo N | docker builder prune'
cap builder-prune-a-n 'echo N | docker builder prune -a'
cap builder-prune-a-y 'docker builder prune -a -f'
cap rmi-explicit 'docker rmi lumen-api:9c1d2e0'
cap rmi-in-use 'docker rmi alpine:3.20'
cap system-df-after 'docker system df'
