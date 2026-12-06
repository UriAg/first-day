#!/usr/bin/env bash
# Act 4 captures (chapters/docker/script.md, end of section 6, "Capture plan", C4-01 to C4-21): BuildKit
# output in and out of a terminal, cache hits, untagged images, `docker history`, looking inside an
# image, a multi-stage build, `compose up -d --wait` healthy/unhealthy/rollback, the health log,
# `compose config`, `--env-file`, `npm ls`, build and push errors.
# Usage: ./capture-act4.sh   (after ./capture.sh built the images; uses host port 80)
# The build contexts are made in .act4-work/ (ignored by git) from api/*.js, shaped like the
# script's v1, A (v2 with `COPY . .`) and B (multi-stage with .dockerignore). The `.env` that leaks
# holds the demo values of .env.example.
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
OUT=outputs
HERE=$(pwd -W 2>/dev/null || pwd)
WORK=.act4-work
n=0
cap() { # cap <name> <command...>: no terminal (stdout is a file)
  local name=$1
  shift
  n=$((n + 1))
  local file
  file=$(printf '%s/act4-%02d-%s.txt' "$OUT" "$n" "$name")
  {
    echo "\$ $*"
    bash -c "$*" 2>&1
    echo "[exit $?]"
  } >"$file"
  echo "captured $file"
}
tty() { # tty <name> <command...>: in a terminal of 80 columns (docker:cli with a TTY)
  local name=$1
  shift
  n=$((n + 1))
  local file
  file=$(printf '%s/act4-%02d-tty-%s.txt' "$OUT" "$n" "$name")
  {
    echo "\$ $*   (in a terminal, 80 columns)"
    docker run --rm -t -e COLUMNS=80 -v "$HERE":/srv/lumen -w /srv/lumen \
      -v /var/run/docker.sock:/var/run/docker.sock docker:cli sh -c "$*"
    echo "[exit $?]"
  } >"$file" 2>&1
  echo "captured $file"
}
wait_health() { # wait_health <status>
  for _ in $(seq 1 90); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' lumen-api 2>/dev/null)" = "$1" ] && return
    sleep 2
  done
}

# --- Build contexts -------------------------------------------------------------------------
rm -rf "$WORK"
context() { # context <dir>: the api's code as a TypeScript-less "src", with a build script
  mkdir -p "$1/src"
  cp api/server.js "$1/src/main.js"
  cp api/worker.js api/migrate.js "$1/src/"
  echo '{}' >"$1/tsconfig.json"
  cat >"$1/package.json" <<'EOF'
{
  "name": "lumen-api",
  "version": "2.0.0",
  "private": true,
  "scripts": { "build": "mkdir -p dist && cp src/*.js dist/" },
  "dependencies": { "ms": "^2.1.2" }
}
EOF
}
context "$WORK/v1"
cat >"$WORK/v1/Dockerfile" <<'EOF'
FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
EOF
context "$WORK/a"
sed -n '1,4p;' "$WORK/v1/Dockerfile" >"$WORK/a/Dockerfile"
cat >>"$WORK/a/Dockerfile" <<'EOF'
RUN npm install
COPY . .
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
EOF
# Lucía's August copy of prod's .env, mode 644, with an old date.
cp .env.example "$WORK/a/.env"
chmod 644 "$WORK/a/.env"
touch -d '2025-08-14 16:02' "$WORK/a/.env"
context "$WORK/b"
cp "$WORK/a/.env" "$WORK/b/.env"
printf '.env\n.git\nnode_modules\ndist\n' >"$WORK/b/.dockerignore"
cat >"$WORK/b/Dockerfile" <<'EOF'
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
EOF
# Images for the deploy captures: B plus the worker and migrations at /app, where the reference
# compose.yaml runs them (`node worker.js`); without it they exit 1 and `--wait` stops on that.
cp -r "$WORK/b" "$WORK/good"
sed -i '/^USER node/i COPY --from=build /app/dist/worker.js /app/dist/migrate.js ./' "$WORK/good/Dockerfile"
grep -q 'dist/worker.js' "$WORK/good/Dockerfile" || echo "WARNING: the deploy image's COPY did not apply"
# The broken v2: /health answers 503 (in the story, the pool cannot reach the database).
cp -r "$WORK/good" "$WORK/broken"
sed -i "s#if (req.url === '/health') return send(200, { status: 'ok' });#if (req.url === '/health') return send(503, { status: 'error', info: { database: { status: 'down' } } });#" \
  "$WORK/broken/src/main.js"
grep -q "send(503" "$WORK/broken/src/main.js" || echo "WARNING: the health patch did not apply"

# --- C4-01, C4-02, C4-12: builds -------------------------------------------------------------
docker rmi -f lumen-api:test1 lumen-api:test2 lumen-api:multi lumen-api:broken lumen-api:good >/dev/null 2>&1
docker builder prune -af >/dev/null 2>&1
tty build-v1-cold "docker build -t lumen-api:test1 $WORK/v1"
touch "$WORK/v1/src/main.js"
echo '// touched' >>"$WORK/v1/src/main.js"
tty build-v1-code-change "docker build -t lumen-api:test1 $WORK/v1"
cap build-v1-plain "docker build --progress=plain -t lumen-api:test1 $WORK/v1"
cap build-v1-no-tty "docker build -t lumen-api:test1 $WORK/v1"
cap images-after-build "docker images"

# --- C4-04, C4-03: untagged image and filters ---------------------------------------------
cap build-no-tag "docker build -q $WORK/a; docker build $WORK/a 2>&1 | tail -4"
cap images-no-tag "docker images; echo ---; docker images -a"
cap images-filters "docker images lumen-api; echo ---; docker image ls --filter reference='lumen-api:*'; echo ---; docker image ls --filter dangling=true"

# --- C4-05, C4-06, C4-07: the leaky image ------------------------------------------------
tty build-a "docker build -t lumen-api:test2 $WORK/a"
cap history-a "docker history lumen-api:test2"
cap history-a-no-trunc "docker history --no-trunc lumen-api:test2"
cap history-v1 "docker history lumen-api:test1"
cap run-ls-app "docker run --rm lumen-api:test2 ls -la /app"
cap run-cat-env "docker run --rm lumen-api:test2 cat /app/.env"
cap run-entrypoint-ls "docker run --rm --entrypoint ls lumen-api:test2 -la /app"
cap run-ls-v1 "docker run --rm lumen-api:test1 ls -la /app"

# --- C4-09: multi-stage ----------------------------------------------------------------------
tty build-b "docker build -t lumen-api:multi $WORK/b"
cap history-b "docker history lumen-api:multi"
cap run-ls-b "docker run --rm lumen-api:multi ls -la /app"
cap rmi-test2 "docker rmi lumen-api:test2"

# --- C4-17, C4-18, C4-19 -----------------------------------------------------------------------
cap npm-ls "docker run --rm lumen-api:multi npm ls ms"
cap npm-ls-v1 "docker run --rm lumen-api:test1 npm ls"
cap build-no-dockerfile "mkdir -p $WORK/empty && cd $WORK/empty && docker build -t x ."
cap build-no-path "docker build -t x"
cap push-no-registry "docker push lumen-api:test1"

# --- C4-10, C4-11, C4-13, C4-14: deploy with --wait -------------------------------------------
docker build -q -t lumen-api:broken "$WORK/broken" >/dev/null
docker build -q -t lumen-api:good "$WORK/good" >/dev/null
cp compose.yaml "$WORK/compose.yaml.bak"
cp .env "$WORK/env.bak"
restore() {
  cp "$WORK/compose.yaml.bak" compose.yaml
  cp "$WORK/env.bak" .env
  docker compose up -d >/dev/null 2>&1
}
sed -i 's/image: lumen-api:\${TAG:-4f2a91c}/image: lumen-api:${API_TAG:-latest}/' compose.yaml
echo 'API_TAG=4f2a91c' >>.env
docker compose up -d >/dev/null 2>&1
wait_health healthy
cap up-wait-unchanged "docker compose up -d --wait; echo \"exit \$?\"; docker compose ps -a --format '{{.Name}} {{.Status}}'"
sed -i 's/^API_TAG=.*/API_TAG=good/' .env
cap up-wait-healthy "time docker compose up -d --wait api worker; echo \"exit \$?\"; docker compose ps -a --format '{{.Name}} {{.Status}}'"
wait_health healthy
sed -i 's/^API_TAG=.*/API_TAG=broken/' .env
tty up-wait-unhealthy "time docker compose up -d --wait api worker; echo \"exit \$?\"; docker compose ps --format '{{.Name}} {{.Status}}'"
cap health-log-unhealthy "docker inspect -f '{{json .State.Health}}' lumen-api"
cap logs-unhealthy "docker logs lumen-api --tail 5"
cap rollback-override "API_TAG=4f2a91c docker compose up -d --wait api worker; echo \"exit \$?\"; docker compose ps --format '{{.Name}} {{.Image}} {{.Status}}'"
cap config-images-no-override "docker compose config --images; echo ---; docker compose config | grep -n 'image: lumen-api'"
cap up-plain-after-rollback "docker compose up -d; docker compose ps --format '{{.Name}} {{.Image}}'"
# Ctrl+C during the wait (SIGINT after 20 s).
sed -i 's/^API_TAG=.*/API_TAG=broken/' .env
docker compose up -d >/dev/null 2>&1
sed -i 's/^API_TAG=.*/API_TAG=4f2a91c/' .env
docker compose up -d >/dev/null 2>&1
wait_health healthy
sed -i 's/^API_TAG=.*/API_TAG=broken/' .env
tty up-wait-ctrl-c "timeout -s INT 20 docker compose up -d --wait api worker; echo \"exit \$?\"; docker compose ps --format '{{.Name}} {{.Status}}'"
sed -i 's/^API_TAG=.*/API_TAG=4f2a91c/' .env
docker compose up -d >/dev/null 2>&1

# --- C4-15, C4-16: config and --env-file ------------------------------------------------------
cap config-override "API_TAG=x docker compose config --images"
sed -i 's/^API_TAG=.*/API_TAG=/' .env
cap config-empty-default "docker compose config --images"
sed -i 's/^API_TAG=.*/API_TAG=4f2a91c/' .env
cap env-file-missing "docker compose --env-file nope.env config"

restore
docker rmi lumen-api:test1 lumen-api:multi lumen-api:broken lumen-api:good >/dev/null 2>&1
echo done
