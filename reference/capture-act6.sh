#!/bin/sh
# Act 6 captures (chapters/docker/script.md, section 9, "Capture plan", C6-xx): MySQL init logs,
# mysqldump and mysql client lines, exec with and without -i/-t and redirections, volumes
# (ls/inspect/rm/prune), `compose down -v`, pull and password errors.
# Runs INSIDE an isolated Docker-in-Docker daemon, so prunes never touch the host's Docker:
#   docker run -d --privileged --name pd-capture -e DOCKER_TLS_CERTDIR= docker:29-dind
#   docker cp capture-act6.sh pd-capture:/capture-act6.sh
#   docker exec pd-capture sh /capture-act6.sh
#   docker cp pd-capture:/out/. outputs/
# Everything is fictional: the passwords are demo values.
set -u
OUT=/out
mkdir -p $OUT /w/lumen /w/staging/seed
n=0
cap() { # cap <name> <command>: no terminal (stdout is a file)
  n=$((n + 1))
  f=$(printf '%s/act6-%02d-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2"; sh -c "$2" 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
ttycap() { # ttycap <name> <command>: under a pseudo-terminal (script(1))
  n=$((n + 1))
  f=$(printf '%s/act6-%02d-tty-%s.txt' "$OUT" "$n" "$1")
  { echo "\$ $2   (in a terminal)"; script -qc "$2" /dev/null 2>&1; echo "[exit $?]"; } >"$f"
  echo "captured $f"
}
apk add --no-cache util-linux >/dev/null 2>&1 # script(1)

cat >/w/staging/seed/01-schema.sql <<'EOF'
CREATE TABLE products (id INT PRIMARY KEY, name VARCHAR(80));
CREATE TABLE orders (id INT PRIMARY KEY, product_id INT, created_at DATETIME);
INSERT INTO products VALUES (1,'Lámpara Arco'),(2,'Velador Nube');
EOF
cat >/w/lumen/compose.yaml <<'EOF'
name: lumen
services:
  db:
    image: mysql:8.0
    container_name: lumen-db
    environment:
      MYSQL_ROOT_PASSWORD: demo-root-pass
      MYSQL_DATABASE: lumen
      MYSQL_USER: lumen
      MYSQL_PASSWORD: demo-lumen-pass
    volumes:
      - db-data:/var/lib/mysql
      - /w/staging/seed:/docker-entrypoint-initdb.d:ro
  redis:
    image: redis:7.2
    container_name: lumen-redis
volumes:
  db-data:
EOF
cd /w/lumen
docker pull -q mysql:8.0 >/dev/null; docker pull -q redis:7.2 >/dev/null; docker pull -q alpine:3.20 >/dev/null
docker compose up -d >/dev/null 2>&1
# C6-09: a client during init
sleep 3
cap mysql-during-init 'docker exec lumen-db mysql -uroot -pdemo-root-pass -e "SELECT 1"'
until docker logs lumen-db 2>&1 | grep -q 'ready for connections.*3306'; do sleep 2; done
sleep 2
cap init-logs-empty-volume 'docker logs lumen-db 2>&1 | head -40'
docker exec lumen-db mysql -uroot -pdemo-root-pass lumen -e "INSERT INTO orders VALUES (1,1,NOW()),(2,2,NOW())" 2>/dev/null

# C6-07: volumes and mounts
cap volume-ls 'docker volume ls'
cap volume-inspect-named 'docker volume inspect lumen_db-data'
cap volume-inspect-anon 'docker volume inspect $(docker inspect lumen-redis --format "{{range .Mounts}}{{.Name}}{{end}}")'
cap inspect-mounts-db 'docker inspect lumen-db --format "{{json .Mounts}}"'
cap inspect-mounts-redis 'docker inspect lumen-redis --format "{{json .Mounts}}"'

# C6-02: the dump (good form) and its header/footer
cap dump-good "docker exec lumen-db sh -c 'exec mysqldump --single-transaction -uroot -p\"\$MYSQL_ROOT_PASSWORD\" --databases lumen' > /w/dump-good.sql; ls -l /w/dump-good.sql; head -25 /w/dump-good.sql; echo ...; tail -5 /w/dump-good.sql"
cap dump-nonroot "docker exec lumen-db sh -c 'exec mysqldump --single-transaction -ulumen -p\"\$MYSQL_PASSWORD\" --databases lumen' > /w/dump-nonroot.sql; echo exit-of-pipeline; ls -l /w/dump-nonroot.sql"
# C6-03: $VAR expanded on the host (empty)
cap dump-var-on-host 'docker exec lumen-db mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen > /w/dump-empty.sql; echo "exit $?"; ls -l /w/dump-empty.sql'
# C6-04: -t with stdout redirected, and compose exec
cap dump-exec-t "docker exec -t lumen-db sh -c 'exec mysqldump -uroot -p\"\$MYSQL_ROOT_PASSWORD\" --databases lumen' > /w/dump-t.sql; head -3 /w/dump-t.sql | od -c | head -8"
cap dump-compose-exec "docker compose exec db sh -c 'exec mysqldump -uroot -p\"\$MYSQL_ROOT_PASSWORD\" --databases lumen' > /w/dump-ce.sql; head -3 /w/dump-ce.sql | od -c | head -6"
ttycap compose-exec-stdin-file-tty "docker compose exec db mysql -uroot -pdemo-root-pass < /w/dump-good.sql"
# C6-06: mysql -e formats
cap mysql-e-batch 'docker exec lumen-db mysql -uroot -pdemo-root-pass lumen -e "SELECT COUNT(*) FROM orders"'
ttycap mysql-e-table-tty 'docker exec -it lumen-db mysql -uroot -pdemo-root-pass lumen -e "SELECT COUNT(*) FROM orders"'

# C6-08 / C6-13: volume rm in use, prune prompt (N and y)
cap volume-rm-in-use 'docker volume rm lumen_db-data'
cap volume-prune-n 'echo N | docker volume prune'
docker run -d --name scratch-anon -v /data alpine:3.20 sleep 1 >/dev/null; sleep 2; docker rm scratch-anon >/dev/null
cap volume-prune-y 'docker volume prune -f'
cap volume-prune-a-n 'echo N | docker volume prune -a'

# C6-10 / C6-11 / C6-05: restore into a throwaway MySQL
docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=demo-test -v restore-data:/var/lib/mysql mysql:8.0 >/dev/null
until docker logs restore-test 2>&1 | grep -q 'ready for connections.*3306'; do sleep 2; done; sleep 2
cap restore-without-i 'docker exec restore-test mysql -uroot -pdemo-test < /w/dump-good.sql; docker exec restore-test mysql -uroot -pdemo-test -e "SELECT COUNT(*) FROM lumen.orders"'
cap restore-it-redirected 'docker exec -it restore-test mysql -uroot -pdemo-test < /w/dump-good.sql'
cap restore-with-i 'docker exec -i restore-test mysql -uroot -pdemo-test < /w/dump-good.sql; docker exec restore-test mysql -uroot -pdemo-test -e "SELECT COUNT(*) FROM lumen.orders"'
printf 'CREATE DATABASE broken;\nUSE broken;\nmysqldump: [Warning] Using a password on the command line interface can be insecure.\nCREATE TABLE x (id INT);\n' >/w/dump-broken.sql
cap restore-broken 'docker exec -i restore-test mysql -uroot -pdemo-test < /w/dump-broken.sql'
# C6-12: docker cp
docker exec lumen-db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen > /tmp/inside.sql' 2>/dev/null
cap docker-cp-out 'docker cp lumen-db:/tmp/inside.sql /w/inside.sql'
docker rm -f restore-test >/dev/null

# C6-15 / C6-16: pull error, missing password
cap run-typo-image 'docker run -d --name t1 myslq:8.0'
cap run-mysql-no-password 'docker run --name t2 mysql:8.0; docker rm t2 >/dev/null'
# C6-01 (existing volume): restart on a non-empty data dir
docker compose rm -sf db >/dev/null 2>&1; docker compose up -d db >/dev/null 2>&1
until docker logs lumen-db 2>&1 | grep -q 'ready for connections.*3306'; do sleep 2; done
cap init-logs-existing-volume 'docker logs lumen-db 2>&1 | head -20'
# C6-17
cap compose-down-v 'docker compose down -v'
cap volume-ls-after-down-v 'docker volume ls'
