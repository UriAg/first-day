#!/usr/bin/env bash
# Shell outputs of prod-01 (Ubuntu 24.04) the simulator copies: ls columns, head/tail and grep
# messages, hostname as non-root. Saves them next to the Docker ones, as outputs/shell-*.txt.
set -u
cd "$(dirname "$0")"
OUT=outputs
mkdir -p "$OUT"

shot() { # shot <name> <command run as dev inside /srv/lumen>
  local name=$1
  shift
  {
    echo "\$ $*"
    docker run --rm ubuntu:24.04 bash -c "
      useradd -m dev >/dev/null 2>&1; mkdir -p /srv/lumen && cd /srv/lumen
      printf 'services: {}\n' > compose.yaml && printf 'A=1\n' > .env
      chown -R dev:dev /srv/lumen && chmod 600 .env
      su dev -c '$*' 2>&1; echo \"[exit \$?]\""
  } >"$OUT/shell-$name.txt"
  echo "captured $OUT/shell-$name.txt"
}

shot ls "ls"
shot ls-la "ls -la"
shot ls-lh "ls -lh"
shot head-missing "head nope.txt"
shot tail-missing "tail nope.txt"
shot grep-directory "grep x /srv"
shot hostname-set "hostname other"
shot grep-version "grep --version | head -1"
