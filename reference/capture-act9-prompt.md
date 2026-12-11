# Prompt: Act 9 captures (memory without limits)

Paste this to an agent on a machine that can run a **disposable** Ubuntu 24.04 VM.

---

You are capturing real Docker and Linux outputs for a teaching simulator. The repo is
<this repository's clone URL> (public). Everything in it is fictional; keep it that way.

## Safety first

Several captures **fill the machine's memory on purpose** and trigger the kernel's OOM killer.
Run them **only inside a disposable VM**, never on a host with anything you care about. If you
cannot get a VM, stop and say so.

## The VM

- Ubuntu Server 24.04 LTS (kernel 6.8), **8 GB RAM, no swap** (`sudo swapoff -a` and remove the
  swap line from `/etc/fstab`), 2 vCPUs, 20+ GB disk.
- Hostname `prod-01`. A sudo user for setup, plus a second user `dev` that is in the `docker`
  group but **not** in `adm`, `systemd-journal` or `sudo` (for C9-07).
- docker-ce 29.x and the Compose plugin 5.x from Docker's apt repository (cgroup v2, systemd cgroup
  driver, containerd image store). Record `docker version`, `docker compose version`,
  `uname -r`, `free -h` and `cat /proc/swaps` as the first section of the result file.

## Setup

1. `git clone <this repository's clone URL> first-day && cd first-day` (read-only: you will not
   commit or push anything).
2. Read `reference/README.md` and `reference/compose.yaml`: it is a small Lumen stack (nginx `web`,
   Node `api`/`worker`/`migrations`, `redis:7.2`, `mysql:8.0`). Add what you need for Act 9
   **without changing what existing captures rely on** (new files are better than edits):
   - a `recos` service: `node:20-alpine`, `CMD ["node", "server.js"]`, a tiny HTTP server whose
     leak is a `Map` that keeps a ~296 KB `Buffer` per request with a unique key (off the V8
     heap), plus an endpoint or env var to make it grow fast on demand;
   - for C9-03, a way to make MySQL 8.0 allocate memory at the moment the host runs out (for
     example a few connections running large sorts or a big `innodb_buffer_pool_size` resize), so
     a MySQL thread is likely the **invoker** while recos's `node` is the biggest process (the
     **victim**).
3. Write a script that runs every capture below. Run it, re-run single captures as needed.

## Captures (C9-xx)

Record exact text, which stream (stdout/stderr), exit code, and timing where asked.

- **C9-01** `free`, `free -m`, `free -h`: idle, and again with recos at ~6 GB. Confirm `used` =
  total − available on procps-ng 4.0.4.
- **C9-02** `docker stats --no-stream` with the unlimited recos climbing (two snapshots 30 s
  apart), and `docker stats --no-stream --format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}"`.
- **C9-03** A **global** OOM: let recos (no limit) grow until the kernel kills it while MySQL is
  allocating. Save the whole block from `sudo journalctl -k` and from `sudo dmesg -T` and plain
  `sudo dmesg`. Note: the invoker name (expected `connection`, a MySQL thread), the
  `oom-kill:constraint=…` line, `cpuset=`, the `Tasks state` header and rows, the `Out of memory:
Killed process …` line and `oom_reaper`. Repeat until the victim is recos's `node`.
- **C9-04** `docker inspect` of recos right after the kill (if you can catch it) and after its
  restart policy (`restart: unless-stopped`) brings it back: `State.OOMKilled`, `ExitCode`,
  `RestartCount`, `State.FinishedAt`, `State.StartedAt`.
- **C9-05** (optional) `docker events --filter event=oom` during a kill.
- **C9-06** On a running **unlimited** recos using ~700 MB:
  `docker update --memory 512m --memory-swap 512m <recos>`: CLI output, exit code, whether it
  dies at once, the kernel block (invoker expected `runc`, `GFP_KERNEL`, `oom_score_adj`,
  `cpuset=`, `memory: usage … limit … failcnt`). Also `docker update -m 512m <recos>` alone on a
  fresh unlimited container: the exact error, if any.
- **C9-07** As `dev` (no sudo, not in `adm`): `dmesg`, `journalctl -k`, `journalctl`,
  `cat /var/log/kern.log`, `grep oom /var/log/kern.log`, `tail /var/log/kern.log`: texts,
  streams, exit codes. Also `ls -l /var/log/kern.log` and two raw lines of it (its prefix format).
- **C9-09** In `node:20-alpine`: `node -e 'console.log(v8.getHeapStatistics().heap_size_limit)'`
  with `-m 256m`, `-m 512m` and no limit.
- **C9-10** With `mem_limit` added to every service (db and redis too), from the project folder:
  `docker compose up -d --no-deps web api worker recos` (all lines, order, total time, and how
  long `curl http://localhost/` fails while web and api are swapped); then, from the original file
  again, `docker compose up -d web api worker recos` **without** `--no-deps` (does it recreate db
  and redis?); then a plain `docker compose up -d` (what is recreated, are dependents restarted?).
- **C9-11** (optional) `sudo journalctl -k` lines when a container starts on a user bridge.
- **C9-12** A Buffer cache in Node 20 past 2 GB with `process.memoryUsage()` printed (no heap
  abort expected). And a pure heap leak (`const a=[]; for(;;) a.push(new Array(1e6).fill(1))`) in
  `docker run -m 256m node:20-alpine node -e '…'` with node as PID 1: the `FATAL ERROR` text and
  the container's exit code.
- **C9-13** `sudo journalctl -k` header lines, `--grep OOM` vs `--grep oom` (case rule),
  `--no-pager`.
- **C9-14** A **cgroup** OOM (recos with `mem_limit: 512m` reaching it naturally): the full block
  (`memory: usage … limit … failcnt`, `swap:` line, `Memory cgroup stats for …`, invoker).
- **C9-15** `docker compose up -d` with an image tag that exists neither locally nor on Docker Hub
  (e.g. `lumen-recos:f2d7a60` before building it): full output and exit code.
- **C9-16** The error a Node client (the api) logs when calling recos while recos is in a policy
  restart: `ENOTFOUND` or `ECONNREFUSED`, exact line.
- **C9-17** `docker stop` and a Compose recreation of recos with `CMD ["node", "server.js"]`,
  without and with `process.on('SIGTERM', () => process.exit(0))`: time taken and exit code.
- **C9-18** `sudo journalctl` (without `-k`) around a container OOM kill: systemd's scope line and
  what else `sudo journalctl | grep -i oom` shows.

## The result: one file

Put everything in **one file, `act9-captures.md`**, and give it to the user. Nothing else: no
commits, no pushes, no edits to the repo.

- One section per capture, titled with its id (`## C9-03 — global OOM`). In each: the exact
  command, its full output in a code block (say which part is stdout and which is stderr), the
  exit code, and timings where asked.
- Under each section, one line: **matches** the expectation above, or **differs**, and how.
- At the end, the script you used, in a code block, so the captures can be repeated.
- **No real data:** replace any real hostname, username, IP outside the VM's private range, home
  path or machine ID with the course's names (`prod-01`, `dev`, `/srv/lumen`). Keep the format.
- If a capture cannot be done, keep its section and say why and what you tried.
