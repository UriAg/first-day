/**
 * The host kernel's log and the few kernel facts the chapters see (Act 9, P9-3): an append-only
 * list of messages, stamped to the microsecond, and the lines the kernel writes when a container
 * joins or leaves a bridge and when the OOM killer kills one. Rendered four ways: the journal
 * (`journalctl -k`), `dmesg -T`, plain `dmesg` (seconds since boot) and rsyslog's `kern.log`.
 *
 * Every OOM block is printed whole, as captured on Ubuntu 24.04's 6.8 kernel (D193,
 * reference/outputs/act9-03, act9-06, act9-14): the call trace, `Mem-Info` (global) or the
 * cgroup's counters, the process table, the `oom-kill:` line and the kill line. The numbers
 * come from the world at that moment; the call traces and registers are the captured ones. No
 * `oom_reaper:` line: none of the kills captured on this kernel printed one.
 *
 * The process table lists what a real server has: Ubuntu's daemons (fixed implementation data),
 * one `containerd-shim` per container, the `docker-proxy` processes of published ports and the
 * containers' own processes, with what each uses now.
 */
import { hexId } from './format';
import { hostOf } from './memory';
import { containerMemory } from './hostmem';
import { memorySwapOf } from './memory';
import type { Behaviors, Container, DockerWorld, KernelMessage, KernelState } from './types';

// --- The kernel and the machine (implementation data, consistent with Ubuntu 24.04 in Dec 2025) ---

// The release prod-01's SSH banner and nginx's start line already print (Acts 1-8).
export const KERNEL_RELEASE = '6.8.0-49-generic';
export const KERNEL_BUILD = '#49-Ubuntu';
const HARDWARE =
  'Hardware name: QEMU Standard PC (i440FX + PIIX, 1996), BIOS 1.16.2-debian-1.16.2-1 04/01/2014';

/**
 * The first lines of the boot, as Ubuntu's kernel prints them (C9-13, with this kernel's build).
 * TODO(reference): the rest of a boot's lines; the simulator keeps only these.
 */
const BOOT_LINES = [
  `Linux version ${KERNEL_RELEASE} (buildd@lcy02-amd64-064) (x86_64-linux-gnu-gcc-13 (Ubuntu 13.3.0-6ubuntu2~24.04) 13.3.0, GNU ld (GNU Binutils for Ubuntu) 2.42) ${KERNEL_BUILD} SMP PREEMPT_DYNAMIC Mon Nov  4 02:06:24 UTC 2024 (Ubuntu 6.8.0-49.49-generic 6.8.12)`,
  `Command line: BOOT_IMAGE=/vmlinuz-${KERNEL_RELEASE} root=LABEL=cloudimg-rootfs ro console=tty1 console=ttyS0`,
  'KERNEL supported cpus:',
  '  Intel GenuineIntel',
  '  AMD AuthenticAMD',
  '  Hygon HygonGenuine',
  '  Centaur CentaurHauls',
  '  zhaoxin   Shanghai  ',
];

/** A kernel that booted at `boot`, with its first lines; PIDs from `pids`. */
export function newKernel(boot: number, pids: KernelState['pids']): KernelState {
  return {
    boot,
    messages: BOOT_LINES.map((text) => ({ us: boot * 1000, source: 'kernel', text })),
    pids,
    ports: {},
  };
}

// --- Appending ---

/** Appends messages (in order) to the world's kernel log. */
export function appendKernel(world: DockerWorld, messages: KernelMessage[]): DockerWorld {
  if (!world.kernel || !messages.length) return world;
  return {
    ...world,
    kernel: { ...world.kernel, messages: [...world.kernel.messages, ...messages] },
  };
}

/** Stamps `texts` from the microsecond `start` on, a few microseconds apart (as printk does). */
function stamped(start: number, texts: string[], source = 'kernel', step = 3): KernelMessage[] {
  return texts.map((text, i) => ({ us: start + i * step, source, text }));
}

/** The microsecond of a moment `t` (ms), with deterministic sub-millisecond digits. */
export function microsOf(t: number, salt: string): number {
  const micros = Number.parseInt(hexId(`us/${salt}/${t}`).slice(0, 6), 16) % 1000;
  return Math.floor(t) * 1000 + micros;
}

/** The last microsecond used, so new lines never go before what is already there. */
function after(world: DockerWorld, us: number): number {
  const last = world.kernel?.messages.at(-1)?.us ?? 0;
  return Math.max(us, last + 1);
}

// --- PIDs ---

/** The PID the host's counter is at at time `t` (see `KernelState.pids`). */
export function pidAt(kernel: KernelState, t: number): number {
  const { at, next, rate } = kernel.pids;
  return next + Math.floor((Math.max(0, t - at) / 1000) * rate);
}

/** PIDs a container's start takes: its shim, runc's helpers, the process, its threads… */
const START_PIDS = 160;
/** Where in a start's block the main process lands (after the shim and runc's helpers). */
const PROCESS_OFFSET = 24;

/** Takes the PIDs of a container start at `t`: returns the main process's PID and the kernel. */
export function allocateStart(
  kernel: KernelState,
  t: number,
): { pid: number; kernel: KernelState } {
  const first = pidAt(kernel, t);
  return {
    pid: first + PROCESS_OFFSET,
    kernel: { ...kernel, pids: { ...kernel.pids, at: t, next: first + START_PIDS } },
  };
}

// --- Bridges and veths (C9-11) ---

/** The Linux bridge of a Docker network: `docker0` for the default one, `br-<id>` for the rest. */
export function bridgeOf(world: DockerWorld, network: string): string | undefined {
  if (network === 'host' || network === 'none') return undefined;
  if (network === 'bridge') return 'docker0';
  const found = world.networks.find((n) => n.name === network);
  if (!found || found.driver !== 'bridge') return undefined;
  return `br-${found.id.slice(0, 12)}`;
}

const vethName = (seed: string) => `veth${hexId(seed).slice(0, 7)}`;

/** The kernel's lines when the container's network comes up: its veth joins the bridge. */
export function attachContainer(world: DockerWorld, c: Container, t: number): DockerWorld {
  const kernel = world.kernel;
  const network = c.config.networks[0]?.name ?? 'bridge';
  const bridge = bridgeOf(world, network);
  if (!kernel || !bridge) return world;
  const ports = kernel.ports ?? {};
  const taken = new Set(
    Object.entries(ports)
      .filter(([id, p]) => id !== c.id && p.bridge === bridge)
      .map(([, p]) => p.port),
  );
  let port = 1;
  while (taken.has(port)) port++;
  const veth = vethName(`veth/${c.id}/${t}`);
  const peer = vethName(`peer/${c.id}/${t}`);
  const at = `${bridge}: port ${port}(${veth})`;
  const lines = [
    `${at} entered blocking state`,
    `${at} entered disabled state`,
    `${veth}: entered allmulticast mode`,
    `${veth}: entered promiscuous mode`,
    `eth0: renamed from ${peer}`,
    `${at} entered blocking state`,
    `${at} entered forwarding state`,
  ];
  const next: DockerWorld = {
    ...world,
    kernel: { ...kernel, ports: { ...ports, [c.id]: { bridge, port, veth } } },
  };
  return appendKernel(next, stamped(after(next, microsOf(t, `up/${c.id}`)), lines, 'kernel', 40));
}

/** The kernel's lines when the container's network goes: its veth leaves the bridge. */
export function detachContainer(world: DockerWorld, c: Container, t: number): DockerWorld {
  const kernel = world.kernel;
  const attached = kernel?.ports?.[c.id];
  if (!kernel || !attached) return world;
  const { bridge, port, veth } = attached;
  const at = `${bridge}: port ${port}(${veth})`;
  const lines = [
    `${at} entered disabled state`,
    `${vethName(`down/${c.id}/${t}`)}: renamed from eth0`,
    `${at} entered disabled state`,
    `${veth} (unregistering): left allmulticast mode`,
    `${veth} (unregistering): left promiscuous mode`,
    `${at} entered disabled state`,
  ];
  const ports = Object.fromEntries(
    Object.entries(kernel.ports ?? {}).filter(([id]) => id !== c.id),
  );
  const next: DockerWorld = { ...world, kernel: { ...kernel, ports } };
  return appendKernel(next, stamped(after(next, microsOf(t, `down/${c.id}`)), lines, 'kernel', 40));
}

// --- systemd's lines for a container's scope (C9-18) ---

const scope = (c: Container) => `docker-${c.id}.scope`;

/** `systemd[1]: Started docker-<id>.scope - libcontainer container <id>.` */
export function scopeStarted(world: DockerWorld, c: Container, t: number): DockerWorld {
  if (!world.kernel) return world;
  const us = after(world, microsOf(t, `scope-up/${c.id}`));
  return appendKernel(world, [
    { us, source: 'systemd[1]', text: `Started ${scope(c)} - libcontainer container ${c.id}.` },
  ]);
}

/** The scope ends with its process; an OOM kill gets systemd's own line first. */
export function scopeStopped(
  world: DockerWorld,
  c: Container,
  t: number,
  oom: boolean,
): DockerWorld {
  if (!world.kernel) return world;
  const texts = [
    ...(oom ? [`${scope(c)}: A process of this unit has been killed by the OOM killer.`] : []),
    `${scope(c)}: Deactivated successfully.`,
  ];
  return appendKernel(
    world,
    stamped(after(world, microsOf(t, `scope-down/${c.id}`)), texts, 'systemd[1]', 210),
  );
}

// --- Processes, as the OOM killer's table lists them ---

export interface TaskRow {
  pid: number;
  uid: number;
  tgid: number;
  totalVm: number;
  rss: number;
  anon: number;
  file: number;
  shmem: number;
  pgtables: number;
  swap: number;
  adj: number;
  comm: string;
  /** The container it belongs to (undefined for the host's own processes). */
  container?: string;
}

const row = (
  pid: number,
  uid: number,
  totalVm: number,
  anon: number,
  file: number,
  pgtables: number,
  adj: number,
  comm: string,
): TaskRow => ({
  pid,
  uid,
  tgid: pid,
  totalVm,
  rss: anon + file,
  anon,
  file,
  shmem: 0,
  pgtables,
  swap: 0,
  adj,
  comm,
});

/**
 * Ubuntu 24.04 server's own processes (C9-03, without the capture's own tools), with dockerd and
 * containerd as the script gives them. Implementation data.
 */
const SYSTEM_TASKS: TaskRow[] = [
  row(300, 0, 18765, 288, 797, 143360, -250, 'systemd-journal'),
  row(356, 0, 72240, 4576, 2176, 110592, -1000, 'multipathd'),
  row(367, 0, 6495, 640, 640, 77824, -1000, 'systemd-udevd'),
  row(471, 991, 5401, 544, 736, 90112, 0, 'systemd-resolve'),
  row(474, 996, 22759, 224, 768, 86016, 0, 'systemd-timesyn'),
  row(612, 998, 5638, 288, 736, 81920, 0, 'systemd-network'),
  row(660, 0, 1807, 32, 544, 57344, 0, 'cron'),
  row(661, 101, 2483, 224, 896, 65536, -900, 'dbus-daemon'),
  row(665, 989, 77045, 224, 864, 98304, 0, 'polkitd'),
  row(671, 0, 4543, 288, 768, 77824, 0, 'systemd-logind'),
  row(673, 0, 117243, 512, 928, 143360, 0, 'udisksd'),
  row(691, 0, 1538, 32, 448, 53248, 0, 'agetty'),
  row(706, 0, 1527, 32, 416, 53248, 0, 'agetty'),
  row(729, 0, 27504, 2336, 864, 114688, 0, 'unattended-upgr'),
  row(732, 0, 98025, 512, 864, 135168, 0, 'ModemManager'),
  row(742, 102, 55629, 384, 832, 86016, 0, 'rsyslogd'),
  row(812, 0, 614322, 18120, 2923, 389120, -999, 'containerd'),
  row(955, 0, 659201, 21460, 3416, 503808, -500, 'dockerd'),
  row(1081, 0, 3007, 256, 608, 69632, -1000, 'sshd'),
];

/** The user a container's process runs as on the host. */
function uidOf(user: string): number {
  const name = user.split(':')[0] ?? '';
  if (name === '' || name === 'root') return 0;
  if (/^\d+$/.test(name)) return Number(name);
  return { node: 1000, nginx: 101, mysql: 999, redis: 999 }[name] ?? 1000;
}

/** Small deterministic variation for implementation data. */
const vary = (seed: string, span: number) =>
  Number.parseInt(hexId(`vary/${seed}`).slice(0, 6), 16) % span;

/** What the kernel calls a container's main process (TASK_COMM_LEN: 15 characters). */
export function commOf(behaviors: Behaviors, c: Container): string {
  const own = c.behavior ? behaviors[c.behavior]?.process?.comm : undefined;
  if (own) return own;
  const program = c.config.cmd[0] ?? c.config.entrypoint[0] ?? 'sh';
  return (program.split('/').pop() ?? program).slice(0, 15);
}

/** The thread name the kernel prints when one of this container's threads asks for memory. */
export function threadOf(behaviors: Behaviors, c: Container): string {
  return (c.behavior ? behaviors[c.behavior]?.process?.thread : undefined) ?? commOf(behaviors, c);
}

const pages = (bytes: number) => Math.round(bytes / 4096);

/** Page tables grow with what a process maps (implementation data fitted to C9-03). */
const pgtablesFor = (rssPages: number, base: number) =>
  Math.ceil((base + rssPages * 7.9) / 4096) * 4096;

/** The rows of one running container: its shim, its proxies, its process (and workers). */
export function containerTasks(world: DockerWorld, behaviors: Behaviors, c: Container): TaskRow[] {
  if (c.state.status !== 'running' && c.state.status !== 'paused') return [];
  const pid = c.state.pid;
  const memory = containerMemory(world, behaviors, c);
  const own = c.behavior ? behaviors[c.behavior]?.process : undefined;
  const comm = commOf(behaviors, c);
  const uid = own?.uid ?? uidOf(c.config.user);
  const seed = `${c.id}/${c.state.startedAt}`;
  const rows: TaskRow[] = [
    row(
      pid - PROCESS_OFFSET + 1,
      0,
      317012 + vary(`${seed}/shim`, 80),
      880 + vary(`${seed}/shim-rss`, 240),
      0,
      118784 + 4096 * vary(`${seed}/shim-pt`, 4),
      -998,
      'containerd-shim',
    ),
  ];
  const workers =
    own?.workers === 'cpus'
      ? hostOf(world).cpus
      : typeof own?.workers === 'number'
        ? own.workers
        : 0;
  const filePages: Record<string, number> = {
    node: 2033,
    mysqld: 2398,
    'redis-server': 567,
    nginx: 502,
  };
  const vmOverhead: Record<string, number> = {
    node: 259434,
    mysqld: 533594,
    'redis-server': 11095,
    nginx: 2099,
  };
  const total = pages(memory);
  // nginx's workers share the work: the master keeps about half.
  const mainPages = workers ? Math.max(1, Math.round(total * (own?.mainShare ?? 0.6))) : total;
  const file = Math.min(own?.filePages ?? filePages[comm] ?? 600, Math.max(1, mainPages - 1));
  const anon = Math.max(0, mainPages - file);
  const overhead = own?.vmPages ?? (vmOverhead[comm] ?? 40000) + vary(`${seed}/vm`, 26000);
  const pgtables =
    own?.pgtables ??
    (own?.pgtablesPerPage !== undefined
      ? Math.ceil((mainPages * own.pgtablesPerPage) / 4096) * 4096
      : pgtablesFor(mainPages, comm === 'node' ? 700_000 : 60_000));
  rows.push({
    ...row(pid, uid, mainPages + overhead, anon, file, pgtables, 0, comm),
    container: c.id,
  });
  for (let i = 0; i < workers; i++) {
    const wp = Math.max(1, Math.round((total - mainPages) / workers));
    rows.push({
      ...row(
        pid + 104 + i,
        own?.workerUid ?? uid,
        wp + 2047,
        Math.max(0, wp - 32),
        Math.min(32, wp),
        57344,
        0,
        comm,
      ),
      container: c.id,
    });
  }
  // One proxy per published address family (IPv4 and IPv6 for 0.0.0.0).
  let proxy = pid + 46;
  for (const binding of c.config.ports) {
    const families = binding.hostIp === '0.0.0.0' ? 2 : 1;
    for (let f = 0; f < families; f++) {
      rows.push(
        row(
          proxy,
          0,
          418323 + vary(`${seed}/proxy/${proxy}`, 20000),
          288,
          384 + 32 * f,
          155648,
          -500,
          'docker-proxy',
        ),
      );
      proxy += 7;
    }
  }
  return rows;
}

/** Every process the OOM killer would list now, by PID. */
export function taskTable(world: DockerWorld, behaviors: Behaviors): TaskRow[] {
  const rows = [...SYSTEM_TASKS];
  for (const c of world.containers) rows.push(...containerTasks(world, behaviors, c));
  return rows.sort((a, b) => a.pid - b.pid);
}

const TASKS_HEADER = [
  'Tasks state (memory values in pages):',
  '[  pid  ]   uid  tgid total_vm      rss rss_anon rss_file rss_shmem pgtables_bytes swapents oom_score_adj name',
];

const pad = (value: number | string, width: number) => String(value).padStart(width);

/** `dump_task`'s line (6.8): `[%7d] %5d %5d %8lu %8lu %8lu %8lu %9lu %8ld %8lu         %5hd %s`. */
export function taskLine(r: TaskRow): string {
  return (
    `[${pad(r.pid, 7)}] ${pad(r.uid, 5)} ${pad(r.tgid, 5)} ${pad(r.totalVm, 8)} ${pad(r.rss, 8)}` +
    ` ${pad(r.anon, 8)} ${pad(r.file, 8)} ${pad(r.shmem, 9)} ${pad(r.pgtables, 8)} ${pad(r.swap, 8)}` +
    `         ${pad(r.adj, 5)} ${r.comm}`
  );
}

/** The kill line's figures, from the victim's row. */
const killFigures = (r: TaskRow) =>
  `Killed process ${r.pid} (${r.comm}) total-vm:${r.totalVm * 4}kB, anon-rss:${r.anon * 4}kB, file-rss:${r.file * 4}kB, shmem-rss:${r.shmem * 4}kB, UID:${r.uid} pgtables:${r.pgtables / 1024}kB oom_score_adj:${r.adj}`;

/** The OOM killer's score: resident pages, swap and page tables, moved by `oom_score_adj`. */
function badness(r: TaskRow, totalPages: number): number {
  if (r.adj <= -1000) return -Infinity;
  return r.rss + r.swap + r.pgtables / 4096 + (r.adj * totalPages) / 1000;
}

// --- The captured call traces (D193) ---

const GLOBAL_TRACE = [
  ' dump_stack_lvl+0x76/0xa0',
  ' dump_stack+0x10/0x20',
  ' dump_header+0x49/0x210',
  ' oom_kill_process+0x118/0x280',
  ' ? oom_evaluate_task+0x143/0x1e0',
  ' out_of_memory+0x103/0x350',
  ' __alloc_pages_may_oom+0x10c/0x1d0',
  ' __alloc_pages_slowpath.constprop.0+0x4d9/0xa70',
  ' __alloc_pages+0x31f/0x350',
  ' alloc_pages_mpol+0x91/0x210',
  ' alloc_pages+0x5b/0xd0',
  ' folio_alloc+0x15/0x40',
  ' filemap_alloc_folio+0xf4/0x100',
  ' __filemap_get_folio+0x199/0x2e0',
  ' filemap_fault+0x15c/0x8e0',
  ' __do_fault+0x3d/0x190',
  ' do_read_fault+0x133/0x200',
  ' do_fault+0xf0/0x260',
  ' handle_pte_fault+0x114/0x1d0',
  ' __handle_mm_fault+0x654/0x790',
  ' handle_mm_fault+0x18a/0x380',
  ' do_user_addr_fault+0x169/0x670',
  ' exc_page_fault+0x83/0x1b0',
  ' asm_exc_page_fault+0x27/0x30',
  'RIP: 0033:0x7066f4935817',
  'Code: Unable to access opcode bytes at 0x7066f49357ed.',
  'RSP: 002b:00007066c840c7e8 EFLAGS: 00010246',
  'RAX: 0000706672307485 RBX: 0000000004f2df2b RCX: 0000000014dc9361',
  'RDX: fffffffffffffffd RSI: 000070666246c030 RDI: 0000706672307485',
  'RBP: 00007066c840c830 R08: 00007066c002fcc8 R09: 0000000000000000',
  'R10: 0000000000000022 R11: 0000000000000246 R12: 00007066c0030360',
  'R13: 00007066c002fcc8 R14: 0000000000000001 R15: 0000000014dc9380',
];

const LIMIT_TRACE = [
  ' dump_stack_lvl+0x76/0xa0',
  ' dump_stack+0x10/0x20',
  ' dump_header+0x49/0x210',
  ' oom_kill_process+0x118/0x280',
  ' out_of_memory+0x103/0x350',
  ' mem_cgroup_out_of_memory+0x145/0x170',
  ' try_charge_memcg+0x6d6/0x7d0',
  ' ? vma_alloc_folio+0x7a/0xd0',
  ' __mem_cgroup_charge+0x45/0xc0',
  ' do_anonymous_page+0xb2/0x430',
  ' handle_pte_fault+0x1cb/0x1d0',
  ' __handle_mm_fault+0x654/0x790',
  ' handle_mm_fault+0x18a/0x380',
  ' do_user_addr_fault+0x169/0x670',
  ' exc_page_fault+0x83/0x1b0',
  ' asm_exc_page_fault+0x27/0x30',
  'RIP: 0033:0x70ca8f5ff68a',
  'Code: 48 89 44 17 c9 48 89 44 17 d1 48 89 44 17 d9 48 89 f8 c3 f7 c7 0f 00 00 00 49 89 f8 48 89 44 17 f8 48 89 d1 75 0b 48 c1 e9 03 <f3> 48 ab 4c 89 c0 c3 31 d2 29 fa 83 e2 0f 48 89 07 48 89 47 08 48',
  'RSP: 002b:00007fffae64a908 EFLAGS: 00010206',
  'RAX: b2b2b2b2b2b2b2b2 RBX: 00007fffae64aa50 RCX: 0000000000000556',
  'RDX: 000000000004a000 RSI: 00000000000000b2 RDI: 000070ca6d134000',
  'RBP: 00007fffae64a930 R08: 000070ca6d0ecab0 R09: 00007fffae64aa58',
  'R10: 000016d13e8c04e9 R11: 0000000000000000 R12: 0000000000000000',
  'R13: 000000000004a000 R14: 0000000000000018 R15: 00007fffae64aa50',
];

const UPDATE_TRACE = [
  ' dump_stack_lvl+0x76/0xa0',
  ' dump_stack+0x10/0x20',
  ' dump_header+0x49/0x210',
  ' oom_kill_process+0x118/0x280',
  ' out_of_memory+0x103/0x350',
  ' mem_cgroup_out_of_memory+0x145/0x170',
  ' memory_max_write+0x11c/0x1f0',
  ' cgroup_file_write+0x8a/0x1b0',
  ' ? __check_object_size.part.0+0x72/0x150',
  ' kernfs_fop_write_iter+0x163/0x1f0',
  ' vfs_write+0x2a4/0x470',
  ' ksys_write+0x73/0x100',
  ' __x64_sys_write+0x19/0x30',
  ' x64_sys_call+0x7e/0x25a0',
  ' do_syscall_64+0x87/0x180',
  ' ? mntput_no_expire+0x51/0x270',
  ' ? __x64_sys_fcntl+0xba/0xe0',
  ' ? arch_exit_to_user_mode_prepare.isra.0+0x1a/0xe0',
  ' ? syscall_exit_to_user_mode+0x43/0x1e0',
  ' ? do_syscall_64+0x94/0x180',
  ' ? do_filp_open+0xaf/0x170',
  ' ? putname+0x5b/0x80',
  ' ? do_sys_openat2+0x9f/0xe0',
  ' ? arch_exit_to_user_mode_prepare.isra.0+0x1a/0xe0',
  ' ? syscall_exit_to_user_mode+0x43/0x1e0',
  ' ? do_syscall_64+0x94/0x180',
  ' ? clear_bhb_loop+0x30/0x80',
  ' ? clear_bhb_loop+0x30/0x80',
  ' ? clear_bhb_loop+0x30/0x80',
  ' entry_SYSCALL_64_after_hwframe+0x78/0x80',
  'RIP: 0033:0x70fcf891c844',
  'Code: c7 00 16 00 00 00 b8 ff ff ff ff c3 66 2e 0f 1f 84 00 00 00 00 00 f3 0f 1e fa 80 3d 05 f8 0e 00 00 74 13 b8 01 00 00 00 0f 05 <48> 3d 00 f0 ff ff 77 54 c3 0f 1f 00 55 48 89 e5 48 83 ec 20 48 89',
  'RSP: 002b:00007fff09824eb8 EFLAGS: 00000202 ORIG_RAX: 0000000000000001',
  'RAX: ffffffffffffffda RBX: 000000000000000a RCX: 000070fcf891c844',
  'RDX: 000000000000000a RSI: 00007fff09825100 RDI: 0000000000000042',
  'RBP: 00007fff09824ee0 R08: 000070fcf8a03228 R09: 0000000000000000',
  'R10: 0000000000000000 R11: 0000000000000202 R12: 000000000000000a',
  'R13: 00007fff09825100 R14: 00005e28a4c40a60 R15: 000000000000000a',
];

const header = (comm: string, gfp: string, cpu: number, pid: number, trace: string[]) => [
  `${comm} invoked oom-killer: gfp_mask=${gfp}, order=0, oom_score_adj=0`,
  `CPU: ${cpu} PID: ${pid} Comm: ${comm} Not tainted ${KERNEL_RELEASE} ${KERNEL_BUILD}`,
  HARDWARE,
  'Call Trace:',
  ' <TASK>',
  ...trace,
  ' </TASK>',
];

// --- Mem-Info (the global block), from the host's memory at the kill ---

/** The zones of an x86-64 VM: DMA (16 MB), DMA32 (to 4 GB) and Normal (the rest). */
function zones(memTotalKb: number) {
  const pagesRam = 2 ** Math.ceil(Math.log2(memTotalKb * 1024)) / 4096 - 134;
  const dma = { present: 15992, managed: 15360 };
  const dma32 = { present: 3129192, managed: 3063656 };
  const normal = {
    present: pagesRam * 4 - dma.present - dma32.present,
    managed: memTotalKb - dma.managed - dma32.managed,
  };
  return { pagesRam, dma, dma32, normal };
}

/** A zone's buddy list adding up to about `kb`: `N*4kB (UME) … = TOTALkB`. */
function buddy(kb: number, seed: string): string {
  const sizes = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];
  const types = ['UME', 'UME', 'UME', 'UE', 'UME', 'UE', 'UE', 'UME', 'M', 'M', 'M'];
  const weights = [0.03, 0.06, 0.1, 0.13, 0.16, 0.18, 0.13, 0.09, 0.05, 0.04, 0.03];
  let total = 0;
  const parts = sizes.map((size, i) => {
    const count = Math.max(
      0,
      Math.floor(((weights[i] ?? 0) * kb) / size) - (vary(`${seed}/${i}`, 3) === 0 ? 1 : 0),
    );
    total += count * size;
    return `${count}*${size}kB${count ? ` (${types[i]})` : ''}`;
  });
  return `${parts.join(' ')} = ${total}kB`;
}

function memInfo(world: DockerWorld, rows: TaskRow[], seed: string): string[] {
  const host = hostOf(world);
  const ram = host.ram;
  const totalKb = Math.round(host.memory / 1024);
  const z = zones(totalKb);
  const minFree = 67584;
  const share = (managed: number) => Math.round((minFree * managed) / totalKb);
  const mins = {
    dma: share(z.dma.managed),
    dma32: share(z.dma32.managed),
    normal: share(z.normal.managed),
  };
  const free = {
    dma: 14784,
    dma32: Math.round(mins.dma32 * 1.07),
    normal: Math.round(mins.normal * 0.74),
  };
  const anonPages = rows.reduce((n, r) => n + r.anon, 0) + 9000;
  const activeAnon = Math.round(anonPages * 0.822);
  const inactiveAnon = anonPages - activeAnon;
  const shmem = Math.round((ram?.shared ?? 12 * 1024 * 1024) / 4096);
  const pagetables = Math.round(rows.reduce((n, r) => n + r.pgtables, 0) / 4096);
  const freePages = Math.round((free.dma + free.dma32 + free.normal) / 4);
  const dma32Anon = Math.round(
    activeAnon * 4 * (z.dma32.managed / (z.dma32.managed + z.normal.managed)),
  );
  const dma32Inactive = Math.round(inactiveAnon * 4 * 0.21);
  const reserve = (managed: number) => Math.round((managed / 4 / 256) * 0.99);
  const r32 = reserve(z.dma32.managed);
  const rN = reserve(z.normal.managed);
  return [
    'Mem-Info:',
    [
      `active_anon:${activeAnon} inactive_anon:${inactiveAnon} isolated_anon:0`,
      ' active_file:0 inactive_file:103 isolated_file:0',
      ' unevictable:6823 dirty:0 writeback:0',
      ' slab_reclaimable:7614 slab_unreclaimable:27925',
      ` mapped:2192 shmem:${shmem} pagetables:${pagetables}`,
      ' sec_pagetables:0 bounce:0',
      ' kernel_misc_reclaimable:0',
      ` free:${freePages} free_pcp:2035 free_cma:0`,
    ].join('\n'),
    `Node 0 active_anon:${activeAnon * 4}kB inactive_anon:${inactiveAnon * 4}kB active_file:0kB inactive_file:412kB unevictable:27292kB isolated(anon):0kB isolated(file):0kB mapped:8768kB dirty:0kB writeback:0kB shmem:${shmem * 4}kB shmem_thp:0kB shmem_pmdmapped:0kB anon_thp:0kB writeback_tmp:0kB kernel_stack:9216kB pagetables:${pagetables * 4}kB sec_pagetables:0kB all_unreclaimable? yes`,
    `Node 0 DMA free:${free.dma}kB boost:0kB min:${mins.dma}kB low:${Math.round(mins.dma * 1.25)}kB high:${Math.round(mins.dma * 1.5)}kB reserved_highatomic:0KB active_anon:0kB inactive_anon:0kB active_file:0kB inactive_file:0kB unevictable:0kB writepending:0kB present:${z.dma.present}kB managed:${z.dma.managed}kB mlocked:0kB bounce:0kB free_pcp:0kB local_pcp:0kB free_cma:0kB`,
    `lowmem_reserve[]: 0 ${r32} ${r32 + rN} ${r32 + rN} ${r32 + rN}`,
    `Node 0 DMA32 free:${free.dma32}kB boost:0kB min:${mins.dma32}kB low:${Math.round(mins.dma32 * 1.25)}kB high:${Math.round(mins.dma32 * 1.5)}kB reserved_highatomic:0KB active_anon:${dma32Anon}kB inactive_anon:${dma32Inactive}kB active_file:16kB inactive_file:164kB unevictable:0kB writepending:0kB present:${z.dma32.present}kB managed:${z.dma32.managed}kB mlocked:0kB bounce:0kB free_pcp:8kB local_pcp:8kB free_cma:0kB`,
    `lowmem_reserve[]: 0 0 ${rN} ${rN} ${rN}`,
    `Node 0 Normal free:${free.normal}kB boost:0kB min:${mins.normal}kB low:${Math.round(mins.normal * 1.25)}kB high:${Math.round(mins.normal * 1.5)}kB reserved_highatomic:0KB active_anon:${activeAnon * 4 - dma32Anon}kB inactive_anon:${inactiveAnon * 4 - dma32Inactive}kB active_file:156kB inactive_file:84kB unevictable:27292kB writepending:0kB present:${z.normal.present}kB managed:${z.normal.managed}kB mlocked:27292kB bounce:0kB free_pcp:8132kB local_pcp:72kB free_cma:0kB`,
    'lowmem_reserve[]: 0 0 0 0 0',
    'Node 0 DMA: 0*4kB 0*8kB 0*16kB 0*32kB 1*64kB (U) 1*128kB (U) 1*256kB (U) 0*512kB 0*1024kB 1*2048kB (M) 3*4096kB (M) = 14784kB',
    `Node 0 DMA32: ${buddy(free.dma32, `${seed}/dma32`)}`,
    `Node 0 Normal: ${buddy(free.normal, `${seed}/normal`)}`,
    'Node 0 hugepages_total=0 hugepages_free=0 hugepages_surp=0 hugepages_size=1048576kB',
    'Node 0 hugepages_total=0 hugepages_free=0 hugepages_surp=0 hugepages_size=2048kB',
    `${shmem + 103 + 156} total pagecache pages`,
    '0 pages in swap cache',
    `Free swap  = ${Math.round(host.swap / 1024)}kB`,
    `Total swap = ${Math.round(host.swap / 1024)}kB`,
    `${z.pagesRam} pages RAM`,
    '0 pages HighMem/MovableOnly',
    `${z.pagesRam - Math.round(totalKb / 4)} pages reserved`,
    '0 pages hwpoisoned',
  ];
}

// --- The cgroup's counters (C9-06, C9-14), from what the container uses ---

function cgroupStats(usageBytes: number, pgtables: number, seed: string): string[] {
  const kernelStack = 114688;
  const slabReclaimable = 94248 + vary(`${seed}/sr`, 12000);
  const slabUnreclaimable = 250448 + vary(`${seed}/su`, 6000);
  const slab = slabReclaimable + slabUnreclaimable;
  const vmalloc = 16384;
  const kernel = pgtables + kernelStack + slab + vmalloc;
  const anon = Math.max(0, Math.floor((usageBytes - kernel) / 4096) * 4096);
  const activeAnon = 4096 * (1 + vary(`${seed}/aa`, 400));
  const scan = 400 + vary(`${seed}/scan`, 1200);
  const counters: [string, number][] = [
    ['anon', anon],
    ['file', 0],
    ['kernel', kernel],
    ['kernel_stack', kernelStack],
    ['pagetables', pgtables],
    ['sec_pagetables', 0],
    ['percpu', 0],
    ['sock', 0],
    ['vmalloc', vmalloc],
    ['shmem', 0],
    ['zswap', 0],
    ['zswapped', 0],
    ['file_mapped', 0],
    ['file_dirty', 0],
    ['file_writeback', 0],
    ['swapcached', 0],
    ['anon_thp', 0],
    ['file_thp', 0],
    ['shmem_thp', 0],
    ['inactive_anon', anon - activeAnon],
    ['active_anon', activeAnon],
    ['inactive_file', 0],
    ['active_file', 0],
    ['unevictable', 0],
    ['slab_reclaimable', slabReclaimable],
    ['slab_unreclaimable', slabUnreclaimable],
    ['slab', slab],
    ['workingset_refault_anon', 0],
    ['workingset_refault_file', 300 + vary(`${seed}/wr`, 1200)],
    ['workingset_activate_anon', 0],
    ['workingset_activate_file', 0],
    ['workingset_restore_anon', 0],
    ['workingset_restore_file', 0],
    ['workingset_nodereclaim', 0],
    ['pgscan', scan],
    ['pgsteal', scan - vary(`${seed}/steal`, 40)],
    ['pgscan_kswapd', 0],
    ['pgscan_direct', scan],
    ['pgscan_khugepaged', 0],
    ['pgsteal_kswapd', 0],
    ['pgsteal_direct', scan - vary(`${seed}/steal`, 40)],
    ['pgsteal_khugepaged', 0],
    ['pgfault', Math.round(usageBytes / 4096) + vary(`${seed}/pf`, 60000)],
    ['pgmajfault', 10 + vary(`${seed}/maj`, 50)],
    ['pgrefill', 0],
    ['pgactivate', vary(`${seed}/act`, 40)],
    ['pgdeactivate', 0],
    ['pglazyfree', 0],
    ['pglazyfreed', 0],
    ['zswpin', 0],
    ['zswpout', 0],
    ['zswpwb', 0],
    ['thp_fault_alloc', 0],
    ['thp_collapse_alloc', 0],
    ['thp_swpout', 0],
    ['thp_swpout_fallback', 0],
  ];
  return counters.map(([name, value]) => `${name} ${value}`);
}

// --- The OOM blocks ---

const scopePath = (c: Container) => `/system.slice/docker-${c.id}.scope`;

/** cgroup v2's `memory.swap.max` for a container: MemorySwap − Memory (kB); no limit: the max. */
function swapLimitKb(c: Container): number {
  const swap = memorySwapOf(c);
  if (swap < 0 || c.config.memoryLimit <= 0) return 9007199254740988;
  return Math.max(0, swap - c.config.memoryLimit) / 1024;
}

export type OomCause = 'limit' | 'update' | 'server';

/**
 * The kernel's lines for an OOM kill of `victim`'s process at `t`, appended to the world's log,
 * before the daemon sees the exit (systemd's line for the scope comes with the exit: `scopeStopped`). `server`: the global block (`Out of memory`), the invoker
 * a thread of the biggest other container. `limit`: the container reached its limit (invoker its
 * own process). `update`: `docker update` lowered the limit below its use (invoker `systemd`, the
 * writer of `memory.max` under the systemd cgroup driver). `us`: the first line's microsecond, if
 * the caller knows it (default: a deterministic one within `t`'s millisecond).
 */
export function recordOom(
  world: DockerWorld,
  behaviors: Behaviors,
  victim: Container,
  cause: OomCause,
  t: number,
  us?: number,
): DockerWorld {
  if (!world.kernel) return world;
  const seed = `${victim.id}/${t}`;
  // After `docker update`, the process still holds what it had: the table shows it uncapped.
  const seen =
    cause === 'update'
      ? {
          ...world,
          containers: world.containers.map((c) =>
            c.id === victim.id ? { ...c, config: { ...c.config, memoryLimit: 0 } } : c,
          ),
        }
      : world;
  const rows = taskTable({ ...seen, now: t }, behaviors);
  const main = rows.find((r) => r.container === victim.id && r.pid === victim.state.pid);
  if (!main) return world;
  const lines: string[] = [];
  if (cause === 'server') {
    // The thread that asked for memory when reclaim failed: one of the biggest other container's.
    const others = world.containers
      .filter((c) => c.id !== victim.id && c.state.status === 'running')
      .map((c) => ({ c, memory: containerMemory({ ...world, now: t }, behaviors, c) }))
      .sort((a, b) => b.memory - a.memory);
    const invoker = others[0]?.c ?? victim;
    const comm = threadOf(behaviors, invoker);
    // A thread the server created a moment ago: the newest PID the counter handed out.
    const tid = pidAt(world.kernel, t) - 1;
    lines.push(
      ...header(
        comm,
        '0x140cca(GFP_HIGHUSER_MOVABLE|__GFP_COMP)',
        vary(`${seed}/cpu`, hostOf(world).cpus),
        tid,
        GLOBAL_TRACE,
      ),
      ...memInfo(world, rows, seed),
      ...TASKS_HEADER,
      ...rows.filter((r) => r.adj > -1000 || r.comm !== 'systemd').map(taskLine),
      `oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),cpuset=docker-${invoker.id}.scope,mems_allowed=0,global_oom,task_memcg=${scopePath(victim)},task=${main.comm},pid=${main.pid},uid=${main.uid}`,
      `Out of memory: ${killFigures(main)}`,
    );
  } else {
    const limitKb = victim.config.memoryLimit / 1024;
    const usageKb =
      cause === 'limit'
        ? limitKb
        : Math.round(containerUsageBeforeLimit(world, behaviors, victim, t) / 1024);
    const mine = rows.filter((r) => r.container === victim.id);
    const systemd = cause === 'update';
    lines.push(
      ...(systemd
        ? header(
            'systemd',
            '0xcc0(GFP_KERNEL)',
            vary(`${seed}/cpu`, hostOf(world).cpus),
            1,
            UPDATE_TRACE,
          )
        : header(
            main.comm,
            '0xcc0(GFP_KERNEL)',
            vary(`${seed}/cpu`, hostOf(world).cpus),
            main.pid,
            LIMIT_TRACE,
          )),
      `memory: usage ${usageKb}kB, limit ${limitKb}kB, failcnt ${systemd ? 0 : 400 + vary(`${seed}/failcnt`, 300)}`,
      `swap: usage 0kB, limit ${systemd ? 9007199254740988 : swapLimitKb(victim)}kB, failcnt 0`,
      `Memory cgroup stats for ${scopePath(victim)}:`,
      ...cgroupStats(usageKb * 1024, main.pgtables, seed),
      ...TASKS_HEADER,
      ...mine.map(taskLine),
      `oom-kill:constraint=CONSTRAINT_MEMCG,nodemask=(null),cpuset=${systemd ? 'init.scope' : `docker-${victim.id}.scope`},mems_allowed=0,oom_memcg=${scopePath(victim)},task_memcg=${scopePath(victim)},task=${main.comm},pid=${main.pid},uid=${main.uid}`,
      `Memory cgroup out of memory: ${killFigures(main)}`,
    );
  }
  return appendKernel(world, stamped(after(world, us ?? microsOf(t, `oom/${seed}`)), lines));
}

/** What the container uses at `t`, without its limit's cap (what the kernel finds above it). */
function containerUsageBeforeLimit(
  world: DockerWorld,
  behaviors: Behaviors,
  c: Container,
  t: number,
): number {
  const unlimited: Container = { ...c, config: { ...c.config, memoryLimit: 0 } };
  return containerMemory({ ...world, now: t }, behaviors, unlimited);
}

/**
 * The process the global OOM killer chooses now: the highest score among every process of the
 * host, which with every container at `oom_score_adj` 0 is the one that uses the most memory.
 */
export function globalVictim(world: DockerWorld, behaviors: Behaviors): Container | undefined {
  const rows = taskTable(world, behaviors);
  const totalPages = Math.round(hostOf(world).memory / 4096);
  let best: TaskRow | undefined;
  for (const r of rows) {
    if (!best || badness(r, totalPages) > badness(best, totalPages)) best = r;
  }
  return best?.container ? world.containers.find((c) => c.id === best?.container) : undefined;
}

// --- Rendering ---

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const two = (n: number) => String(n).padStart(2, '0');

/** The journal's `short` prefix: `Dec 18 14:52:31 prod-01 kernel: ` (UTC, as prod-01's clock). */
export function journalPrefix(m: KernelMessage, host: string): string {
  const d = new Date(Math.floor(m.us / 1000));
  return `${MONTHS[d.getUTCMonth()]} ${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${host} ${m.source}: `;
}

/** `dmesg -T`'s prefix: `[Thu Dec 18 14:52:31 2025] ` (ctime, day padded with a space). */
export function ctimePrefix(m: KernelMessage): string {
  const d = new Date(Math.floor(m.us / 1000));
  return `[${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()}] `;
}

/** `dmesg`'s prefix: seconds since boot, `[%5lu.%06lu] `. */
export function uptimePrefix(m: KernelMessage, boot: number): string {
  const us = Math.max(0, m.us - boot * 1000);
  return `[${String(Math.floor(us / 1e6)).padStart(5)}.${String(us % 1e6).padStart(6, '0')}] `;
}

/** rsyslog's RFC 3339 prefix on 24.04: `2025-12-18T14:52:31.418233+00:00 prod-01 kernel: `. */
export function rfc3339Prefix(m: KernelMessage, host: string): string {
  const iso = new Date(Math.floor(m.us / 1000)).toISOString().slice(0, 19);
  return `${iso}.${String(m.us % 1e6).padStart(6, '0')}+00:00 ${host} ${m.source}: `;
}

/**
 * A message under a prefix. The journal and `dmesg` indent a message's continuation lines under
 * the first one (C9-03); rsyslog writes each line as a line of its own, with the prefix
 * (`repeat`). TODO(reference): a multi-line kernel message in kern.log.
 */
export function renderMessage(prefix: string, text: string, repeat = false): string {
  const [first = '', ...rest] = text.split('\n');
  const indent = repeat ? prefix : ' '.repeat(prefix.length);
  return [prefix + first, ...rest.map((line) => indent + line)].join('\n') + '\n';
}

/** Lines of the kernel log that are OOM kill lines (global or cgroup). */
export const isKillLine = (text: string) =>
  text.startsWith('Out of memory: Killed process') ||
  text.startsWith('Memory cgroup out of memory: Killed process');

/** The kernel messages only (what `dmesg` and `journalctl -k` show). */
export const kernelOnly = (kernel: KernelState): KernelMessage[] =>
  kernel.messages.filter((m) => m.source === 'kernel');

// --- Seeding a host that already ran before the kernel model was on ---

/**
 * Turns the kernel model on for a world that ran without it (a chapter's snapshot): the boot
 * lines, then each container's start (and stop, if it ended) as the kernel and systemd logged
 * them, with the PIDs `pidAt` gives for those moments. From now on the daemon appends as things
 * happen. Simplification: only the containers that still exist leave lines (see
 * docs/architecture/simplifications.md). `pinned`: the PIDs a chapter gives some containers' running
 * processes (by name).
 */
export function seedKernel(
  world: DockerWorld,
  boot: number,
  pidCurve: (t: number) => number,
  rate: number,
  pinned: Record<string, number> = {},
): DockerWorld {
  const now = world.now;
  let next: DockerWorld = {
    ...world,
    kernel: newKernel(boot, { at: now, next: pidCurve(now), rate }),
  };
  const happenings: { t: number; c: Container; up: boolean }[] = [];
  for (const c of world.containers) {
    if (c.state.startedAt > 0) happenings.push({ t: c.state.startedAt, c, up: true });
    if (c.state.status !== 'running' && c.state.finishedAt > c.state.startedAt) {
      happenings.push({ t: c.state.finishedAt, c, up: false });
    }
  }
  happenings.sort((a, b) => a.t - b.t || Number(b.up) - Number(a.up));
  // Their processes have the PIDs the kernel gave them then, one start after the other.
  const pids: Record<string, number> = {};
  let counter = 0;
  for (const h of happenings) {
    if (h.up) {
      const pin = pinned[h.c.name];
      const first = pin !== undefined ? pin - PROCESS_OFFSET : Math.max(pidCurve(h.t), counter);
      pids[h.c.id] = first + PROCESS_OFFSET;
      counter = first + START_PIDS;
      next = scopeStarted(attachContainer(next, h.c, h.t), h.c, h.t);
    } else {
      next = scopeStopped(detachContainer(next, h.c, h.t), h.c, h.t, h.c.state.oomKilled);
    }
  }
  const kernel = next.kernel;
  if (kernel && counter > kernel.pids.next) {
    next = { ...next, kernel: { ...kernel, pids: { ...kernel.pids, next: counter } } };
  }
  return {
    ...next,
    containers: next.containers.map((c) => {
      const pid = pids[c.id];
      return (c.state.status === 'running' || c.state.status === 'paused') && pid !== undefined
        ? { ...c, state: { ...c.state, pid } }
        : c;
    }),
  };
}
