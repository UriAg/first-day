# Reference stack

A real, lightweight Lumen, used to check what the simulator copies from Docker. Everything in it is
fictional, like the course: the secrets in `.env.example` are demo values.

- `compose.yaml`: the same services as `chapters/docker/script.md` (section 0), with small images:
  nginx for `web`, a Node API without dependencies for `api`, `worker` and `migrations`, plus
  `redis:7.2` and `mysql:8.0`. `worker` holds memory on purpose when `BATCH_MB` is set (Act 3).
- `capture.sh`: builds two versions of each image (`4f2a91c` in use, `9c1d2e0` unused), starts
  the stack and runs the script's situations: the Act 1 reads, a variable that changes in `.env`
  (`restart` versus `compose up -d`), the out-of-memory loop and a taken port. Each command's
  output goes to `outputs/NN-name.txt`.
- `capture-shell.sh`: shell outputs of prod-01 (Ubuntu 24.04) in `outputs/shell-*.txt`.
- `capture-act2.sh`: Act 2 extras in `outputs/act2-*.txt`: addresses before and after a recreation, a
  checkout through nginx with Docker's resolver, `compose restart` (one service and all),
  `up -d api`, `up -d` after `rm -f`, `-p` without a compose file, and `up -d | grep`.

```sh
./capture.sh        # needs Docker with Compose v2 and host port 80 free
./capture-shell.sh
./capture-act2.sh   # after capture.sh (uses its images)
```

The outputs are versioned so the simulator's goldens can be compared without running Docker.
They hold times, IDs and sizes of the machine that captured them: the simulator copies their
format, not their values. `outputs/01-versions.txt` says which Engine and Compose produced them.

## Notes on the captured outputs

- Captured with Docker Engine 29.10 and Compose v5.8 (Docker Desktop). The local folder in the
  outputs (`compose ls`, `compose config`, labels) is replaced with the world's `/srv/lumen`,
  because the repo is public. `compose config` also shows `build:` sections that Lumen's
  `compose.yaml` does not have.
- `docker compose up -d` was captured without a terminal, so it prints the plain progress lines
  (`Container lumen-api Recreate`); in a terminal Compose draws the same steps with ✔ and times.
  `outputs/tty-up-d-recreates-api.txt` holds that terminal version (raw ANSI, 80 columns) for the
  `.env` change: it was run from a `docker run -t docker:cli` container with the folder mounted
  at `/srv/lumen` and the Docker socket shared. View it with `cat` in a terminal.
- Memory: with only `mem_limit: 256m`, `MemorySwap` is 512 MiB and the kernel kills the process
  only past memory plus swap. The worker holds 800 MB to get there (see the Act 3 note in the
  script: prod-01 has no swap).

## Act 3 captures

`capture-act3.sh` (after `capture.sh`) writes `outputs/act3-*.txt`. prod-01 has no swap, so the loop's
worker gets `--memory-swap 256m` (equal to its limit) and dies about 8 s after each start.

- Backoff (`act3-01`, `act3-02`): waits of 0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 6.4, 12.8, 25.6, 51.2 s
  (plus ~0.2 s of start-up), then the 60 s cap (`act3-08`). A 16 s run resets it to 100 ms
  (`act3-12`, `act3-13`). `RestartCount` goes up when the container enters `Restarting`.
- In the `Restarting` wait `inspect` keeps the last death (`true 137 restarting true`); once up it
  is cleared (`false 0 running false`). `stats --no-stream` shows zeros for it.
- `update --restart no` in the wait: the scheduled restart still happens once, then `Exited (137)`.
  `stop`, `kill` and `compose stop` in the wait: immediate, no restart, `Exited (137)`.
- `compose up -d worker` in the wait prints `Starting`/`Started` but starts nothing: the worker
  stays `restarting` until its scheduled restart.
- `act3-20` is the terminal version of `up -d worker` after `mem_limit: 512m`, captured like
  `tty-up-d-recreates-api.txt`; the worker was `running` (in a run) at that moment.
- `act3-29` shows Docker Desktop's kernel (`OS: Linux ...-WSL2`) and its 6 CPUs (six nginx
  workers): prod-01 would show Ubuntu's kernel and two workers. `act3-33` is curl from Windows
  through Docker Desktop's forwarding; `act3-34` is curl inside the Docker VM (`--network host`).

## Act 4 captures

`capture-act4.sh` (after `capture.sh`) writes `outputs/act4-*.txt`. It makes build contexts in
`.act4-work/` (ignored by git) shaped like the script's v1, A (`COPY . .` with a 644 `.env` from
`.env.example`) and B (multi-stage with `.dockerignore`), and changes `compose.yaml` to
`lumen-api:${API_TAG:-latest}` with `API_TAG` in `.env` for the deploy captures (restored at the end).

- Builds (`act4-01` to `act4-04`): BuildKit's terminal frame and `--progress=plain`. The
  `exporting attestation manifest` and `exporting manifest list` lines are Buildx's default
  provenance (`mode=min`), which any Engine 29 with the containerd image store adds (prod-01 too),
  unless `--provenance=false`. Because of it, every rebuild gets a new image ID, even fully cached.
- `compose up -d --wait` (no services) fails as soon as a one-off service finishes, even with exit 0:
  `container lumen-migrations exited (0)`, exit 1 (`act4-26`). The deploys use
  `up -d --wait api worker`: healthy in ~34 s (first healthcheck at 30 s, `act4-27`); unhealthy
  ends with `container lumen-api is unhealthy`, exit 1, after ~95 s (`act4-28`).
- The deploy images (`good`, `broken`) add a capture-only `COPY` of `worker.js` and `migrate.js` to
  `/app`, where the reference compose runs them; `broken` answers 503 on `/health`.
- The health log (`act4-29`): `ExitCode` 22 and curl's progress meter in `Output`.
- `act4-34` (Ctrl+C during the wait) did not capture an interrupt: BusyBox's `timeout -s INT` only
  signals the CLI process. `capture-act4b.sh` redoes it (see below).

`capture-act4b.sh` (after `capture-act4.sh`) adds `act4-41` to `act4-43`:

- `act4-41`: SIGINT to Compose's process group (as Ctrl+C in a terminal) 20 s into an unhealthy
  `up -d --wait api worker`: the frame stops, exit 130, and the containers stay as they are (the v2
  keeps running, `health: starting`).
- `act4-42`: `--wait-timeout 20` on the unhealthy case: `application not healthy after 20s`, exit 1.
- `act4-43`: plain `up -d --wait` while it recreates: `container lumen-migrations exited (0)` about
  5 s in, exit 1, with `lumen-api` still `health: starting` (the deploy is done).
- `act4-37`: the path in the error was the capture machine's folder; it was replaced with `/srv/lumen/nope.env`.

## Act 7: the named default network on Compose v5.8.1

`capture-act7-network.sh` writes `outputs/act7-net-*.txt`. It runs the host's Compose v5.8.1 CLI
against an isolated Docker-in-Docker daemon (Engine 29.10.1); the header says how. What it shows,
against the v5.8.1 source that M7.4 was modelled on (D219):

- The rename plan runs as the source says: every container of the project stops (exited ones
  too), `lumen` is created, the containers are reconnected without their aliases (`[]`, upstream
  issue #14584), and `lumen_default` is removed.
- The best-effort removal never applies with Engine 29.10: its "has active endpoints" error is not
  a conflict, so with a stray attached the removal fails, `up` exits 1 and **all of prod stays
  stopped** (`act7-net-02`, `-04`). The "left in place" warning is never printed.
- Without a stray, the removal works, but the containers keep `HostConfig.NetworkMode:
lumen_default`, so the first start fails with `could not find a network matching network mode
lumen_default` and `up` exits 1, again with everything stopped (`act7-net-14`, `-21`, `-26`).
  `--no-recreate` is the same.
- `up -d --force-recreate` without a stray moves everything and exits 0 (`act7-net-20`); it also
  recovers a broken move (`act7-net-27`). With the stray attached it fails halfway and leaves a
  renamed `<id>_lumen-db` behind (`act7-net-22`, `-23`).
- A partial `up -d api worker` stops the plan, fails on the removal (web is still attached) and
  exits 1; the next plain `up` warns, recreates `web` and `migrations` and starts everything
  (`act7-net-15`, `-19`).
- After a failed move with the stray attached, a second plain `up` warns that `lumen_default` "carries
  the compose label" and is left untouched, and starts everything (exit 0), but the containers are
  on `lumen` without aliases: from the API neither `db` nor `lumen-db` resolves (`act7-net-28` to
  `-31`). The same after removing the stray (`act7-net-35`, `-36`). `--force-recreate` instead
  recreates everything on `lumen` with its aliases and leaves the empty `lumen_default` for a manual
  `network rm` (`act7-net-32` to `-34`).
- Removing the stray first and then `up -d --force-recreate` is the clean path (`act7-net-37`,
  `-38`).
- Which container's start fails first on the network mode is a race between `db` and `redis` (the
  other one prints "interrupted by the failure of"): runs differ (`act7-net-14`, `-21`, `-26`,
  `-39`).
- A **stopped** stray blocks nothing: Compose removes `lumen_default` and the start fails on the
  network mode, as without a stray (`act7-net-39`); a later `network rm` answers not found (`-40`).
- From the half-recreated state (stray removed), `--force-recreate` exits 0 but recreates the
  container under Compose's temporary name, `<12-hex of the replaced container>_<name>` (which service is a race; `act7-net-46` shows `<id>_lumen-api`) and removes the old `lumen-db`, which ends `Created`, not started:
  the database is down until another `up` (`act7-net-41`, `-42`).
- With `lumen_default` removed, `docker start lumen-db` and `docker compose restart` fail on the
  network mode too (`act7-net-43`, `-44`).
- **One full run of the half-recreated state** (`act7-net-45` to `-52`): `--force-recreate` with
  the stray attached leaves `0f4647e8ca53_lumen-api` `Created` next to the old `lumen-api`
  (`Exited`) and the old `lumen-web` (`Exited`); the stray out, `--force-recreate` exits 0 but ends
  with `lumen-api` `Created`; a plain `up -d` starts it (`Running` for the rest), `db` resolves, and
  `network rm lumen_default` works.
- `migrations` with a changed hash is recreated inside the rename plan (`Recreate`/`Recreated`
  right after `Network lumen Created`) and ends `Created` in state A (`act7-net-53` to `-55`).
- `docker start` and `docker compose start` work while `lumen_default` exists (`act7-net-56`,
  `-57`); once it is gone they fail on the network mode, as does `docker restart`
  (`act7-net-58`, `-59`).
- `up -d --wait api worker` fails on the removal (web attached) with exit 1 before any wait
  (`act7-net-60`).
- A plain `up -d` straight after the half-recreated state (`act7-net-61` to `-65`, run apart, so
  here the temporary-named container is `db`'s): both warnings, the old `lumen-db` stopped and
  removed, the rest started, exit 0, the temporary `fcc531a88cd4_lumen-db` left `Created`; with the
  stray out, another plain `up` starts it **under its temporary name**, and `db` resolves (it was
  recreated on `lumen` with its aliases). A recreation gives it back its name (`-80`, `-83`).
- From a temporary-named container left `Created` (the stray out), `--force-recreate` recreates it
  under its usual name and starts everything, exit 0 (`act7-net-66` to `-68`, a third run: here the
  temporary one was `redis`'s). `act7-net-69` to `-71` were meant to cover a temporary-named
  container already running, but the state did not hold one (see `-82` to `-84`).
- After the half-recreated state (`act7-net-72` to `-84`, two more runs; the temporary one was
  `db`'s): the old `lumen-web`, not recreated, is on `lumen` without aliases with `NetworkMode`
  `lumen_default` (`-73`); a plain `up` does not recreate it, it only starts it (`-74`, `-75`): a
  plain `up` recreates only a container not connected to a network the file gives it. With the
  temporary-named container running, from the API neither `web` nor `db` resolves (`-78`).
  `docker rm -f <12-hex>_lumen-db` and `up -d` create `lumen-db` under its name (`-79` to `-81`);
  `--force-recreate` with a temporary-named container running recreates everything under the usual
  names, exit 0 (`-82` to `-84`).
- Files 01 to 60 come from one run of the script (61 to 65 from a second run of its last scenario); races (which start fails first, the order of
  interleaved lines) differ between runs.
- nginx's answer when `web` cannot resolve `api` is in `capture-act7-nginx.sh` and
  `outputs/act7-nginx-*.txt`, with the reference config (`web/default.conf`): a 502 of 157 bytes
  and, on stderr just before its access line, the error line
  `[error] <pid>#<pid>: *<n> api could not be resolved (3: Host not found), client: …, server: , request: "GET /api/… HTTP/1.1", host: "…"`.
  It happens after the usual deploy (web left on `lumen_default`), keeps happening after the next
  plain `up` (the moved API has no names, `-05`) and in state C (`-06`, `-07`). The earlier
  stand-in of `act7-net-17` refused port 80; its cause was not looked into.

## Act 8, second batch (`capture-act8b.sh`, `outputs/act8b-*.txt`)

Engine 29.10.1 with the containerd image store and GNU `du` 9.11, in an isolated Docker-in-Docker
daemon (the daemon runs its own containerd there, so `/var/lib/docker/containerd` holds the content
store and snapshots that a host with the system containerd keeps in `/var/lib/containerd`).

- **A container's folder** (`-01` to `-06`, `-28` to `-30`): its `-json.log`, `config.v2.json` and
  `hostconfig.json` (both `600`), `hostname`, `hosts`, `resolv.conf`, `resolv.conf.hash`, and two
  folders, `checkpoints` and `mounts`. `mounts` is empty: with the default `private` IPC mode the
  container's `/dev/shm` is mounted only inside it. Without `-x`, `du` also walks each running
  container's root filesystem, mounted under `/var/lib/docker/rootfs/overlayfs/<id>`.
- **A bind mount** (`-07` to `-13`): 100 MB written into one counts nowhere in `system df` or
  `ps -s`; 50 MB written into the writable layer shows in both.
- **`rmi` of an image in use** (`-14` to `-23`): by tag, `(must be forced) - container <12> is using
its referenced image <12>`; by short or full ID, also with `-f`, `(cannot be forced) - image is
being used by running container <12>`; `rmi -f` by tag only untags, and its containers then show
  the image ID. With only a stopped user, by ID: `(must be forced) - image is being used by stopped
container <12>`.
- **A name nobody has** (`-24` to `-27`): Node prints `getaddrinfo ENOTFOUND db`; BusyBox
  `nslookup` answers `NXDOMAIN` twice (exit 1), musl `getent hosts` prints nothing (exit 2) and
  BusyBox `wget` says `bad address 'db:3306'`.

## Compose files edited badly (script v0.19)

`capture-compose-errors.sh` writes `outputs/edit-*.txt` with Compose v5.8.1: what
`docker compose config` answers to 40 edits of a small `compose.yaml` (no daemon needed; the temp
path is printed as `/srv/lumen`). Worth knowing:

- A root-level schema error has **two** spaces after `validating <path>:`.
- `name:` inside a service is `services.<s>.name false schema`; directly under `services:` it is
  `services.name must be a mapping`, without the `validating` prefix.
- The `networks:` block at the end of the file, indented, lands under `volumes:`.
- `networks:` / `default:` inside a service, without `name:`, is valid and changes nothing.
- A duplicate key: `yaml: construct errors: line 1: line 7: mapping key "X" already defined at line 6`.
- The order of the keys in `additional properties 'a', 'b' … not allowed` is not the file's.
- An empty `networks:` inside a service: `must be a array`. An unquoted `compress: true` is refused,
  an unquoted `max-file: 3` is not.
- `depends_on` in a loop: `dependency cycle detected: api -> db -> api`.

## `up` without `-d` (script v0.21)

`capture-attached-up.sh` writes `outputs/up-attached-*.txt` in an isolated Docker-in-Docker daemon (Engine 29.10.1, the Compose plugin of the `docker:29-dind` image, in a terminal). Worth knowing:

- Ctrl+C stops **what the `up` was attached to**: the whole project, or only the service named (its dependencies stay up). They stay down despite `unless-stopped`.
- It exits 0 and prints plain `Container X Stopping`/`Stopped` lines, dependents first, and each `X exited with code N`.
- The one-off jobs that already finished are in the `Attaching to` line too.
- The key `d` detaches and leaves everything running.
