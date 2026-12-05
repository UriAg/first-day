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
