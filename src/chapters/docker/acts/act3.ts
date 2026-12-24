/**
 * Act 3 — "Una noche movida". Source of truth: chapters/docker/script.md, section 4: "Act 3
 * conventions (engine)" (guards and act-wide reactions), the "Executable detail" of
 * M3.1–M3.5, the challenge, the act close and the MVP close (the Wiki update).
 */
import {
  answered,
  type Act,
  type Guard,
  type Mission,
  type Option,
  type Reaction,
} from '../../../engine';
import { LUMEN } from '../../../companies/lumen';
import { asMap, type DockerWorld } from '../../../simulators/docker';
import { caro, lucia, type LumenEvent } from '../events';
import { PROD01_NAMES } from '../browser';
import { MANUAL } from '../manual';
import { act3World } from '../world/act3';
import { COMPOSE_PATH } from '../world/effects';
import { MVP_WIKI_EFFECTS } from '../wiki';
import {
  composeDown,
  fromWrongFolder,
  outsideIncidentGuard,
  recreatedEverything,
  restartedProject,
  storeDown,
  wrongFolder,
} from './act2';
import {
  ALREADY_EDITED,
  STOPPED,
  brokenFile,
  composeNow,
  composeValue,
  emptyVariable,
  evidenceGuard,
  fileServices,
  misplacedKey,
  savedNotApplied,
  sizeOf,
  wrongLevel,
  wrongService,
} from './edits';
import { API, WEB, WORKER, commandBefore, missionStart, type LumenCtx } from './incident';
import { composeCall, dockerCall, dockerCalls, hasShort } from './lines';
import { listingShows, look, names, resolveContainer, showsField } from './look';
import { attachedUpGuard, outageReactions } from './outage';
import {
  MEMORY_BEFORE,
  composeOnWorker,
  createdAt,
  fileLimitFits,
  lastStats,
  leftovers,
  lineLooks,
  llenAt,
  loopCut,
  loops,
  namesWorker,
  port80Failed,
  printed,
  readMemoryLimit,
  replacedWorker,
  repositoryOf,
  runContainers,
  saw137,
  sawBatchDone,
  sawCutRun,
  sawEmailsSent,
  sawNginxPage,
  sawOomTrue,
  sawRestartCount,
  sawWorkerLogs,
  showedOom,
  showedRestartCount,
  showedRestarting,
  statsNow,
  updateOf,
  workerApplied,
  workerFileLimit,
  workerOf,
  workerUpdates,
  type LoopCut,
  type StatsLine,
} from './resources';
import { closingThenWait, dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;
type LumenOption = Option<DockerWorld, LumenEvent>;

/** Pacing (D238): a line after a long one (26 words or more) waits its reading time. */
const READING = 8_000;
/** A mission after another one's closing opens on the next command or 10 s after it (D238). */
const NEXT_OR = 10_000;

const fired = (ctx: LumenCtx, id: string): boolean => ctx.fired.includes(id);

export const CHALLENGE = 'M3.challenge';
/** The MVP close: the Wiki update, after the challenge. */
export const WIKI_CLOSE = 'M3.wiki';

/** Missions before the worker is fixed. */
const BEFORE_FIX = ['M3.1', 'M3.2', 'M3.3', 'M3.4'];
/** Missions where the evidence guard holds. */
const EVIDENCE = ['M3.1', 'M3.2'];

const inMission = (ctx: LumenCtx, ...ids: string[]) =>
  ctx.mission !== undefined && ids.includes(ctx.mission);

/** The index of the current event in a reaction (the engine appends it before asking). */
const current = (ctx: LumenCtx) => ctx.events.length - 1;

/** The events of the line whose `terminal.output` is at `index` (from its `shell.line`). */
function lineEvents(ctx: LumenCtx, index: number): LumenEvent[] {
  const out: LumenEvent[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (!e || e.type === 'terminal.output') break;
    out.unshift(e);
    if (e.type === 'shell.line') break;
  }
  return out;
}

/** The successful `command.executed` argvs of the line whose output is the current event. */
const lineArgvs = (ctx: LumenCtx): string[][] =>
  lineEvents(ctx, current(ctx)).flatMap((e) =>
    e.type === 'command.executed' && e.exitCode === 0 ? [e.argv] : [],
  );

/** The docker command of the line the current event belongs to (null if none). */
function commandOfLine(ctx: LumenCtx): ReturnType<typeof dockerCall> {
  for (let i = current(ctx) - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if (!e || e.type === 'shell.line') return null;
    if (e.type === 'command.executed') return dockerCall(e.argv);
  }
  return null;
}

// --- Guards (script: "Act 3 conventions", "Guards") --------------------------------------------

/** 3. Act 2's, except removing an image pulled during this act (`nginx`). */
const outsideIncident = outsideIncidentGuard((call, ctx) => {
  if (call.sub !== 'rmi' || call.operands.length === 0) return false;
  // Every image it names was pulled in this act: none of them was in the act's snapshot.
  return call.operands.every((ref) => {
    const tagged = ref.includes(':') ? ref : `${ref}:latest`;
    return !ctx.initial.images.some(
      (i) => i.tags.includes(tagged) || (/^[0-9a-f]{4,}$/.test(ref) && i.id.startsWith(ref)),
    );
  });
});

const STORE = [WEB, API];
const STORE_SERVICES = ['web', 'api'];
const STORE_LINE = lucia(
  '¡Epa! Eso es la tienda: si lo borrás, los clientes se quedan sin tienda. Hoy no hace falta tocarla 😉',
);

/** `rm` (or the given subcommands) of `lumen-web` or `lumen-api`, plain or with Compose. */
export const touchesStore = (line: string, ctx: LumenCtx, subs: string[] = ['rm']): boolean =>
  dockerCalls(line).some((words) => {
    const compose = composeCall(words);
    if (compose) {
      return subs.includes(compose.sub) && compose.services.some((s) => STORE_SERVICES.includes(s));
    }
    const call = dockerCall(words);
    return (
      call !== null &&
      call.group === '' &&
      subs.includes(call.sub) &&
      call.operands.some((ref) => STORE.includes(resolveContainer(ctx.world, ref)?.name ?? ''))
    );
  });

/** 4. Removing the store. A `stop`, `kill` or `pause` runs, with its consequences (D261). */
export const theStore: LumenGuard = {
  id: 'the-store',
  matches: (line, ctx) => touchesStore(line, ctx),
  say: [STORE_LINE],
  notice: STOPPED,
};

/** In M3.5 the same guard says where to go instead (the likely way to "free port 80"). */
const theStoreInM35: LumenGuard = {
  id: 'the-store-m35',
  matches: (line, ctx) => ctx.mission === 'M3.5' && touchesStore(line, ctx),
  say: [STORE_LINE, lucia('Para la prueba, usá otro puerto del server.')],
  notice: STOPPED,
};

/** The user stopped the worker and it is down: a start by hand would reset its counter. */
const stoppedByHand = (ctx: LumenCtx): boolean => {
  const w = workerOf(ctx.world);
  return w !== undefined && w.state.status === 'exited' && w.state.manuallyStopped === true;
};

/** 5. The evidence (M3.1 and M3.2 only): restarting, removing or recreating the worker. */
const theEvidence: LumenGuard = {
  id: 'the-evidence',
  matches: (line, ctx) =>
    inMission(ctx, ...EVIDENCE) &&
    dockerCalls(line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        if (compose.sub === 'restart')
          return compose.services.length === 0 || compose.services.includes('worker');
        if (compose.sub === 'rm') return compose.services.includes('worker');
        if (compose.sub === 'up' && compose.args.includes('--force-recreate'))
          return compose.services.length === 0 || compose.services.includes('worker');
        return (
          ['up', 'start'].includes(compose.sub) &&
          stoppedByHand(ctx) &&
          (compose.services.length === 0 || compose.services.includes('worker'))
        );
      }
      const call = dockerCall(words);
      return (
        call !== null &&
        call.group === '' &&
        (call.sub === 'restart' ||
          call.sub === 'rm' ||
          (call.sub === 'start' && stoppedByHand(ctx))) &&
        call.operands.some((ref) => resolveContainer(ctx.world, ref)?.name === WORKER)
      );
    }),
  say: [
    lucia(
      '¡Pará! Si lo reiniciás o lo recreás ahora, se pierde la evidencia: el contador de reinicios vuelve a cero, y si lo recreás, también sus logs. Primero entendamos qué le pasa. Regla de oro número 1 😉',
    ),
  ],
  notice: STOPPED,
};

/** 5, an early edit: any other `up` that would recreate the worker (D250). */
const earlyEdit = evidenceGuard({ id: 'worker-early-edit', service: 'worker', missions: EVIDENCE });

// --- Act-wide reactions (script: "Act-wide reactions") -----------------------------------------

/** `docker compose <cmd> lumen-worker`: Compose names services. Once per act. */
const containerAsService: LumenReaction = {
  id: 'container-as-service',
  when: (e) => {
    if (e.type !== 'command.executed' || e.exitCode === 0 || fromWrongFolder(e)) return false;
    return composeCall(e.argv)?.services.some((s) => s.startsWith('lumen-')) ?? false;
  },
  say: [lucia('Compose habla en servicios, no en contenedores: el del worker es `worker`.')],
};

/** `docker rm` removed the worker (from M3.3 on; before, guard 5). Once per act. */
const removedWorker: LumenReaction = {
  id: 'removed-worker',
  when: (e, ctx) => {
    if (e.type !== 'container.removed' || e.name !== WORKER) return false;
    const argv = commandBefore(ctx, current(ctx));
    return argv !== null && dockerCall(argv)?.sub === 'rm';
  },
  say: (ctx) => [
    ctx.mission === 'M3.3'
      ? lucia(
          'Cortaste el loop, sí… pero borraste el contenedor, y con él sus logs y su ficha: la evidencia de esta noche. Para cortar un loop alcanza con frenarlo.',
        )
      : ctx.mission === CHALLENGE
        ? lucia('¡Uh! Borraste `lumen-worker`. Su receta sigue en el `compose.yaml`.')
        : lucia(
            '¡Uh! Borraste `lumen-worker`, y con él sus logs. Su receta sigue en el `compose.yaml`, así que `docker compose up -d` desde `/srv/lumen` lo vuelve a crear.',
          ),
  ],
};

/** A `docker update` that changed the worker's memory, before the worker is applied. Once. */
const patchedByHand: LumenReaction = {
  id: 'patched-by-hand',
  when: (e, ctx) =>
    e.type === 'command.executed' &&
    e.exitCode === 0 &&
    inMission(ctx, ...BEFORE_FIX) &&
    !workerApplied(ctx) &&
    updateOf(e.argv)?.memory === true &&
    namesWorker(ctx, e.argv, ['update']),
  say: [
    lucia(
      'Eso le cambia la memoria a este contenedor, sí. Pero el `compose.yaml` no se entera: el día que Compose lo recree, vuelve a lo que diga el archivo. El cambio va en el archivo.',
    ),
  ],
};

/** The worker's state is on screen: a listing with its row, or an inspect that shows `State`. */
function showsWorkerState(ctx: LumenCtx, index: number): boolean {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.output') return false;
  return lineLooks(ctx, index).some(
    (l) =>
      l.event.exitCode === 0 &&
      ((listingShows(l, '.Status', '.State', '.RunningFor') && printed(e).includes(WORKER)) ||
        (l.kind === 'inspect' && names(l, WORKER) && showsField(l, '.State'))),
  );
}

/**
 * After a `docker update --restart=no` during the wait, Docker still starts the worker once (the
 * restart already scheduled); the user sees it `Up` or `Restarting` after the update. Once.
 */
const scheduledRestart: LumenReaction = {
  id: 'scheduled-restart',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || !showsWorkerState(ctx, current(ctx))) return false;
    const update = workerUpdates(ctx).find((u) => u.restart === 'no');
    const w = workerOf(ctx.world);
    if (!update || !w || w.config.restartPolicy.name !== 'no') return false;
    if (w.state.status === 'restarting') return true;
    // Up: only on the scheduled run (a start by the policy after the update), not on the run it
    // was in when the update came.
    return (
      w.state.status === 'running' &&
      ctx.events
        .slice(update.index)
        .some((x) => x.type === 'container.restarted' && x.policy && x.id === w.id)
    );
  },
  say: [
    lucia(
      'Tranqui: ese reinicio ya estaba agendado antes del `update`, y Docker lo cumple igual. Cuando vuelva a morir, queda abajo.',
    ),
  ],
};

/** `compose.yaml` still gives the worker its first limit (256 MB). */
const fileUnchanged = (ctx: LumenCtx): boolean => workerFileLimit(ctx) === MEMORY_BEFORE;

/** Compose created the worker again from the file before the change (from M3.3 on). Once. */
const recreatedBeforeChange: LumenReaction = {
  id: 'recreated-before-change',
  when: (e, ctx) => {
    if (e.type !== 'container.created' || e.name !== WORKER || !fileUnchanged(ctx)) return false;
    const argv = commandBefore(ctx, current(ctx));
    return argv !== null && composeCall(argv)?.sub === 'up';
  },
  say: [
    lucia(
      'Lo recreaste con lo que dice el archivo, que todavía es 256 MB: va a volver a morir. Y los logs de anoche se fueron con el contenedor viejo.',
    ),
  ],
};

/**
 * `docker compose up -d [worker]` (no `--force-recreate`) while the file still says 256 MB: nothing
 * to apply; a stopped worker is started as it was. Once per mission, until the file changes.
 */
const composeBeforeChange: LumenReaction = {
  id: 'compose-before-change',
  once: 'mission',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || e.line === null || !fileUnchanged(ctx)) return false;
    const ran = lineArgvs(ctx).some((argv) => {
      const call = composeCall(argv);
      return (
        call !== null &&
        call.sub === 'up' &&
        !call.args.includes('--force-recreate') &&
        (call.services.length === 0 || call.services.includes('worker'))
      );
    });
    const created = lineEvents(ctx, current(ctx)).some(
      (x) => x.type === 'container.created' && x.name === WORKER,
    );
    return ran && !created;
  },
  say: (ctx) => {
    const started = lineEvents(ctx, current(ctx)).some(
      (x) => x.type === 'container.started' && x.name === WORKER,
    );
    return [
      lucia('El `compose.yaml` todavía dice 256 MB: Compose no tiene nada que aplicar.'),
      ...(started
        ? [lucia('Y como estaba frenado, lo arrancó tal cual… y va a volver a morir.')]
        : []),
    ];
  },
};

// --- M3.1 ---------------------------------------------------------------------------------------

/** After the trigger, the worker's state was on screen. */
const sawWorkerState = (ctx: LumenCtx): boolean => {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    if (showsWorkerState(ctx, i)) return true;
  }
  return false;
};

/** The worker's `Restarting` was on screen (a restart count of 500 says it too). */
const sawLoop = (ctx: LumenCtx): boolean =>
  ctx.events.some((_, i) => showedRestarting(ctx, i)) || sawRestartCount(ctx);

const M31_SEEN = 'm31-seen';

const m31: LumenMission = {
  id: 'M3.1',
  title: 'Algo está mal',
  type: 'tour',
  trigger: [
    caro(
      '¡Buen día! 👋 Me están escribiendo clientes que compraron anoche: no les llegó el mail de confirmación. El pago sí salió, eh.',
    ),
    caro('Ya van cinco reclamos 😬 ¿Lo pueden mirar?'),
    lucia(
      '¡Buen día! ¿Viste lo de Caro? Y nadie se enteró en toda la noche: alertas no tenemos, ya sabés 😅 Fijate qué pasa en prod-01.',
    ),
  ],
  goal: 'Fijate en prod-01 qué contenedor anda mal y cuántas veces se reinició.',
  complete: (ctx) => fired(ctx, M31_SEEN) && sawRestartCount(ctx),
  hints: [
    'Los mails los manda un servicio de Lumen (la wiki dice cuál). Empezá por ver en qué estado están todos los contenedores.',
    "`docker ps` y mirá la columna STATUS de `lumen-worker`. Cuántas veces lo reinició Docker está en su ficha: `docker inspect -f '{{.RestartCount}}' lumen-worker`.",
    "`docker ps` muestra `lumen-worker` con `Restarting (137) … ago` (o, si lo agarrás justo arrancando, `Up` unos segundos, aunque se creó hace casi un día): su proceso muere y Docker lo vuelve a arrancar, porque su política es `unless-stopped`. `docker inspect -f '{{.RestartCount}}' lumen-worker` devuelve más de 500.",
  ],
  reactions: [
    {
      // Line 4. A stopped or patched worker will not be `Restarting` again: any look counts.
      id: M31_SEEN,
      holds: (ctx) => sawLoop(ctx) || (!loops(ctx) && sawWorkerState(ctx)),
      say: (ctx) => {
        const counted = sawRestartCount(ctx);
        if (!loops(ctx)) {
          return [
            lucia(
              `\`lumen-worker\` ahora está quieto, pero algo le pasó anoche. Es el que manda los mails.${counted ? '' : ' ¿Cuántas veces lo levantó Docker? Lo cuenta en su ficha.'}`,
            ),
          ];
        }
        return [
          lucia(
            `Ahí está: \`lumen-worker\` se cae y Docker lo vuelve a arrancar. Es el que manda los mails.${counted ? '' : ' ¿Cuántas veces van? Docker lo cuenta en su ficha.'}`,
          ),
        ];
      },
    },
    {
      id: 'm31-caught-up',
      when: (e, ctx) =>
        e.type === 'terminal.output' &&
        showsWorkerState(ctx, current(ctx)) &&
        workerOf(ctx.world)?.state.status === 'running' &&
        loops(ctx) &&
        !sawLoop(ctx),
      say: [
        lucia(
          'Mirá CREATED y STATUS de `lumen-worker`: lo crearon ayer y arrancó hace segundos. Volvé a mirar en un ratito.',
        ),
      ],
    },
    {
      id: 'm31-looked-at-api',
      holds: (ctx) =>
        !sawWorkerState(ctx) &&
        ctx.missionEvents.some((e) => {
          const l = look(e, ctx.world);
          return (
            l !== null &&
            ['logs', 'compose logs', 'inspect'].includes(l.kind) &&
            l.containers.join() === API
          );
        }),
      for: 30_000,
      say: [lucia('La API está bien. Los mails los manda otro: lo dice la wiki 😉')],
    },
  ],
  closing: [lucia('Más de 500 veces desde la medianoche 😱 Y nadie se enteró.')],
  manual: ['restart-loop'],
};

// --- M3.2 ---------------------------------------------------------------------------------------

/**
 * The fallback (no dead end): the worker no longer loops, its `OOMKilled` reads `false`, `true`
 * was never seen, and the remaining evidence was: a cut run in its logs, and a 137 or its limit.
 */
const fallbackOpen = (ctx: LumenCtx): boolean =>
  proofGone(ctx) && !sawOomTrue(ctx) && sawCutRun(ctx) && (saw137(ctx) || readMemoryLimit(ctx));

/** The worker will not be `Restarting` again and its `OOMKilled` reads `false` now. */
const proofGone = (ctx: LumenCtx): boolean =>
  !loops(ctx) && workerOf(ctx.world)?.state.oomKilled !== true;

/** M3.2's closing, then M3.3 on the next command or 10 s (D238). */
const closeM32 = closingThenWait(
  'm32',
  answered('m32-cause'),
  () => [lucia('Por eso el log se corta sin error: SIGKILL no le da tiempo a escribir nada.')],
  NEXT_OR,
);

const m32: LumenMission = {
  id: 'M3.2',
  title: '¿Quién lo mata?',
  type: 'answer',
  trigger: [lucia('Ahora lo importante: averiguá qué lo mata.')],
  goal: 'Averiguá qué mata a `lumen-worker` cada vez que arranca.',
  questions: [
    {
      id: 'm32-cause',
      ask: [lucia('¿Qué lo mata?')],
      // No dead end: when the proof can no longer be seen, the other evidence opens it.
      asking: (ctx) => [
        lucia(
          !fallbackOpen(ctx)
            ? '¿Qué lo mata?'
            : `${
                loopCut(ctx) === 'memory'
                  ? 'Con más memoria dejó de morir antes de que lo viéramos en la ficha.'
                  : 'Lo frenaste antes de que lo viéramos en la ficha.'
              } Igual hay pistas: el log se corta sin error y salió con 137. ¿Qué lo mata?`,
        ),
      ],
      // Seen before the trigger, the options appear at once.
      gate: (ctx) => sawOomTrue(ctx) || fallbackOpen(ctx),
      askWhenOpen: true,
      disabledText: 'Vas a poder responder cuando tengas una prueba de qué lo mata.',
      options: [
        {
          id: 'limit',
          text: 'Su límite de memoria',
          correct: true,
          reply: (ctx) => [
            lucia(
              `${sawOomTrue(ctx) ? 'Eso: `OOMKilled: true`.' : 'Eso: con esas pistas, memoria.'} Se pasa de su límite, 256 MB, y el kernel lo mata con SIGKILL, la señal 9: 128 + 9 = 137.`,
            ),
          ],
        },
        {
          id: 'server-memory',
          text: 'La memoria del server',
          reply: [lucia('Al server le sobra. ¿Cuánta tiene permitida el worker?')],
        },
        {
          id: 'code-error',
          text: 'Un error del código',
          reply: [
            lucia(
              '¿Qué error? Fijate en los logs: cada arranque termina en `Processing invoice batch…` y después… nada.',
            ),
          ],
        },
        {
          id: 'docker-stop',
          text: 'Un `docker stop`',
          reply: [
            lucia(
              'Si alguien lo frenara, Docker no lo volvería a arrancar: `unless-stopped` respeta un stop a mano. Y `stop` primero pide por las buenas, con SIGTERM.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'El 137 es una pista: un código mayor a 128 es 128 más el número de la señal que terminó el proceso. ¿Qué señal es la 9, y quién la manda sin avisar? Mirá también qué dice el worker justo antes de morir.',
    (ctx) =>
      proofGone(ctx)
        ? "`docker logs lumen-worker --tail 30`: fijate cómo termina cada arranque. Y su límite de memoria: `docker inspect -f '{{.HostConfig.Memory}}' lumen-worker`, o `mem_limit` en el `compose.yaml`."
        : "`docker logs lumen-worker --tail 30`: fijate cómo termina cada arranque. Después, su ficha: `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` dice si lo mató el kernel por memoria. Miralo mientras está `Restarting`.",
    "Los logs repiten lo mismo: `Worker started`, `Processing invoice batch (5000 items)...` y el arranque siguiente, sin ningún error. `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` devuelve `true`: se pasó de su límite de memoria, 256 MB (`mem_limit: 256m` en el `compose.yaml`, `268435456` bytes en `{{.HostConfig.Memory}}`), y el kernel lo mató con SIGKILL: 128 + 9 = 137. Un proceso que muere así no llega a escribir nada. Respuesta: «Su límite de memoria».",
  ],
  reactions: [
    {
      id: 'm32-oom-false',
      when: (e, ctx) => e.type === 'terminal.output' && showedOom(ctx, current(ctx), false),
      say: (ctx) => [
        loops(ctx)
          ? lucia(
              'Ojo: ese dato habla de la última vez que terminó, y Docker lo limpia cada vez que lo vuelve a arrancar. Lo agarraste justo andando: mirá de nuevo cuando esté `Restarting`.',
            )
          : lucia(
              'Ojo: ese dato habla de la última vez que terminó, y esta vez terminó de otra forma. Las pistas de anoche siguen en sus logs.',
            ),
      ],
    },
    {
      id: 'm32-stats-gap',
      when: (e) => statsNow(e).some((r) => r.name === WORKER && r.memory === 0 && r.limit === 0),
      say: [
        lucia('En cero, porque justo estaba entre un intento y otro: no hay proceso que medir.'),
      ],
    },
    {
      id: 'm32-only-logs',
      holds: (ctx) =>
        sawWorkerLogs(ctx, missionStart(ctx)) &&
        !answered('m32-cause')(ctx) &&
        !ctx.missionEvents.some((e) => {
          const l = look(e, ctx.world);
          return l !== null && l.kind === 'inspect' && names(l, WORKER);
        }),
      for: 60_000,
      say: [lucia('El log se corta y no dice por qué. ¿Y Docker, qué anotó de esa muerte?')],
    },
    ...closeM32.reactions,
  ],
  complete: closeM32.complete,
  closing: [],
  manual: ['exit-137-oom', 'memory-limits'],
};

// --- M3.3 ---------------------------------------------------------------------------------------

/** Line 3 when the loop was already cut. By `file`, nothing: the closing says it all. */
function alreadyCut(ctx: LumenCtx, cut: LoopCut): string | undefined {
  switch (cut) {
    case 'policy':
      return 'Y veo que ya le sacaste la política de reinicio 😉 Después le subimos la memoria en el `compose.yaml`.';
    case 'stopped':
      return 'Y veo que ya lo frenaste 😉 Después le subimos la memoria en el `compose.yaml`.';
    case 'memory':
      return `Y veo que ya le subiste la memoria a mano 😉 Eso quedó en el contenedor${fileUnchanged(ctx) ? ', no en el archivo: falta pasarlo al `compose.yaml`' : ''}.`;
    case 'removed':
      // script gap: no variant for a removed worker (between lines 1 and 3).
      return 'Y el loop ya está cortado, porque lo borraste. Después le subimos la memoria en el `compose.yaml`, y Compose lo crea de nuevo.';
    case 'file':
      return undefined;
  }
}

function cutClosing(ctx: LumenCtx, cut: LoopCut): string {
  switch (cut) {
    case 'policy':
      return 'Listo, sin loop. Y fijate que no lo recreaste: mismo contenedor, mismos logs, mismo contador. `docker update` cambia unas pocas cosas de la ficha en el lugar.';
    case 'stopped':
      return 'Listo, frenado. Ojo con la diferencia: `stop` lo frena ahora, pero su política sigue siendo `unless-stopped`, y si alguien lo arranca, el loop vuelve. Con `docker update --restart=no` cambiás la política misma, sin recrearlo.';
    case 'removed':
      return 'Bueno, el loop está cortado. Compose lo va a crear de nuevo cuando apliquemos el cambio.';
    case 'memory':
      return `Bueno, con eso dejó de morirse y el loop se cortó solo. Pero es un parche en el contenedor${fileUnchanged(ctx) ? ': el archivo sigue diciendo 256. Ahora lo cambiás ahí y lo aplicamos prolijo' : ''}.`;
    case 'file':
      return 'Bueno, fuiste directo al arreglo: contenedor nuevo, con la memoria del archivo, y sin loop. Los logs de anoche se fueron con el viejo.';
  }
}

const M33_LINE2 = 'm33-line-2';
const M33_LINE3_DUE = 'm33-line-3-due';
/** Line 3, the ask; or its variant when the loop was already cut. */
const M33_LINE3 = 'm33-line-3';
const M33_LINE3_CUT = 'm33-line-3-cut';

/** M3.3's lines 2 and 3, each after the reading time of the one before (D238). */
const m33Lines: LumenReaction[] = [
  {
    id: M33_LINE2,
    holds: () => true,
    for: READING,
    say: [
      lucia(
        'Como el batch quedó sin terminar, cada vez que arranca lo vuelve a agarrar y muere a la mitad. Y los mails esperan atrás de las facturas: por eso no salen.',
      ),
    ],
  },
  { id: M33_LINE3_DUE, holds: (ctx) => fired(ctx, M33_LINE2), for: READING, say: [] },
  {
    id: M33_LINE3_CUT,
    holds: (ctx) => fired(ctx, M33_LINE3_DUE) && !fired(ctx, M33_LINE3) && loopCut(ctx) !== null,
    say: (ctx) => {
      const cut = loopCut(ctx);
      const line = cut ? alreadyCut(ctx, cut) : undefined;
      return line ? [lucia(line)] : [];
    },
  },
  {
    id: M33_LINE3,
    holds: (ctx) => fired(ctx, M33_LINE3_DUE) && !fired(ctx, M33_LINE3_CUT),
    say: (ctx) => [
      lucia(
        fileLimitFits(ctx)
          ? 'Veo que ya le cambiaste la memoria en el archivo 👌 Antes de aplicarlo, cortá el loop: que Docker deje de levantarlo. Sin borrar nada, que los logs nos sirven.'
          : 'Después le subimos la memoria en el `compose.yaml`. Primero cortá el loop: que Docker deje de levantarlo. Sin borrar nada, que los logs nos sirven.',
      ),
    ],
  },
];

/** After line 3's variant, the closing on the next command or 10 s. */
const afterCutLine = nextCommandOr45s('m33-cut', (ctx) => fired(ctx, M33_LINE3_CUT), NEXT_OR);

/** M3.3's closing, then M3.4 on the next command or 10 s (D238). */
const closeM33 = closingThenWait(
  'm33',
  (ctx) => (fired(ctx, M33_LINE3) || afterCutLine.done(ctx)) && loopCut(ctx) !== null,
  (ctx) => {
    const cut = loopCut(ctx);
    return cut ? [lucia(cutClosing(ctx, cut))] : [];
  },
  NEXT_OR,
);

const m33: LumenMission = {
  id: 'M3.3',
  title: 'Pará el loop',
  type: 'intervene',
  // Line 1 only: lines 2 and 3 follow with the reading time (D238; they were a burst of four
  // with M3.2's closing).
  trigger: [
    lucia(
      'Anoche hubo ofertas, y el batch de facturas de medianoche juntó 5000, cuando normalmente son unas 300. El worker las carga todas en memoria y no entran en 256 MB.',
    ),
  ],
  goal: 'Hacé que Docker deje de reiniciar `lumen-worker`, sin borrarlo.',
  complete: closeM33.complete,
  hints: [
    'El que lo vuelve a levantar es Docker, porque la política de reinicio se lo pide. Para cortar el loop hay que cambiar eso, sin borrar el contenedor: sus logs son la evidencia.',
    '`docker update` cambia algunas cosas de un contenedor sin recrearlo, entre ellas la política de reinicio: `docker update --restart=no lumen-worker`.',
    '`docker update --restart=no lumen-worker` imprime `lumen-worker` y deja la política en `no`: la próxima vez que muera, Docker no lo levanta y queda `Exited (137)` (si ya tenía un reinicio agendado, vuelve una vez más, sin sumar al contador). También vale `docker stop lumen-worker`, que lo frena ahora: `unless-stopped` respeta que lo frenaste a mano. No hace falta borrarlo.',
  ],
  reactions: [
    {
      id: 'm33-restart-no-cut',
      when: (e, ctx) =>
        e.type === 'command.executed' &&
        e.exitCode === 0 &&
        (namesWorker(ctx, e.argv, ['restart']) || composeOnWorker(e.argv, ['restart'])),
      say: [
        lucia(
          'Eso lo arranca de nuevo, y en unos segundos se muere otra vez: el batch sigue ahí. Y encima el contador volvió a cero 😅 Lo que hay que cambiar es qué hace Docker cuando muere.',
        ),
      ],
    },
    {
      id: 'm33-on-failure',
      when: (e, ctx) =>
        e.type === 'command.executed' &&
        e.exitCode === 0 &&
        (updateOf(e.argv)?.restart ?? '').startsWith('on-failure') &&
        namesWorker(ctx, e.argv, ['update']),
      say: [lucia('137 también es una falla: con `on-failure` lo sigue levantando.')],
    },
    ...m33Lines,
    ...afterCutLine.reactions,
    ...closeM33.reactions,
  ],
  closing: [],
  manual: ['docker-update'],
};

// --- M3.4 ---------------------------------------------------------------------------------------

/** Where the applied worker was created (its recreation), or -1. */
const recreation = (ctx: LumenCtx): number =>
  workerApplied(ctx) ? createdAt(ctx, workerOf(ctx.world)?.id) : -1;

/** The applied worker's own log has this text, read or not. */
const newWorkerLogged = (ctx: LumenCtx, text: string): boolean =>
  workerApplied(ctx) && (workerOf(ctx.world)?.logs.some((l) => l.text.includes(text)) ?? false);

const newWorkerSent = (ctx: LumenCtx): boolean => newWorkerLogged(ctx, 'order confirmation email');
/** The applied worker finished the invoice batch. */
const batchDone = (ctx: LumenCtx): boolean => newWorkerLogged(ctx, 'Invoice batch done');
/** It found no batch: the old container, patched by hand, had finished it. */
const oldDidTheBatch = (ctx: LumenCtx): boolean =>
  workerApplied(ctx) && !newWorkerLogged(ctx, 'Processing invoice batch');

const MIB = 1024 * 1024;
/** The worker's MEM USAGE that counts as the batch's load (D240): 300 MiB or more. */
const BATCH_LOAD = 300 * MIB;

/** The highest worker MEM USAGE of a batch snapshot after the recreation, or undefined. */
const batchPeak = (ctx: LumenCtx): number | undefined => {
  const from = recreation(ctx);
  if (from === -1) return undefined;
  let peak: number | undefined;
  for (let i = from; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (!e) continue;
    const row = statsNow(e).find((r) => r.name === WORKER && r.memory >= BATCH_LOAD);
    if (row && (peak === undefined || row.memory > peak)) peak = row.memory;
  }
  return peak;
};

/** `<N>`: the peak the user saw, in MiB rounded to 10. */
const peakText = (ctx: LumenCtx): string =>
  String(Math.round((batchPeak(ctx) ?? 0) / MIB / 10) * 10);
/** `<límite>`: what the container runs with, in MiB. */
const limitText = (ctx: LumenCtx): string =>
  String(Math.round((workerOf(ctx.world)?.config.memoryLimit ?? 0) / MIB));

/** Line 4: the measurement line (or its variants). */
const MEASURE = 'm34-measure';
const RESTARTS_AFTER_BATCH = 'm34-restarts-after-batch';
/** Lines 5 and 6: the memory takeaway and the ask for the emails. */
const FITS = 'm34-fits';
const QUEUE_DOWN = 'm34-queue-down';
/** Line 7: the emails takeaway. */
const MAILS = 'm34-mails';

/** The user saw that the new worker finished the batch alive. */
const sawItSurvive = (ctx: LumenCtx): boolean =>
  sawBatchDone(ctx, Math.max(0, recreation(ctx))) || fired(ctx, RESTARTS_AFTER_BATCH);

/** The user saw the emails go out: in the logs of the worker that sent them, or in the queue. */
const sawMails = (ctx: LumenCtx): boolean => {
  if (fired(ctx, QUEUE_DOWN)) return true;
  if (!workerApplied(ctx)) return false;
  if (sawEmailsSent(ctx, recreation(ctx))) return true;
  const patched = workerUpdates(ctx).findLast((u) => u.memory)?.index;
  return oldDidTheBatch(ctx) && patched !== undefined && sawEmailsSent(ctx, patched);
};

const mailsAsk = lucia(
  'Los mails esperan en la cola a que termine las facturas. Fijate que empiecen a salir.',
);

/** M3.4's closing (by how the loop was cut in M3.3). */
const m34Closing = (ctx: LumenCtx) => {
  const viaUpdate = workerUpdates(ctx).some((u) => u.restart === 'no');
  const stopped = ctx.events.some(
    (e, i) =>
      e.type === 'command.executed' &&
      e.exitCode === 0 &&
      (namesWorker(ctx, e.argv, ['stop', 'kill'], i) || composeOnWorker(e.argv, ['stop'])),
  );
  return [
    lucia(
      viaUpdate
        ? 'Joya 👌 El `update` de recién se fue con el contenedor viejo: el nuevo volvió a `unless-stopped`. Compose lo arma con lo que dice el archivo; por eso el límite va ahí y no con `docker update`.'
        : stopped
          ? 'Joya 👌 Y fijate que el `stop` de antes no hizo falta deshacerlo: Compose armó un contenedor nuevo con todo lo que dice el `compose.yaml`, la memoria y la política `unless-stopped`.'
          : 'Joya 👌 Y fijate: el contenedor nuevo volvió a `unless-stopped`. Compose lo arma con todo lo que dice el `compose.yaml`, y lo que no está en el archivo se pierde en la próxima recreación; por eso el límite va ahí y no con `docker update`.',
    ),
    lucia(
      `Y el ticket queda abierto: con ${limitText(ctx)} compramos tiempo, pero si un día son el doble de facturas, volvemos a estar acá.`,
    ),
  ];
};

/** The closing, on the next command after Caro's line or 10 s; M3.5, the same after it (D238). */
const afterMails = nextCommandOr45s('m34-mails', (ctx) => fired(ctx, MAILS), NEXT_OR);
const closeM34 = closingThenWait('m34', afterMails.done, m34Closing, NEXT_OR);

/** The services of the file, as written (null: Compose cannot read it). */
const services = (ctx: LumenCtx) => fileServices(composeNow(ctx));
const WORKER_LIMIT = ['services', 'worker', 'mem_limit'];
const misplacedLimit = (ctx: LumenCtx): boolean =>
  misplacedKey(composeNow(ctx), 'worker', 'mem_limit');

/** The reactions to the user's edit of `mem_limit` (D251). */
const m34Edits: LumenReaction[] = [
  savedNotApplied({
    id: 'm34-saved-not-applied',
    ready: fileLimitFits,
    applied: workerApplied,
    path: COMPOSE_PATH,
    from: 0,
  }),
  {
    id: 'm34-new-file',
    when: (e) =>
      e.type === 'file.saved' &&
      e.place === 'server' &&
      e.path.endsWith('/compose.yaml') &&
      e.path !== COMPOSE_PATH,
    say: [
      lucia('Ese `compose.yaml` es nuevo, en otra carpeta. El de la tienda está en `/srv/lumen`.'),
    ],
  },
  wrongService('m34-wrong-service', (ctx) =>
    fileUnchanged(ctx)
      ? Object.entries(services(ctx) ?? {}).find(
          ([name, service]) => name !== 'worker' && asMap(service).mem_limit !== undefined,
        )?.[0]
      : undefined,
  ),
  wrongLevel('m34-wrong-level', misplacedLimit),
  {
    id: 'm34-no-unit',
    holds: (ctx) => {
      const raw = composeValue(ctx, WORKER_LIMIT);
      return /^\d+$/.test(String(raw ?? '')) && (sizeOf(raw) ?? 0) < 6 * MIB;
    },
    say: (ctx) => [lucia(`¿${String(composeValue(ctx, WORKER_LIMIT))} qué? Sin unidad son bytes.`)],
  },
  {
    id: 'm34-no-limit',
    holds: (ctx) =>
      services(ctx)?.worker !== undefined && workerFileLimit(ctx) === 0 && !misplacedLimit(ctx),
    say: [
      lucia(
        'Sin límite, si un día se descontrola se come la memoria de todo el server. Ponele uno.',
      ),
    ],
  },
  {
    id: 'm34-too-low',
    holds: (ctx) => {
      const w = workerOf(ctx.world);
      return (
        w !== undefined &&
        replacedWorker(ctx) &&
        w.config.memoryLimit !== MEMORY_BEFORE &&
        // Early on, the waits between deaths are too short to be caught `Restarting`.
        (w.state.restartCount > 0 || (w.state.oomKilled === true && w.state.status !== 'running'))
      );
    },
    say: [lucia('Volvió a morir. ¿Cuánto le dejaste?')],
  },
  {
    id: 'm34-too-much',
    holds: (ctx) =>
      workerApplied(ctx) && (workerOf(ctx.world)?.config.memoryLimit ?? 0) > 1024 * MIB,
    say: [lucia('Anda, pero ¿tanto? Quedamos en 512.')],
  },
];

const m34: LumenMission = {
  id: 'M3.4',
  title: 'Arreglalo de verdad',
  type: 'repair',
  // The user edits the file (D252): edited already, only the apply is asked; applied already, the
  // mission opens at the measurement line.
  trigger: (ctx) =>
    workerApplied(ctx)
      ? []
      : [
          ...(fileLimitFits(ctx)
            ? [lucia(`${ALREADY_EDITED} Aplicalo.`)]
            : [lucia('Subile el límite al worker a `512m` en el `compose.yaml` y aplicalo.')]),
          lucia(
            'Ojo, que esto es un parche: el problema de fondo es cargar 5000 facturas en memoria de una. Le abro un ticket al equipo de la API. Pero hoy necesitamos que salgan los mails.',
          ),
        ],
  goal: 'Subile la memoria al worker en el `compose.yaml`, aplicalo y fijate que los mails salgan.',
  complete: closeM34.complete,
  hints: [
    'El límite está en el `compose.yaml`, en el bloque del worker. Y el contenedor ya existía: ¿qué hace falta para que tome el cambio?',
    '`nano /srv/lumen/compose.yaml`, bloque `worker`, la línea `mem_limit`. Después, en `/srv/lumen`, `docker compose up -d worker` (Compose habla en servicios). Apenas arranca, mientras procesa las facturas, `docker stats --no-stream`: la fila del worker. Después, `docker logs lumen-worker`: ¿manda mails?',
    'La línea queda `mem_limit: 512m`, con los mismos espacios adelante; Ctrl+O guarda y Ctrl+X sale. `docker compose up -d worker` ve que la configuración de `worker` cambió (`mem_limit`) y lo recrea: contenedor nuevo, con 512 MB, `RestartCount` en 0 y la política del archivo, `unless-stopped`. Durante las facturas (unos 40 segundos), `docker stats --no-stream` lo muestra en unos 400 de 512: entra, con poco margen. Después sus logs dicen `Sent … order confirmation emails` (y `docker exec lumen-redis redis-cli llen queue:emails` devuelve cada vez menos).',
  ],
  reactions: [
    {
      id: 'm34-started-old',
      when: (e, ctx) =>
        e.type === 'command.executed' &&
        e.exitCode === 0 &&
        // Not recreated with the change yet: it still has the limit of before.
        workerOf(ctx.world)?.config.memoryLimit === MEMORY_BEFORE &&
        (namesWorker(ctx, e.argv, ['start', 'restart']) ||
          composeOnWorker(e.argv, ['start', 'restart'])),
      say: [
        lucia(
          'Ese es el contenedor de antes, con 256 MB. El límite va en el archivo, y le llega solo a un contenedor nuevo. Como la key del martes 😉',
        ),
      ],
    },
    ...m34Edits,
    {
      // Marker: an `llen` after the recreation printed a lower queue (the worker already sent).
      id: QUEUE_DOWN,
      when: (_e, ctx) => {
        const value = llenAt(ctx, current(ctx));
        return (
          value !== undefined &&
          recreation(ctx) !== -1 &&
          (value === 0 || newWorkerSent(ctx) || oldDidTheBatch(ctx))
        );
      },
      say: [],
    },
    {
      // Marker: its `RestartCount`, read as 0 after the batch (proof it finished alive).
      id: RESTARTS_AFTER_BATCH,
      when: (e, ctx) =>
        e.type === 'terminal.output' && batchDone(ctx) && showedRestartCount(ctx, current(ctx), 0),
      say: [],
    },
    {
      // 2 s after the recreation, while the new worker loads the batch (D240).
      id: MEASURE,
      holds: workerApplied,
      for: 2_000,
      say: (ctx) =>
        oldDidTheBatch(ctx)
          ? [
              lucia(
                'Arrancó, ahora con la memoria del archivo. Las facturas ya las había terminado el de antes.',
              ),
            ]
          : batchDone(ctx) || batchPeak(ctx) !== undefined
            ? []
            : [
                lucia(
                  `Arrancó, y ya está con las facturas. ¿Le alcanza con ${limitText(ctx)}, o va a volver a morir? Medilo ahora, mientras las procesa.`,
                ),
              ],
    },
    {
      // The batch ended unmeasured (a wait said, D239).
      id: 'm34-batch-unmeasured',
      holds: (ctx) =>
        fired(ctx, MEASURE) &&
        batchDone(ctx) &&
        batchPeak(ctx) === undefined &&
        !sawItSurvive(ctx) &&
        !fired(ctx, FITS),
      say: [
        lucia(
          'Ya terminó las facturas. El pico te lo perdiste: fijate al menos si pasó el batch sin morir.',
        ),
      ],
    },
    {
      id: FITS,
      holds: (ctx) =>
        fired(ctx, MEASURE) &&
        workerApplied(ctx) &&
        (oldDidTheBatch(ctx) || batchPeak(ctx) !== undefined || sawItSurvive(ctx)),
      say: (ctx) => [
        ...(oldDidTheBatch(ctx)
          ? []
          : [
              lucia(
                batchPeak(ctx) !== undefined
                  ? `Unos ${peakText(ctx)} de ${limitText(ctx)}: entra, con margen finito.`
                  : 'Terminó las facturas sin morir: entra. Con cuánto margen, no sabemos: el pico no lo medimos.',
              ),
            ]),
        ...(sawMails(ctx) ? [] : [mailsAsk]),
      ],
    },
    {
      id: 'm34-mails-too-early',
      when: (e, ctx) =>
        e.type === 'terminal.output' &&
        fired(ctx, FITS) &&
        workerApplied(ctx) &&
        !oldDidTheBatch(ctx) &&
        !batchDone(ctx) &&
        ((llenAt(ctx, current(ctx)) ?? 0) > 0 || sawWorkerLogs(ctx, current(ctx))),
      say: [
        lucia(
          'Todavía está con las facturas: primero termina eso, después los mails. Dale un minuto y mirá de nuevo.',
        ),
      ],
    },
    {
      id: MAILS,
      holds: (ctx) => fired(ctx, FITS) && sawMails(ctx),
      say: [
        lucia('Están saliendo 🎉 Le aviso a Caro.'),
        caro('¡Ya me están contestando clientes que les llegó el mail! 🙌 Gracias.'),
      ],
    },
    ...afterMails.reactions,
    ...closeM34.reactions,
  ],
  closing: [],
  manual: ['docker-stats', 'patch-vs-root-cause'],
};

// --- M3.5 ---------------------------------------------------------------------------------------

const CLEANUP = 'm35-cleanup';
const M35_CLOSING = lucia(
  'Listo, sin basura 👌 Y quedó claro algo: si un día hace falta una página de mantenimiento en el 80, primero hay que sacar a `lumen-web` de ahí. Eso, cuando pase, lo planeamos juntos 😉',
);

/** The takeaway, once the test page was seen. */
const PAGE = 'm35-page';

/** The port of an address (80 when it says none). */
const portOf = (url: string): number => Number(/:(\d+)(?:\/|$)/.exec(url)?.[1] ?? 80);

/** A test container runs with a published port the Browser has not visited. */
const runningUnseen = (ctx: LumenCtx): boolean => {
  const ids = runContainers(ctx);
  return ctx.world.containers.some(
    (c) =>
      ids.includes(c.id) &&
      c.state.status === 'running' &&
      c.config.ports.length > 0 &&
      !ctx.events.some(
        (e) =>
          e.type === 'browser.visit' &&
          visited(e, PROD01_NAMES) &&
          c.config.ports.some((p) => p.hostPort === portOf(e.url)),
      ),
  );
};

/** A Browser visit in this mission to one of these hosts. */
const visited = (e: LumenEvent, hosts: string[]): boolean => {
  if (e.type !== 'browser.visit') return false;
  const host = /^(?:[a-z]+:\/\/)?([^/:]+)/i.exec(e.url)?.[1]?.toLowerCase();
  return host !== undefined && hosts.includes(host);
};

const M35_LINE2 = 'm35-line-2';
const M35_LINE3 = 'm35-line-3';

/** M3.5's lines 2 and 3, each after the reading time of the one before (D238). */
const m35Lines: LumenReaction[] = [
  {
    id: M35_LINE2,
    holds: () => true,
    for: READING,
    say: [
      lucia(
        'Arranquemos por lo básico: levantá un nginx a mano con `docker run`, llamalo `status`, publicalo en el 80, que es por donde entran los clientes, y miralo desde el navegador.',
      ),
    ],
  },
  {
    id: M35_LINE3,
    holds: (ctx) => fired(ctx, M35_LINE2),
    for: READING,
    say: [
      lucia(
        'En el navegador, el server es `http://prod-01.lumen.example`: el nombre completo de `prod-01`, el que figura como `HostName` en tu `~/.ssh/config`. `lumen.example` a secas es la tienda, no el server.',
      ),
    ],
  },
];

const m35: LumenMission = {
  id: 'M3.5',
  title: 'Página de mantenimiento',
  type: 'intervene',
  // Line 1 only: lines 2 and 3 follow with the reading time (D238; with M3.4's closing and
  // Caro's thanks they were a burst of six).
  trigger: [
    lucia(
      'Otra cosa, por lo de anoche: Caro me preguntó qué ven los clientes si un día se cae la tienda entera. Hoy, un error pelado. Quiero un plan B: una página de mantenimiento.',
    ),
  ],
  goal: 'Levantá un nginx de prueba con `docker run`, miralo desde el navegador y después borralo.',
  // (1) the page, and (2) the cleanup: no container from `docker run` of this act is left.
  complete: (ctx) => fired(ctx, PAGE) && leftovers(ctx).length === 0,
  hints: [
    'Un contenedor suelto se crea con una imagen y algunas opciones: cómo se llama y qué puerto del server conecta con cuál del contenedor. Si algo falla, el mensaje dice qué.',
    '`docker run -d --name status -p 8080:80 nginx`: el de la izquierda es el puerto del server; el de la derecha, el del contenedor. Miralo en `http://prod-01.lumen.example:8080`. Si un intento anterior falló, `docker ps -a` muestra lo que quedó.',
    'El 80 del server ya lo tiene `lumen-web` (`0.0.0.0:80->80/tcp` en `docker ps`): por eso `-p 80:80` falla con `port is already allocated`. Aun así, el contenedor quedó creado (`Created`) con el nombre `status`: borralo con `docker rm status` y corré `docker run -d --name status -p 8080:80 nginx`. En el navegador, `http://prod-01.lumen.example:8080` muestra «Welcome to nginx!» (y `docker logs status` muestra el pedido con un `200 896`). Al final, `docker rm -f status`.',
  ],
  reactions: [
    ...m35Lines,
    {
      // Branch A: the first port-80 bind failure of the mission.
      id: 'm35-port-taken',
      when: (e) => e.type === 'port.bind.failed' && e.port === 80,
      say: [
        lucia(
          'Uh, cierto 🤦‍♀️ El 80 del server ya lo tiene alguien. Fijate quién, y para la prueba usá otro puerto del server.',
        ),
      ],
    },
    {
      id: PAGE,
      holds: (ctx) => fired(ctx, M35_LINE3) && sawNginxPage(ctx),
      say: (ctx) => [
        lucia(
          port80Failed(ctx)
            ? '¡Anda! El 80 del server es uno solo, y es de `lumen-web`.'
            : '¡Anda! Te había dicho el 80, y con ese fallaba: el 80 del server es uno solo, y es de `lumen-web`.',
        ),
      ],
    },
    {
      id: CLEANUP,
      holds: (ctx) => fired(ctx, PAGE) && leftovers(ctx).length > 0,
      say: [lucia('Ahora borralo, que era una prueba: regla de oro número 4 de la wiki.')],
    },
    {
      id: 'm35-not-looked-at',
      holds: runningUnseen,
      for: 45_000,
      say: [
        lucia(
          'Ya está corriendo. Miralo en el navegador: el nombre del server, dos puntos y el puerto que elegiste.',
        ),
      ],
    },
    {
      id: 'm35-name-taken',
      when: (e, ctx) => {
        if (e.type !== 'terminal.output') return false;
        const name = /Conflict\. The container name "\/([^"]+)" is already in use/.exec(
          printed(e),
        )?.[1];
        const taken = name ? ctx.world.containers.find((c) => c.name === name) : undefined;
        return taken !== undefined && runContainers(ctx).includes(taken.id);
      },
      say: [
        lucia(
          'Ese nombre lo tiene el `status` del intento anterior: quedó `Created`, aunque nunca arrancó. Fijate en `docker ps -a`.',
        ),
      ],
    },
    {
      id: 'm35-wrong-side',
      when: (e, ctx) => {
        if (e.type !== 'browser.visit' || e.outcome !== 'refused' || !visited(e, PROD01_NAMES))
          return false;
        const port = portOf(e.url);
        const ids = runContainers(ctx);
        return ctx.world.containers.some(
          (c) =>
            ids.includes(c.id) &&
            c.state.status === 'running' &&
            repositoryOf(c.image) === 'nginx' &&
            c.config.ports.some(
              (p) => p.hostPort === port && p.hostIp === '0.0.0.0' && p.containerPort !== 80,
            ),
        );
      },
      say: [
        lucia(
          'El de la derecha es el puerto adentro del contenedor, y nginx escucha en el 80. ¿Adónde estás mandando los pedidos?',
        ),
      ],
    },
    {
      id: 'm35-https',
      when: (e) => e.type === 'browser.visit' && e.outcome === 'tls' && visited(e, PROD01_NAMES),
      say: [
        lucia(
          'Ese error es por el `https://`: nginx recién instalado habla HTTP pelado, sin certificado. Probá con `http://`.',
        ),
      ],
    },
    {
      id: 'm35-store-name',
      // The store's address with a port: the user looks for the container on the store's name.
      when: (e) =>
        visited(e, ['lumen.example']) &&
        /lumen\.example:\d+/i.test(e.type === 'browser.visit' ? e.url : ''),
      say: [
        lucia(
          '`lumen.example` es la dirección de la tienda, no la del server. El contenedor corre en el server: `http://prod-01.lumen.example` y el puerto.',
        ),
      ],
    },
    {
      id: 'm35-localhost',
      when: (e) => visited(e, ['localhost', '127.0.0.1']),
      say: [
        lucia(
          'Ojo: `localhost` en tu navegador es tu notebook, y el contenedor corre en el server. Probá con `prod-01.lumen.example`.',
        ),
      ],
    },
    {
      id: 'm35-foreground',
      // When the container starts: a help request (`-help`) or a failed run starts none.
      when: (e, ctx) => {
        if (e.type !== 'container.started') return false;
        const call = commandOfLine(ctx);
        return (
          call !== null &&
          call.group === '' &&
          call.sub === 'run' &&
          !hasShort(call.args, 'd', 'detach')
        );
      },
      say: [
        lucia(
          'Así quedó pegado a tu terminal: si cortás con Ctrl+C, se frena. Con `-d` queda andando de fondo.',
        ),
      ],
    },
    {
      // The running test container was removed, but a `Created` one of the act is still there.
      id: 'm35-leftover',
      holds: (ctx) => {
        const ids = runContainers(ctx);
        const removedRunning = ctx.events.some(
          (e) =>
            e.type === 'container.removed' &&
            ids.includes(e.id) &&
            ctx.events.some((s) => s.type === 'container.started' && s.id === e.id),
        );
        return removedRunning && leftovers(ctx).some((c) => c.state.status === 'created');
      },
      for: 20_000,
      say: [lucia('Bien. ¿Y el del primer intento? Fijate en `docker ps -a`.')],
    },
    {
      id: 'm35-copy-of-store',
      when: (e, ctx) => {
        if (e.type !== 'browser.visit' || e.outcome !== 'page' || e.status !== 200) return false;
        const served = e.served;
        return (
          served !== undefined &&
          served.standalone &&
          runContainers(ctx).includes(served.id) &&
          repositoryOf(served.image) !== 'nginx'
        );
      },
      say: (_ctx, e) => [
        e?.type === 'browser.visit' && repositoryOf(e.served?.image ?? '') === 'lumen-web'
          ? lucia(
              'Anda, pero esa es una copia de la tienda, no una página aparte 🙂 Para la prueba alcanza un nginx pelado: la imagen `nginx`.',
            )
          : lucia('Anda, pero esa no es la imagen `nginx`.'),
      ],
    },
  ],
  closing: (ctx) =>
    ctx.fired.includes(CLEANUP)
      ? [M35_CLOSING]
      : [lucia('Y veo que ya lo borraste 👌'), M35_CLOSING],
  manual: ['docker-run', 'publishing-ports'],
};

// --- Challenge ----------------------------------------------------------------------------------

const SERVICES = [WEB, API, WORKER, 'lumen-redis', 'lumen-db'];

/** The five services run, and none is restarting or `unhealthy`. */
const allHealthy = (world: DockerWorld): boolean =>
  SERVICES.every((name) =>
    world.containers.some((c) => c.name === name && c.state.status === 'running'),
  ) &&
  !world.containers.some((c) => c.state.status === 'restarting' || c.state.health === 'unhealthy');

/** A host port published by something other than the store's web, or undefined. */
const strayPort = (world: DockerWorld): number | undefined =>
  world.containers
    .filter((c) => c.name !== WEB && c.state.status === 'running')
    .flatMap((c) => c.config.ports.map((p) => p.hostPort))[0];

/** This event listed the containers with their STATUS and PORTS. */
const listedNow = (e: LumenEvent, ctx: LumenCtx): boolean => {
  const l = look(e, ctx.world);
  return (
    l !== null &&
    l.event.exitCode === 0 &&
    listingShows(l, '.Ports') &&
    listingShows(l, '.Status', '.State')
  );
};

/** The last `stats` of the challenge with a row for every running container. */
const fullStats = (ctx: LumenCtx): StatsLine[] | undefined => {
  const running = ctx.world.containers
    .filter((c) => c.state.status === 'running')
    .map((c) => c.name);
  return lastStats(ctx, missionStart(ctx), (rows) =>
    running.every((name) => rows.some((r) => r.name === name)),
  )?.rows;
};

const biggest = (ctx: LumenCtx): string | undefined =>
  fullStats(ctx)?.reduce<StatsLine | undefined>(
    (top, r) => (top === undefined || r.memory > top.memory ? r : top),
    undefined,
  )?.name;

function memoryOption(name: string, wrong: string, right?: string): LumenOption {
  const correct = (ctx: LumenCtx) => biggest(ctx) === name;
  return {
    id: name,
    text: `\`${name}\``,
    correct,
    // script gap: only `lumen-db` has a reply when it is right.
    reply: (ctx) => [lucia(correct(ctx) ? (right ?? 'Anotado.') : wrong)],
  };
}

const SANE = 'h-sane';
const memoryAnswered = answered<DockerWorld, LumenEvent>('h-memory');

const challenge: LumenMission = {
  id: CHALLENGE,
  title: 'Chequeo de salud',
  type: 'challenge',
  trigger: [
    lucia(
      'Antes de cerrar, confirmame que todo quedó sano: estado, puertos y memoria. Sin ayudita 😉',
    ),
  ],
  goal: 'Comprobá que prod-01 quedó sano: estado, puertos y memoria.',
  complete: (ctx) => fired(ctx, SANE),
  questions: [
    {
      id: 'h-memory',
      ask: [lucia('¿Qué contenedor usa más memoria ahora?')],
      askWhenOpen: true,
      gate: (ctx) => fullStats(ctx) !== undefined,
      options: [
        // script gap: no reply is given for `lumen-db` when it is not the biggest; the API's and
        // Redis's is used.
        memoryOption(
          'lumen-db',
          'Mirá la columna MEM USAGE.',
          'Anotado. Y es normal: una base de datos usa memoria a propósito, para tener los datos a mano. Fijate que no tiene límite.',
        ),
        memoryOption(
          WORKER,
          'Su MEM % es sobre su propio límite, no sobre todo el server. En MEM USAGE, ¿quién usa más?',
        ),
        memoryOption(API, 'Mirá la columna MEM USAGE.'),
        memoryOption('lumen-redis', 'Mirá la columna MEM USAGE.'),
      ],
    },
  ],
  // Only the conceptual hint of what is missing (as Act 1's challenge).
  hints: [
    (ctx) =>
      fired(ctx, SANE)
        ? 'Docker te puede sacar una foto de cuánto usa cada contenedor.'
        : 'El estado de cada contenedor y qué puerto del server va a cuál están en un listado que ya conocés.',
  ],
  hintStage: (ctx) => (fired(ctx, SANE) ? 'memory' : 'state'),
  reactions: [
    {
      id: SANE,
      when: (e, ctx) =>
        listedNow(e, ctx) && allHealthy(ctx.world) && strayPort(ctx.world) === undefined,
      say: [],
    },
    {
      // Each look at a server that is not sane.
      id: 'h-not-sane',
      once: false,
      when: (e, ctx) =>
        listedNow(e, ctx) && !(allHealthy(ctx.world) && strayPort(ctx.world) === undefined),
      say: (ctx) => [
        lucia(
          allHealthy(ctx.world)
            ? `¿Y ese ${strayPort(ctx.world) ?? ''}? Regla 4 😉`
            : '¿Seguro? Mirá bien la columna STATUS.',
        ),
      ],
    },
    {
      id: 'h-half',
      holds: (ctx) => fired(ctx, SANE) !== memoryAnswered(ctx),
      for: 30_000,
      say: (ctx) => [
        lucia(
          fired(ctx, SANE)
            ? 'Estado y puertos, bien. ¿Y la memoria?'
            : 'Memoria, bien. ¿Y el estado y los puertos?',
        ),
      ],
    },
  ],
  closing: [lucia('Todo sano 👌')],
};

// --- MVP close: the Wiki update -----------------------------------------------------------------

const opensWiki = (e: LumenEvent): boolean =>
  (e.type === 'browser.visit' || e.type === 'wiki.read') && e.url.startsWith(LUMEN.sites.wiki);

/** The act's last lines: on the next command, on opening the Wiki, or 10 s after the line. */
const afterWiki = nextCommandOr45s('m3-wiki', () => true, NEXT_OR);

const wikiClose: LumenMission = {
  id: WIKI_CLOSE,
  title: 'La wiki',
  type: 'tour',
  // W1 to W4, applied at her message; nothing is asked (D258).
  effects: MVP_WIKI_EFFECTS,
  trigger: [
    lucia(
      'La wiki ya está al día: la versión, la ruta y dos filas nuevas en el runbook, con lo que hiciste estos tres días. Mirala si querés.',
    ),
  ],
  goal: 'Lucía actualizó la wiki con lo de hoy.',
  complete: (ctx) => afterWiki.done(ctx) || ctx.missionEvents.some(opensWiki),
  hints: [],
  reactions: afterWiki.reactions,
  closing: [],
};

// --- The act ------------------------------------------------------------------------------------

export const act3: Act<DockerWorld, LumenEvent> = {
  id: 'act3',
  title: 'Acto 3 — Una noche movida',
  initialState: act3World,
  // "Al día siguiente": no chat lines; Primer Día tells the jump (see `intro`).
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'Los mails no salen y el worker se reinicia una y otra vez. Averiguás qué le pasa, cortás el loop y lo dejás andando.',
    topics: [
      'Loops de reinicio',
      'Códigos de salida',
      'Medir cuánto usa un contenedor',
      'Parche o causa de fondo',
    ],
    commands: ['docker inspect -f', 'docker stats', 'docker update', 'docker run', 'mem_limit'],
  },
  intro: 'Al día siguiente',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma en Lumen. Es tu tercer día: prod-01 corre la tienda con Compose, desde `/srv/lumen`.',
    ),
    lucia(
      'Ayer arreglaste el checkout: faltaba una key en el `.env`, y la API la tomó recién cuando la recreaste.',
    ),
    lucia('Caro es de Soporte: es la primera que se entera cuando a los clientes les pasa algo.'),
  ],
  assumes:
    'Este acto asume que ya sabés usar `docker ps`, `logs`, `exec` e `inspect` (con `-f`), qué es una política de reinicio, y que un cambio de configuración se aplica recreando con `docker compose up -d` desde `/srv/lumen`.',
  // Every Prologue, Act 1 and Act 2 entry is available from the start of Act 3.
  manual: MANUAL.filter((e) => e.act <= 2).map((e) => e.id),
  // Act 2's Map (the boxes, the project frame and the `.env` node), and Act 3's pieces as the
  // user discovers them.
  mapStart: ['all', 'env-file', 'act3'],
  // The act closes with every Act 3 piece of the Map shown.
  mapReveal: ['resources'],
  reactions: [
    dockerOnNotebook,
    wrongFolder,
    containerAsService,
    recreatedEverything,
    restartedProject,
    removedWorker,
    patchedByHand,
    scheduledRestart,
    recreatedBeforeChange,
    composeBeforeChange,
    brokenFile,
    emptyVariable(),
    storeDown,
    ...outageReactions(),
  ],
  // The first match answers, in the script's order (guard 4's M3.5 line before the plain one).
  guards: [
    composeDown,
    attachedUpGuard('worker', (ctx) => EVIDENCE.includes(ctx.mission ?? '')),
    outsideIncident,
    theStoreInM35,
    theStore,
    theEvidence,
    earlyEdit,
  ],
  missions: [m31, m32, m33, m34, m35],
  challenge,
  epilogue: wikiClose,
  closing: [
    lucia(
      'Tres días y ya apagaste dos incendios: un checkout sin key y un worker sin memoria. Y en los dos miraste antes de tocar.',
    ),
    lucia('Primera semana superada, y eso que recién es miércoles 😄'),
  ],
  estimatedMinutes: 21,
};
