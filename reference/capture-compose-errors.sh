#!/usr/bin/env bash
# Compose's answers to a compose.yaml edited badly (script v0.19, D251). `docker compose config`
# reads files only: no daemon is needed. The temp path is printed as /srv/lumen.
# Usage: bash reference/capture-compose-errors.sh   → outputs/edit-*.txt
set -u
out="$(cd "$(dirname "$0")" && pwd)/outputs"
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
base() {
  cat <<'YAML'
services:
  api:
    image: lumen-api:${API_TAG:-latest}
    environment:
      DB_HOST: db
      RECOS_URL: http://localhost:4000
    depends_on:
      - db
    restart: unless-stopped
  worker:
    image: lumen-api:${API_TAG:-latest}
    mem_limit: 256m
  db:
    image: mysql:8.0
    volumes:
      - dbdata:/var/lib/mysql
volumes:
  dbdata:
YAML
}
# try <name> <args…>: the edited file comes on stdin.
try() {
  local name="$1"; shift
  cat > "$dir/compose.yaml"
  { echo "\$ docker compose ${*:-config}"
    (cd "$dir" && docker compose -p lumen "${@:-config}" 2>&1); echo "exit $?"
  } | sed -E 's#[A-Za-z]:[^ :]*[\\/]compose\.yaml#/srv/lumen/compose.yaml#g; s#/tmp/[^ :]*/compose\.yaml#/srv/lumen/compose.yaml#g' \
    > "$out/edit-$name.txt"
}
NET=$'networks:\n  default:\n    name: lumen'
pad() { sed "s/^/$1/" <<<"$NET"; }
RECOS=$'recos:\n  image: lumen-recos:dev\n  container_name: lumen-recos\n  environment:\n    API_URL: http://api:3000\n  restart: unless-stopped'
{ base; echo "$NET"; } | try net-root-ok config --quiet
{ base; pad "  "; } | try net-under-volumes config --quiet
{ base; pad "    "; } | try net-under-dbdata config --quiet
base | sed "/^volumes:/i\\  networks:\\n    default:\\n      name: lumen" | try net-under-services config --quiet
base | sed "/^  db:/i\\    networks:\\n      default:\\n        name: lumen" | try net-in-service config --quiet
base | sed "/^  db:/i\\    networks:\\n      default:" | try net-in-service-default-only config --quiet
{ base; printf 'networks:\n  default:\n  name: lumen\n'; } | try net-name-level config --quiet
{ base; printf 'networks:\ndefault:\n  name: lumen\n'; } | try net-default-root config --quiet
{ echo "name: lumen"; base; } | try name-ok config --quiet
base | sed "/^  api:/a\\    name: lumen" | try name-in-service config --quiet
base | sed "/^services:/a\\  name: lumen" | try name-under-services config --quiet
{ base; echo "$RECOS"; } | try recos-root config --quiet
{ base; sed 's/^/  /' <<<"$RECOS"; } | try recos-under-volumes config --quiet
{ base; echo "$NET"; sed 's/^/  /' <<<"$RECOS"; } | try recos-under-networks config --quiet
base | sed "s/^      - db$/      - db\\n      - recos/" | try depends-on-undefined config --quiet
base | sed "/RECOS_URL/a\\      RECOS_URL: http://recos:4000" | try duplicate-key config --quiet
base | sed "s/mem_limit: 256m/mem_limit: 512/" | try mem-no-unit config
base | sed "s/mem_limit: 256m/mem_limit: 512mm/" | try mem-bad-unit config --quiet
base | sed "s/    mem_limit: 256m/   mem_limit: 512m/" | try yaml-less-indent config --quiet
base | sed "s/    mem_limit: 256m/      mem_limit: 512m/" | try yaml-more-indent config --quiet
base | sed "s/mem_limit: 256m/mem_limit:512m/" | try yaml-no-space config --quiet
base | sed "s/^    mem_limit: 256m/\tmem_limit: 512m/" | try yaml-tab config --quiet
{ base; echo 'logging:'; echo '  driver: json-file'; } | try logging-root config --quiet
base | sed "/DB_HOST/a\\      logging:\\n        driver: json-file" | try logging-in-environment config --quiet
base | sed "/^  db:/a\\    deploy:\\n      mem_limit: 1g" | try mem-under-deploy config --quiet
base | sed "/^  db:/a\\    deploy:\\n      resources:\\n        limits:\\n          memory: 1073741824" | try deploy-memory-number config --quiet
