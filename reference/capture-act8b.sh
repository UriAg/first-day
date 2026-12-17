#!/bin/sh
# Act 8 captures still pending in chapters/docker/script.md: C8-18 (what `du` shows of
# /var/lib/docker and of one container's folder), C8-19 (`rmi` by ID and `rmi -f` of an image in
# use), C8-20 (`system df` with a bind mount), plus C7-19's Node line for a name that does not
# resolve. Engine 29.10.1, containerd image store, GNU du (coreutils).
# Runs INSIDE an isolated Docker-in-Docker daemon (see capture-act6.sh), with alpine:3.20 and
# node:20-alpine loaded and `apk add coreutils` done:
#   docker exec pd-cap8 sh /out/../capture-act8b.sh
set -u
OUT=/out
n=0
cap() {
  n=$((n + 1))
  f=$(printf '%s/act8b-%02d-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
docker rm -f $(docker ps -aq) >/dev/null 2>&1
rm -rf /srv/data /w && mkdir -p /srv/data /w/app
printf 'FROM alpine:3.20\nRUN echo 7b3e5a0 > /version\n' >/w/app/Dockerfile
docker build -q -t lumen-api:7b3e5a0 /w/app >/dev/null
# lumen-api logs fast; lumen-worker runs the same image; lumen-migrations used it and exited
docker run -d --name lumen-api lumen-api:7b3e5a0 sh -c 'while true; do echo "GET /api/products 200 3ms debug=payload-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"; sleep 0.002; done' >/dev/null
docker run -d --name lumen-worker lumen-api:7b3e5a0 sleep 36000 >/dev/null
docker run --name lumen-migrations lumen-api:7b3e5a0 true
docker run -d --name lumen-db -v /srv/data:/data alpine:3.20 sleep 36000 >/dev/null
sleep 8
API=$(docker inspect -f '{{.Id}}' lumen-api)

# C8-18
cap du-varlib-plain 'cd /var/lib && du | sort -n | tail -15'
cap du-varlib-h-d3 'cd /var/lib && du -h -d 3 docker | sort -h | tail -15'
cap du-containers 'du -h /var/lib/docker/containers'
cap du-a-container "du -a -h /var/lib/docker/containers/$API"
cap ls-la-container "ls -la /var/lib/docker/containers/$API"
cap ps-no-trunc 'docker ps --format "{{.ID}} {{.Names}}"'

# C8-20: a big file into the bind mount, then into the writable layer
cap system-df-before 'docker system df'
cap ps-s-before 'docker ps -s --format "{{.Names}} {{.Size}}"'
docker exec lumen-db sh -c 'head -c 100000000 /dev/zero > /data/big.bin'
cap system-df-bind 'docker system df'
cap ps-s-bind 'docker ps -s --format "{{.Names}} {{.Size}}"'
cap system-df-v-bind 'docker system df -v'
docker exec lumen-db sh -c 'head -c 50000000 /dev/zero > /layer.bin'
cap system-df-layer 'docker system df'
cap ps-s-layer 'docker ps -s --format "{{.Names}} {{.Size}}"'

# C8-19
IMG=$(docker image inspect -f '{{.Id}}' lumen-api:7b3e5a0)
SHORT=$(echo "$IMG" | sed 's/sha256://' | cut -c1-12)
cap rmi-tag 'docker rmi lumen-api:7b3e5a0'
cap rmi-short-id "docker rmi $SHORT"
cap rmi-full-id "docker rmi $IMG"
cap rmi-f-short-id "docker rmi -f $SHORT"
cap images-after-f-id 'docker images'
cap rmi-f-tag 'docker rmi -f lumen-api:7b3e5a0'
cap images-after-f-tag 'docker images'
cap ps-after-f-tag 'docker ps -a --format "{{.Names}} {{.Image}} {{.Status}}"'
# only stopped users left
docker tag "$IMG" lumen-api:7b3e5a0 2>/dev/null
docker rm -f lumen-api lumen-worker >/dev/null
cap rmi-tag-stopped-user 'docker rmi lumen-api:7b3e5a0'
cap rmi-id-stopped-user "docker rmi $SHORT"

# C7-19: a Node client asking for a name its network does not have
docker network create pd-net >/dev/null
cap node-enotfound "docker run --rm --network pd-net node:20-alpine node -e \"require('net').connect(3306,'db').on('error',e=>{console.log(e.message);console.log(String(e))})\""
cap nslookup-missing 'docker run --rm --network pd-net alpine:3.20 nslookup db'
cap getent-missing 'docker run --rm --network pd-net alpine:3.20 getent hosts db'
cap wget-missing 'docker run --rm --network pd-net alpine:3.20 wget -qO- http://db:3306/'

# C8-04: what Engine 29.10 keeps in /var/lib/docker. Inside Docker-in-Docker the daemon runs its
# own containerd, so a `containerd/` folder shows here; on a host with the system containerd
# (Ubuntu's docker-ce) that store is /var/lib/containerd instead.
cap ls-la-docker 'ls -la /var/lib/docker'
cap du-x-d1-docker 'du -xh -d 1 /var/lib/docker'
cap ls-la-image-rootfs 'ls -la /var/lib/docker/image /var/lib/docker/rootfs'
