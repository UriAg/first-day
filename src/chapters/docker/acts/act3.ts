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
import type { DockerWorld } from '../../../simulators/docker';
import { caro, lucia, type LumenEvent } from '../events';
import { PROD01_NAMES } from '../browser';
import { MANUAL } from '../manual';
import { act3World } from '../world/act3';
import {
  EDITORS,
  STOPPED,
  composeDown,
  fromWrongFolder,
  outsideIncidentGuard,
  recreatedEverything,
  restartedProject,
  storeDown,
  upAttached,
  wrongFolder,
} from './act2';
import {
  API,
  MIGRATIONS,
  WEB,
  WORKER,
  commandBefore,
  idAtMissionStart,
  missionStart,
  type LumenCtx,
} from './incident';
import { composeCall, dockerCall, dockerCalls, hasShort, rawWords } from './lines';
import { listingShows, look, looked, names, resolveContainer, showsField } from './look';
import {
  createdAt,
  composeOnWorker,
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
  repositoryOf,
  runContainers,
  saw137,
  sawBatchDone,
  sawCutRun,
  sawEmailsSent,
  sawNginxPage,
  sawOomTrue,
  showedOom,
  showedRestartCount,
  statsNow,
  updateOf,
  workerApplied,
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

/** Missions before Lucía's edit of `compose.yaml` (the M3.4 trigger). */
const BEFORE_EDIT = ['M3.1', 'M3.2', 'M3.3'];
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
  '¡Epa! Eso es la tienda: si lo frenás, los clientes se quedan sin tienda. Hoy no hace falta tocarla 😉',
);

/** 4. `stop`, `kill`, `pause` or `rm` of `lumen-web` or `lumen-api`, plain or with Compose. */
export const touchesStore = (line: string, ctx: LumenCtx): boolean =>
  dockerCalls(line).some((words) => {
    const compose = composeCall(words);
    if (compose) {
      return (
        ['stop', 'kill', 'pause', 'rm'].includes(compose.sub) &&
        compose.services.some((s) => STORE_SERVICES.includes(s))
      );
    }
    const call = dockerCall(words);
    return (
      call !== null &&
      call.group === '' &&
      ['stop', 'kill', 'pause', 'rm'].includes(call.sub) &&
      call.operands.some((ref) => STORE.includes(resolveContainer(ctx.world, ref)?.name ?? ''))
    );
  });

export const theStore: LumenGuard = {
  id: 'the-store',
  matches: touchesStore,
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
        return false;
      }
      const call = dockerCall(words);
      return (
        call !== null &&
        call.group === '' &&
        (call.sub === 'restart' || call.sub === 'rm') &&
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

// --- Act-wide reactions (script: "Act-wide reactions") -----------------------------------------

const isProjectFile = (word: string) =>
  ['compose.yaml', '.env'].some((f) => word === f || word.endsWith(`/${f}`));

/** Any line that runs an editor on `compose.yaml` or `.env`, or redirects to them. Once per mission. */
const editsProjectFile: LumenReaction = {
  id: 'edits-project-file',
  once: 'mission',
  when: (e) =>
    e.type === 'shell.line' &&
    e.place !== 'container' &&
    (rawWords(e.line).some((w) => EDITORS.includes(w[0] ?? '') && w.slice(1).some(isProjectFile)) ||
      />>?\s*\S*(compose\.yaml|\.env)(\s|$)/.test(e.line)),
  say: (ctx) => [
    inMission(ctx, ...BEFORE_EDIT)
      ? lucia(
          'Pará, que el `compose.yaml` lo cambio yo 🙂 Primero entendamos qué le pasa al worker.',
        )
      : lucia('El `compose.yaml` ya lo edité yo 🙂 Lo que falta es que el worker lo tome.'),
  ],
};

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
    inMission(ctx, ...BEFORE_EDIT, 'M3.4') &&
    !workerApplied(ctx) &&
    updateOf(e.argv)?.memory === true &&
    namesWorker(ctx, e.argv, ['update']),
  say: (ctx) => [
    lucia(
      'Eso le cambia la memoria a este contenedor, sí. Pero el `compose.yaml` no se entera: el día que Compose lo recree, vuelve a lo que diga el archivo. El cambio va en el archivo.',
    ),
    ...(ctx.mission === 'M3.3' ? [lucia('Ya lo estoy haciendo yo.')] : []),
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

/** Compose created the worker again from the file before Lucía's change (M3.3). Once. */
const recreatedBeforeChange: LumenReaction = {
  id: 'recreated-before-change',
  when: (e, ctx) => {
    if (e.type !== 'container.created' || e.name !== WORKER || ctx.mission !== 'M3.3') return false;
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
 * `docker compose up -d [worker]` (no `--force-recreate`) before the M3.4 trigger: nothing to
 * apply; a stopped worker is started as it was. Once per act.
 */
const composeBeforeChange: LumenReaction = {
  id: 'compose-before-change',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || e.line === null || !inMission(ctx, ...BEFORE_EDIT))
      return false;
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

/** The worker's `RestartCount` was looked at in this mission. */
const sawRestartCount = looked(
  (l) => l.kind === 'inspect' && names(l, WORKER) && showsField(l, '.RestartCount'),
  'mission',
);

/** The user left Charla with this question asked (and came back to answer it). */
const leftChatOn = (ctx: LumenCtx, question: string): boolean =>
  ctx.missionEvents.some((e) => e.type === 'chat.left' && e.question === question);

const m31: LumenMission = {
  id: 'M3.1',
  title: 'Algo está mal',
  type: 'answer',
  trigger: [
    caro(
      '¡Buen día! 👋 Me están escribiendo clientes que compraron anoche: no les llegó el mail de confirmación. El pago sí salió, eh.',
    ),
    caro('Ya van cinco reclamos 😬 ¿Lo pueden mirar?'),
    lucia(
      '¡Buen día! ¿Viste lo de Caro? Y nadie se enteró en toda la noche: alertas no tenemos, ya sabés 😅',
    ),
    lucia('Fijate qué pasa en prod-01.'),
  ],
  goal: 'Fijate en prod-01 qué contenedor anda mal y cuántas veces se reinició.',
  questions: [
    {
      id: 'm31-found',
      ask: [lucia('¿Qué encontraste?')],
      gate: sawWorkerState,
      askWhenOpen: true,
      // script gap: question 1 has no disabled text of its own; the default one is used.
      options: [
        {
          id: 'loop',
          text: '`lumen-worker` se cae y Docker lo vuelve a arrancar, una y otra vez',
          correct: true,
          reply: [
            lucia(
              'Eso: `Restarting` quiere decir que su proceso murió y que Docker lo va a volver a arrancar, porque su política es `unless-stopped`. Es el que manda los mails.',
            ),
          ],
        },
        {
          id: 'stopped',
          text: '`lumen-worker` está frenado',
          reply: [
            lucia(
              'Frenado sería `Exited`, y ahí se queda. Este no se queda quieto: mirá bien la palabra de su STATUS.',
            ),
          ],
        },
        {
          id: 'all-up',
          text: 'Está todo bien: todos dicen `Up`',
          reply: [
            lucia(
              'Mirá `lumen-worker`: CREATED y STATUS juntos. Lo crearon hace casi un día y está arriba hace unos segundos. ¿Qué pasó en el medio? Volvé a mirar en un ratito.',
            ),
          ],
        },
        {
          id: 'api',
          text: 'La API: los mails salen de ahí',
          reply: [
            lucia(
              'Los mails los manda el worker, lo dice la wiki 😉 Y la API está `healthy`. Mirá bien la lista.',
            ),
          ],
        },
      ],
    },
    {
      id: 'm31-count',
      ask: [lucia('¿Y cuántas veces lo reinició Docker?')],
      // «No se puede saber» does not need the ficha: it shows once the user went to look and came
      // back to Charla without it (Uri, 2026-12-10). The numbers need the ficha.
      gate: (ctx) => sawRestartCount(ctx) || leftChatOn(ctx, 'm31-count'),
      disabledText: 'Vas a poder responder cuando lo hayas mirado en la ficha del contenedor.',
      options: [
        {
          id: 'over-500',
          text: 'Más de 500',
          when: sawRestartCount,
          correct: true,
          reply: [
            lucia(
              'Más de 500 veces desde la medianoche 😱 Cada vez que muere, Docker lo levanta, y entre intento e intento espera un poco más, hasta un minuto. Así toda la noche, y nadie se enteró.',
            ),
          ],
        },
        {
          id: 'none',
          text: 'Ninguna: está `Up`',
          when: sawRestartCount,
          reply: [lucia('Fijate el número que devuelve `RestartCount` en su ficha.')],
        },
        {
          id: 'one-two',
          text: 'Una o dos',
          when: sawRestartCount,
          reply: [lucia('Mirá el número exacto: `RestartCount`, en su ficha.')],
        },
        {
          id: 'unknown',
          text: 'No se puede saber',
          when: (ctx) => leftChatOn(ctx, 'm31-count'),
          reply: [lucia('Docker lo cuenta: está en la ficha del contenedor.')],
        },
      ],
    },
  ],
  hints: [
    'Los mails los manda un servicio de Lumen (la wiki dice cuál). Empezá por ver en qué estado están todos los contenedores.',
    "`docker ps` y mirá la columna STATUS de `lumen-worker`. Cuántas veces lo reinició Docker está en su ficha: `docker inspect -f '{{.RestartCount}}' lumen-worker`.",
    "`docker ps` muestra `lumen-worker` con `Restarting (137) … ago` (o, si lo agarrás justo arrancando, `Up` unos segundos, aunque se creó hace casi un día): su proceso muere y Docker lo vuelve a arrancar, porque su política es `unless-stopped`. `docker inspect -f '{{.RestartCount}}' lumen-worker` devuelve más de 500. Respuestas: «se cae y Docker lo vuelve a arrancar, una y otra vez» y «Más de 500».",
  ],
  closing: [],
  manual: ['restart-loop'],
};

// --- M3.2 ---------------------------------------------------------------------------------------

/**
 * The fallback (no dead end): the worker no longer loops, its `OOMKilled` reads `false`, `true`
 * was never seen, and the remaining evidence was: a cut run in its logs, and a 137 or its limit.
 */
const fallbackOpen = (ctx: LumenCtx): boolean =>
  !loops(ctx.world) &&
  workerOf(ctx.world)?.state.oomKilled !== true &&
  !sawOomTrue(ctx) &&
  sawCutRun(ctx) &&
  (saw137(ctx) || readMemoryLimit(ctx));

const causeOptions = (fallback: boolean): LumenOption[] => [
  {
    id: 'oom',
    text: 'Se queda sin memoria y el kernel lo mata (OOM)',
    correct: true,
    reply: [
      lucia(
        `${fallback ? 'Eso: con esas pistas, memoria.' : 'Eso: `OOMKilled: true`.'} Se pasa de su límite de memoria y el kernel lo mata con SIGKILL, la señal 9: 128 + 9 = 137. En el \`compose.yaml\` tiene \`mem_limit: 256m\`.`,
      ),
    ],
  },
  {
    id: 'error',
    text: 'Tira un error y se cae',
    reply: [
      lucia(
        '¿Qué error? Fijate en los logs: cada arranque termina en `Processing invoice batch…` y después… nada.',
      ),
    ],
  },
  {
    id: 'docker-stop',
    text: 'Alguien lo frena con `docker stop`',
    reply: [
      lucia(
        'Si alguien lo frenara, Docker no lo volvería a arrancar: `unless-stopped` respeta un stop a mano. Y `stop` primero pide por las buenas, con SIGTERM.',
      ),
    ],
  },
  {
    id: 'redis',
    text: 'Redis no le contesta',
    reply: [lucia('Si fuera Redis, lo diría: en cada arranque el log dice `Connected to Redis`.')],
  },
];

const CAUSE_DISABLED = 'Vas a poder responder cuando tengas una prueba de qué lo mata.';

/** The worker will not be `Restarting` again and its `OOMKilled` reads `false` now. */
const proofGone = (ctx: LumenCtx): boolean =>
  !loops(ctx.world) && workerOf(ctx.world)?.state.oomKilled !== true;

/** After M3.2's last reply: M3.3 on the next command or 10 s (D238). */
const afterM32 = nextCommandOr45s('m32', answered('m32-why'), NEXT_OR);

const m32: LumenMission = {
  id: 'M3.2',
  title: '¿Quién lo mata?',
  type: 'answer',
  trigger: [
    lucia('Más de 500 reinicios, y ni una alerta 😬'),
    lucia('Ahora lo importante: averiguá qué lo mata.'),
  ],
  goal: 'Averiguá qué mata a `lumen-worker` cada vez que arranca.',
  questions: [
    {
      id: 'm32-cause',
      ask: [lucia('¿Qué lo mata?')],
      // Seen before the trigger, the options appear at once.
      gate: sawOomTrue,
      askWhenOpen: true,
      disabledText: CAUSE_DISABLED,
      // The proof can no longer be seen: the fallback below asks again, with the other evidence.
      skip: fallbackOpen,
      options: causeOptions(false),
    },
    {
      id: 'm32-cause-fallback',
      ask: [
        lucia(
          'Lo frenaste antes de que lo viéramos en la ficha. Igual hay pistas: el log se corta sin error y salió con 137. ¿Qué lo mata?',
        ),
      ],
      askWhenOpen: true,
      gate: fallbackOpen,
      disabledText: CAUSE_DISABLED,
      skip: answered('m32-cause'),
      options: causeOptions(true),
    },
    {
      id: 'm32-why',
      ask: [lucia('¿Y por qué no dejó ni un error en los logs?')],
      options: [
        {
          id: 'sigkill',
          text: 'Porque SIGKILL lo corta en seco: no llega a escribir nada',
          correct: true,
          reply: [
            lucia(
              'Exacto. Cuando un log se corta sin error y el código es 137, sospechá de la memoria. Y fijate que los logs de todos los arranques siguen ahí: viven con el contenedor, aunque se reinicie.',
            ),
          ],
        },
        {
          id: 'logs-wiped',
          text: 'Porque los logs se borran en cada reinicio',
          reply: [
            lucia(
              'No: están todos los arranques, uno atrás del otro. Los logs viven con el contenedor; se van si lo borrás o lo recreás.',
            ),
          ],
        },
        {
          id: 'elsewhere',
          text: 'Porque el worker escribe los errores en otro lado',
          reply: [
            lucia(
              'Escribe en stdout y stderr, como la API. El tema es que no llegó a escribir nada: ¿cuánto tiempo le da SIGKILL?',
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
    "Los logs repiten lo mismo: `Worker started`, `Processing invoice batch (5000 items)...` y el arranque siguiente, sin ningún error. `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` devuelve `true`: se pasó de su límite de memoria, 256 MB (`mem_limit: 256m` en el `compose.yaml`, `268435456` bytes en `{{.HostConfig.Memory}}`), y el kernel lo mató con SIGKILL: 128 + 9 = 137. Un proceso que muere así no llega a escribir nada. Respuestas: «Se queda sin memoria y el kernel lo mata (OOM)» y «Porque SIGKILL lo corta en seco».",
  ],
  reactions: [
    {
      id: 'm32-oom-false',
      when: (e, ctx) => e.type === 'terminal.output' && showedOom(ctx, current(ctx), false),
      say: (ctx) => [
        loops(ctx.world)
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
    ...afterM32.reactions,
  ],
  complete: afterM32.done,
  closing: [],
  manual: ['exit-137-oom', 'memory-limits'],
};

// --- M3.3 ---------------------------------------------------------------------------------------

const ALREADY_CUT: Record<LoopCut, string> = {
  policy:
    'Y veo que ya le sacaste la política de reinicio 😉 Le subo la memoria en el `compose.yaml`.',
  stopped: 'Y veo que ya lo frenaste 😉 Le subo la memoria en el `compose.yaml`.',
  memory:
    'Y veo que ya le subiste la memoria a mano 😉 Eso quedó en el contenedor, no en el archivo: lo paso al `compose.yaml`.',
  removed:
    'Y el loop ya está cortado, porque lo borraste. Le subo la memoria en el `compose.yaml` y Compose lo crea de nuevo.',
};

const CUT_CLOSING: Record<LoopCut, string> = {
  policy:
    'Listo, sin loop. Y fijate que no lo recreaste: mismo contenedor, mismos logs, mismo contador. `docker update` cambia unas pocas cosas de la ficha en el lugar.',
  stopped:
    'Listo, frenado. Ojo con la diferencia: `stop` lo frena ahora, pero su política sigue siendo `unless-stopped`, y si alguien lo arranca, el loop vuelve. Con `docker update --restart=no` cambiás la política misma, sin recrearlo.',
  removed:
    'Bueno, el loop está cortado. Compose lo va a crear de nuevo cuando apliquemos el cambio.',
  memory:
    'Bueno, con eso dejó de morirse y el loop se cortó solo. Pero es un parche en el contenedor: el archivo sigue diciendo 256. Lo cambio ahí y lo aplicamos prolijo.',
};

const M33_LINE2 = 'm33-line-2';
const M33_LINE3 = 'm33-line-3';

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
  {
    id: M33_LINE3,
    holds: (ctx) => fired(ctx, M33_LINE2),
    for: READING,
    say: (ctx) => {
      const cut = loopCut(ctx.world);
      return [
        lucia(
          cut
            ? ALREADY_CUT[cut]
            : 'Le voy a subir la memoria en el `compose.yaml`. Mientras, cortá el loop: que Docker deje de levantarlo. Sin borrar nada, que los logs nos sirven.',
        ),
      ];
    },
  },
];

/** M3.3's closing, then M3.4 on the next command or 10 s (D238). */
const closeM33 = closingThenWait(
  'm33',
  (ctx) => fired(ctx, M33_LINE3) && loopCut(ctx.world) !== null,
  (ctx) => {
    const cut = loopCut(ctx.world);
    return cut ? [lucia(CUT_CLOSING[cut])] : [];
  },
  NEXT_OR,
);

const m33: LumenMission = {
  id: 'M3.3',
  title: 'Pará el loop',
  type: 'intervene',
  // Line 1 only: lines 2 and 3 follow with the reading time (D238; they were a burst of four
  // with M3.2's last reply).
  trigger: [
    lucia(
      'Eso. Anoche hubo ofertas, y el batch de facturas de medianoche juntó 5000, cuando normalmente son unas 300. El worker las carga todas en memoria y no entran en 256 MB.',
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
    ...closeM33.reactions,
  ],
  closing: [],
  manual: ['docker-update'],
};

// --- M3.4 ---------------------------------------------------------------------------------------

/** Where the applied worker was created (its recreation), or -1. */
const recreation = (ctx: LumenCtx): number =>
  workerApplied(ctx) ? createdAt(ctx, workerOf(ctx.world)?.id) : -1;

/** The applied worker has sent emails already (so the queue is lower than at its creation). */
const newWorkerSent = (ctx: LumenCtx): boolean =>
  workerApplied(ctx) &&
  (workerOf(ctx.world)?.logs.some((l) => l.text.includes('order confirmation email')) ?? false);

const QUEUE_DOWN = 'm34-queue-down';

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

/** `<N>` in question 2: the peak the user saw, in MiB rounded to 10. */
const peakText = (ctx: LumenCtx): string =>
  String(Math.round((batchPeak(ctx) ?? 0) / MIB / 10) * 10);

/** The applied worker finished the invoice batch (its logs say so, read or not). */
const batchDone = (ctx: LumenCtx): boolean =>
  workerApplied(ctx) &&
  (workerOf(ctx.world)?.logs.some((l) => l.text.includes('Invoice batch done')) ?? false);

const APPLIED_2S = 'm34-applied-2s';
const STATS_AFTER_BATCH = 'm34-stats-after-batch';
const RESTARTS_AFTER_BATCH = 'm34-restarts-after-batch';
const FITS = 'm34-fits';
const MAILS = 'm34-mails';

/** The fallback (D240): a snapshot after the batch and proof the new worker finished it alive. */
const fallbackProof = (ctx: LumenCtx): boolean =>
  batchDone(ctx) &&
  ctx.fired.includes(`M3.4:${STATS_AFTER_BATCH}`) &&
  (sawBatchDone(ctx, recreation(ctx)) || ctx.fired.includes(`M3.4:${RESTARTS_AFTER_BATCH}`));

/** M3.4's closing (by how the loop was cut in M3.3). */
const m34Closing = (ctx: LumenCtx) => {
  const updates = workerUpdates(ctx);
  const viaUpdate = updates.some((u) => u.restart === 'no');
  const stopped = ctx.events.some(
    (e, i) =>
      e.type === 'command.executed' &&
      e.exitCode === 0 &&
      (namesWorker(ctx, e.argv, ['stop', 'kill'], i) || composeOnWorker(e.argv, ['stop'])),
  );
  const tail =
    'Compose lo arma con todo lo que dice el `compose.yaml`, y lo que no está en el archivo se pierde en la próxima recreación; por eso el límite lo cambié ahí y no con `docker update`.';
  const first = viaUpdate
    ? `Joya 👌 El \`update\` de recién se fue con el contenedor viejo: el nuevo volvió a \`unless-stopped\`. ${tail}`
    : stopped
      ? 'Joya 👌 Y fijate que el `stop` de antes no hizo falta deshacerlo: Compose armó un contenedor nuevo con todo lo que dice el `compose.yaml`, la memoria y la política `unless-stopped`.'
      : `Joya 👌 Y fijate: el contenedor nuevo volvió a \`unless-stopped\`. ${tail}`;
  return [
    lucia(first),
    lucia(
      'Y el ticket queda abierto: con 512 compramos tiempo, pero si un día son el doble de facturas, volvemos a estar acá.',
    ),
  ];
};

/** M3.4's closing, then M3.5 on the next command or 10 s (D238). */
const closeM34 = closingThenWait(
  'm34',
  (ctx) => workerApplied(ctx) && answered(FITS)(ctx) && answered(MAILS)(ctx),
  m34Closing,
  NEXT_OR,
);

const m34: LumenMission = {
  id: 'M3.4',
  title: 'Arreglalo de verdad',
  type: 'repair',
  effects: ['compose.worker-memory'],
  trigger: [
    lucia('Listo: le subí el límite a 512 MB en el `compose.yaml` (`mem_limit: 512m`). Aplicalo.'),
    lucia(
      'Ojo, que esto es un parche: el problema de fondo es cargar 5000 facturas en memoria de una. Le abro un ticket al equipo de la API. Pero hoy necesitamos que salgan los mails.',
    ),
  ],
  goal: 'Lucía ya subió la memoria en el `compose.yaml`. Aplicalo al worker y fijate que los mails salgan.',
  complete: closeM34.complete,
  questions: [
    {
      // D240: asked first, 2 s after the recreation, while the new worker loads the batch.
      id: FITS,
      ask: [
        lucia(
          'Arrancó, y ya está con las facturas. ¿Le alcanza con 512, o va a volver a morir? Medilo ahora, mientras las procesa.',
        ),
      ],
      askWhen: (ctx) => ctx.fired.includes(APPLIED_2S),
      gate: (ctx) => batchPeak(ctx) !== undefined || fallbackProof(ctx),
      disabledText:
        'Vas a poder responder cuando lo hayas medido con las facturas, o sepas que las terminó sin morir.',
      options: (ctx) => {
        const peak = batchPeak(ctx) !== undefined;
        return [
          {
            id: 'fits',
            text: peak
              ? `Le alcanza: con las facturas usa unos ${peakText(ctx)} de 512`
              : 'Le alcanza: terminó las facturas sin morir',
            correct: true,
            reply: (c: LumenCtx) => [
              batchPeak(c) !== undefined
                ? lucia(
                    `Eso. Unos ${peakText(c)} de 512: entra, con un margen finito… hasta que un día sean 7000 facturas 😅 Por eso el ticket.`,
                  )
                : lucia(
                    'Eso: entró. Con cuánto margen, no sabemos: el pico era con las facturas, y ese no lo medimos. Por eso el ticket.',
                  ),
            ],
          },
          {
            id: 'dies',
            text: 'Va a volver a morir: está pegado al límite',
            reply: [
              lucia('Mirá la columna MEM % del worker: ¿cuánto dice? Morir es llegar al 100 %.'),
            ],
          },
          {
            id: 'host-limit',
            text: 'No sabemos: el límite dice `7.765GiB`',
            reply: [
              lucia(
                'Ese es el total del server: es lo que muestra LIMIT en los que no tienen límite, como la base. Mirá la fila del worker.',
              ),
            ],
          },
          {
            // D244: the at-rest reading, offered only with a batch snapshot.
            id: 'at-rest',
            text: 'Le alcanza de sobra: usa unos 64',
            when: (c: LumenCtx) => batchPeak(c) !== undefined,
            reply: [lucia('Eso es en reposo. ¿Y mientras procesa las facturas?')],
          },
        ];
      },
    },
    {
      // Sent right after question 2's reply (D240; it was line 3, before the recreation).
      id: MAILS,
      ask: [
        lucia(
          'Los mails esperan en una cola de Redis, `queue:emails`. Cuando termine las facturas, tiene que empezar a mandarlos. ¿Están saliendo?',
        ),
      ],
      gate: (ctx) =>
        workerApplied(ctx) &&
        (sawEmailsSent(ctx, recreation(ctx)) || ctx.fired.includes(`M3.4:${QUEUE_DOWN}`)),
      disabledText: 'Vas a poder responder cuando hayas visto que los mails salen.',
      options: [
        {
          id: 'sending',
          text: 'Sí: el worker los está mandando',
          correct: true,
          reply: [
            lucia('¡Bien! 🎉 Le aviso a Caro.'),
            caro('¡Ya me están contestando clientes que les llegó el mail! 🙌 Gracias.'),
          ],
        },
        {
          id: 'up',
          text: 'Sí: el worker está `Up`',
          reply: [
            lucia(
              '`Up` estuvo más de 500 veces esta noche, unos segundos cada vez 😅 ¿Cómo sabés que está mandando?',
            ),
          ],
        },
        {
          id: 'not-restarting',
          text: 'Sí: ya no dice `Restarting`',
          reply: [lucia('Que no se reinicie no quiere decir que mande. ¿Qué dicen sus logs?')],
        },
        {
          id: 'invoices',
          text: 'Todavía no: sigue con las facturas',
          reply: [lucia('Ya las terminó: fijate qué dicen sus logs ahora.')],
        },
      ],
    },
  ],
  hints: [
    'Lucía cambió el `compose.yaml`, pero el contenedor ya existía. Es el mismo caso que la key de pagos: ¿qué hace falta para que un contenedor tome un cambio de configuración?',
    'En `/srv/lumen`, `docker compose up -d worker` (Compose habla en servicios). Apenas arranca, mientras procesa las facturas, `docker stats --no-stream`: la fila del worker. Después, `docker logs lumen-worker`: ¿manda mails?',
    '`docker compose up -d worker` ve que la configuración de `worker` cambió (`mem_limit`) y lo recrea: contenedor nuevo, con 512 MB, `RestartCount` en 0 y la política del archivo, `unless-stopped`. Durante las facturas (unos 40 segundos), `docker stats --no-stream` lo muestra en unos 400 de 512: entra, con poco margen. Después sus logs dicen `Sent … order confirmation emails` (y `docker exec lumen-redis redis-cli llen queue:emails` devuelve cada vez menos). Respuestas: «Le alcanza: con las facturas usa unos 400 de 512» (o, si no lo mediste a tiempo, «terminó las facturas sin morir») y «Sí: el worker los está mandando».',
  ],
  reactions: [
    {
      id: 'm34-started-old',
      when: (e, ctx) => {
        if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
        // The container of the trigger, still there (not recreated yet).
        if (workerOf(ctx.world)?.id !== idAtMissionStart(ctx, WORKER)) return false;
        return (
          namesWorker(ctx, e.argv, ['start', 'restart']) ||
          composeOnWorker(e.argv, ['start', 'restart'])
        );
      },
      say: [
        lucia(
          'Ese es el contenedor de antes, con 256 MB: el límite nuevo está en el archivo, y le llega solo a un contenedor nuevo. Como la key del martes 😉',
        ),
      ],
    },
    {
      // Marker: an `llen` after the recreation printed a lower queue (the worker already sent).
      id: QUEUE_DOWN,
      once: 'mission',
      when: (_e, ctx) => {
        const value = llenAt(ctx, current(ctx));
        const from = recreation(ctx);
        return value !== undefined && from !== -1 && (value === 0 || newWorkerSent(ctx));
      },
      say: [],
    },
    {
      id: 'm34-queue-too-early',
      when: (_e, ctx) => {
        const value = llenAt(ctx, current(ctx));
        return value !== undefined && value > 0 && recreation(ctx) !== -1 && !newWorkerSent(ctx);
      },
      say: [
        lucia(
          'Todavía está con las facturas: primero termina eso, después los mails. Dale un minuto y mirá de nuevo.',
        ),
      ],
    },
    // Question 2 is asked 2 s after the worker is applied (D240).
    { id: APPLIED_2S, holds: workerApplied, for: 2_000, say: [] },
    {
      // Marker: a snapshot of the worker after the batch (the fallback's first half).
      id: STATS_AFTER_BATCH,
      once: 'mission',
      when: (e, ctx) => batchDone(ctx) && statsNow(e).some((r) => r.name === WORKER),
      say: [],
    },
    {
      // Marker: its `RestartCount`, read as 0 after the batch (proof it finished alive).
      id: RESTARTS_AFTER_BATCH,
      once: 'mission',
      when: (e, ctx) =>
        e.type === 'terminal.output' && batchDone(ctx) && showedRestartCount(ctx, current(ctx), 0),
      say: [],
    },
    {
      // The batch ended unmeasured (a wait said, D239).
      id: 'm34-batch-unmeasured',
      holds: (ctx) => batchDone(ctx) && batchPeak(ctx) === undefined && !answered(FITS)(ctx),
      say: [
        lucia(
          'Ya terminó las facturas. El pico te lo perdiste: fijate al menos si pasó el batch sin morir.',
        ),
      ],
    },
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

/** Branch B: the page was seen with no port-80 failure in this mission. */
const pageWithout80 = (ctx: LumenCtx): boolean => sawNginxPage(ctx) && !port80Failed(ctx);

/** After the first port-80 failure of the mission, a listing with the PORTS column ran. */
const portsAfterFailure = (ctx: LumenCtx): boolean => {
  const from = ctx.events.findIndex(
    (e, i) => i >= missionStart(ctx) && e.type === 'port.bind.failed' && e.port === 80,
  );
  if (from === -1) return false;
  return ctx.events.slice(from).some((e) => {
    const l = look(e, ctx.world);
    return l !== null && l.event.exitCode === 0 && listingShows(l, '.Ports');
  });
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
  // (1) the page, and (3) the cleanup: no container from `docker run` of this act is left.
  complete: (ctx) => fired(ctx, M35_LINE3) && sawNginxPage(ctx) && leftovers(ctx).length === 0,
  questions: [
    {
      // Branch A: sent as a reaction to the first port-80 bind failure of the mission.
      id: 'm35-who',
      ask: [lucia('Uh, cierto 🤦‍♀️ El 80 del server ya lo tiene alguien. ¿Quién?')],
      askWhen: port80Failed,
      gate: portsAfterFailure,
      disabledText: 'Vas a poder responder cuando hayas mirado quién usa los puertos del server.',
      // Branch B happened first: this one is never asked.
      skip: pageWithout80,
      options: [
        {
          id: 'lumen-web',
          text: '`lumen-web`: es la tienda',
          correct: true,
          reply: [
            lucia(
              'Eso: `0.0.0.0:80->80/tcp` es `lumen-web`, la puerta de entrada. Cada contenedor puede escuchar en su propio 80, pero el 80 del server es uno solo. Para la prueba usá otro puerto del server, el 8080, y miralo en `http://prod-01.lumen.example:8080`.',
            ),
          ],
        },
        {
          id: 'status',
          text: '`status`, que quedó creado',
          reply: [
            lucia(
              '`status` quedó `Created`: nunca arrancó, así que no tiene ningún puerto. Mirá la columna PORTS de `docker ps`.',
            ),
          ],
        },
        {
          id: 'nobody',
          text: 'Nadie: es un error de Docker',
          reply: [
            lucia(
              'El error dice `port is already allocated`: alguien lo tiene. Mirá la columna PORTS de `docker ps`.',
            ),
          ],
        },
      ],
    },
    {
      // Branch B: sent when the page is first seen without a port-80 failure in this mission.
      id: 'm35-would-80',
      ask: [lucia('¡Anda! Te había dicho el 80, igual. ¿Hubiera funcionado?')],
      askWhen: pageWithout80,
      skip: answered('m35-who'),
      options: [
        {
          id: 'web-has-80',
          text: 'No: el 80 del server ya lo tiene `lumen-web`',
          correct: true,
          reply: [
            lucia(
              'Exacto, y bien visto: te lo pedí mal yo 😅 Cada contenedor puede usar su propio 80, pero el del server es uno solo, y es de `lumen-web`. Si lo pedías, `docker run` fallaba con `port is already allocated`.',
            ),
          ],
        },
        {
          id: 'not-inside',
          text: 'No: nginx no puede usar el 80 adentro de un contenedor',
          reply: [
            lucia(
              'Sí puede: `lumen-web` escucha en el 80 adentro del suyo. El tema es el 80 **del server**: mirá PORTS de `lumen-web`.',
            ),
          ],
        },
        {
          id: 'other-port',
          text: 'Sí: Docker le hubiera dado otro puerto libre',
          reply: [
            lucia(
              'Docker no elige por vos: si pedís el 80 y está ocupado, falla. Mirá PORTS de `lumen-web` en `docker ps`.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Un contenedor suelto se crea con una imagen y algunas opciones: cómo se llama y qué puerto del server conecta con cuál del contenedor. Si algo falla, el mensaje dice qué.',
    '`docker run -d --name status -p 8080:80 nginx`: el de la izquierda es el puerto del server; el de la derecha, el del contenedor. Miralo en `http://prod-01.lumen.example:8080`. Si un intento anterior falló, `docker ps -a` muestra lo que quedó.',
    'El 80 del server ya lo tiene `lumen-web` (`0.0.0.0:80->80/tcp` en `docker ps`): por eso `-p 80:80` falla con `port is already allocated`. Aun así, el contenedor quedó creado (`Created`) con el nombre `status`: borralo con `docker rm status` y corré `docker run -d --name status -p 8080:80 nginx`. En el navegador, `http://prod-01.lumen.example:8080` muestra «Welcome to nginx!» (y `docker logs status` muestra el pedido con un `200 896`). Al final, `docker rm -f status`.',
  ],
  reactions: [
    ...m35Lines,
    {
      // The cleanup step: the branch's question answered and the page seen, something left over.
      id: CLEANUP,
      holds: (ctx) =>
        (answered<DockerWorld, LumenEvent>('m35-who')(ctx) ||
          answered<DockerWorld, LumenEvent>('m35-would-80')(ctx)) &&
        sawNginxPage(ctx) &&
        leftovers(ctx).length > 0,
      say: [lucia('Anda 👌 Ahora borralo, que era una prueba: regla de oro número 4 de la wiki.')],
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
        const port = Number(/:(\d+)(?:\/|$)/.exec(e.url)?.[1] ?? 80);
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

const NOTED = lucia('Anotado.');

/** Containers restarting or `unhealthy` now. */
const troubled = (world: DockerWorld): string[] =>
  world.containers
    .filter((c) => c.state.status === 'restarting' || c.state.health === 'unhealthy')
    .map((c) => c.name);

const NOT_ALONE = lucia('Y no es el único: mirá la lista entera.');

/** A "Sí: <container>" option of question 1, correct when that container is in trouble. */
function troubleOption(name: string, wrong: string): LumenOption {
  const correct = (ctx: LumenCtx) => troubled(ctx.world).includes(name);
  return {
    id: name,
    text: `Sí: \`${name}\``,
    correct,
    reply: (ctx) =>
      correct(ctx)
        ? [NOTED, ...(troubled(ctx.world).length > 1 ? [NOT_ALONE] : [])]
        : [lucia(wrong)],
  };
}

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
    reply: (ctx) => [correct(ctx) ? (right ? lucia(right) : NOTED) : lucia(wrong)],
  };
}

/** Host ports published now, by running containers: port → container names. */
function publishedPorts(world: DockerWorld): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const c of world.containers) {
    if (c.state.status !== 'running') continue;
    for (const p of c.config.ports) out.set(p.hostPort, [...(out.get(p.hostPort) ?? []), c.name]);
  }
  return out;
}

const onlyWeb = (ctx: LumenCtx): boolean => {
  const ports = publishedPorts(ctx.world);
  return ports.size === 1 && (ports.get(80) ?? []).join() === WEB;
};

/** A test container of the act publishes 8080 next to the store's 80, and nothing else. */
const webAnd8080 = (ctx: LumenCtx): boolean => {
  const ports = publishedPorts(ctx.world);
  const ids = runContainers(ctx);
  const on8080 = ports.get(8080) ?? [];
  return (
    ports.size === 2 &&
    (ports.get(80) ?? []).join() === WEB &&
    on8080.length > 0 &&
    on8080.every((name) => ctx.world.containers.some((c) => c.name === name && ids.includes(c.id)))
  );
};

/** Each question needs a command run after the challenge's trigger. */
const lookedAgain = (match: Parameters<typeof looked>[0]) => looked(match, 'mission');

const challenge: LumenMission = {
  id: CHALLENGE,
  title: 'Chequeo de salud',
  type: 'challenge',
  trigger: [
    lucia('Antes de cerrar, confirmame que todo quedó sano. Tres preguntas, sin ayudita 😉'),
  ],
  goal: 'Contestale a Lucía el chequeo de salud: tres preguntas, mirando el servidor otra vez.',
  questions: [
    {
      id: 'h-restarting',
      ask: [lucia('¿Hay algún contenedor reiniciándose o `unhealthy`?')],
      gate: lookedAgain((l) => listingShows(l, '.Status', '.State', '.RunningFor')),
      // script gap: "built when the question is sent"; built from the live state instead (the
      // same unless a container starts failing while the question is open).
      options: (ctx) => {
        const others = troubled(ctx.world).filter((n) => ![WORKER, API, MIGRATIONS].includes(n));
        const third = others[0] ?? API;
        return [
          {
            id: 'none',
            text: 'No: ninguno',
            correct: (c: LumenCtx) => troubled(c.world).length === 0,
            reply: (c: LumenCtx) =>
              troubled(c.world).length === 0
                ? [NOTED]
                : [lucia('¿Seguro? Mirá bien la columna STATUS.')],
          },
          troubleOption(WORKER, '¿Ahora? Mirá cómo está.'),
          troubleOption(third, 'Mirá bien su STATUS: ¿qué dice entre paréntesis?'),
          {
            id: MIGRATIONS,
            text: `Sí: \`${MIGRATIONS}\``,
            reply: [
              lucia(
                'Ese es un job: terminó con 0, y no vuelve a arrancar. `Exited (0)` es que terminó bien.',
              ),
            ],
          },
        ];
      },
    },
    {
      id: 'h-memory',
      ask: [lucia('¿Qué contenedor usa más memoria ahora?')],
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
          'Tiene el MEM % más alto, pero es sobre su límite de 512. En MEM USAGE, ¿quién usa más?',
        ),
        memoryOption(API, 'Mirá la columna MEM USAGE.'),
        memoryOption('lumen-redis', 'Mirá la columna MEM USAGE.'),
      ],
    },
    {
      id: 'h-ports',
      ask: [lucia('¿Qué puertos del server están publicados ahora, y de quién?')],
      gate: lookedAgain((l) => listingShows(l, '.Ports')),
      // script gap: with a test container on a port other than 8080, no option is right until it
      // is removed (the replies point at the PORTS column).
      options: [
        {
          id: 'only-80',
          text: 'Solo el 80, de `lumen-web`',
          correct: onlyWeb,
          reply: (ctx) => [
            onlyWeb(ctx)
              ? lucia('Anotado. Y el 8080 quedó libre para la próxima prueba.')
              : lucia('Mirá bien la columna PORTS: ¿es el único?'),
          ],
        },
        {
          id: '80-8080',
          text: 'El 80 y el 8080',
          correct: webAnd8080,
          reply: (ctx) =>
            webAnd8080(ctx)
              ? [NOTED, lucia('¿Y ese 8080? Regla 4 😉')]
              : [lucia('¿Seguro? El de la prueba ya no está: mirá la columna PORTS.')],
        },
        // D244: declared ports read as published (the PORTS column shows both kinds).
        {
          id: 'web-and-api',
          text: 'El 80 de `lumen-web` y el 3000 de `lumen-api`',
          reply: [
            lucia(
              'El 3000 de la API está declarado, pero no publicado: no tiene flechita. Mirá bien la columna PORTS.',
            ),
          ],
        },
        {
          id: 'db-and-redis',
          text: 'El 80, el 3306 de la base y el 6379 de redis',
          reply: [
            lucia(
              'Esos los declara la imagen, pero nadie los conecta al server: sin `0.0.0.0:…->`, no están publicados.',
            ),
          ],
        },
      ],
    },
  ],
  // Only the conceptual hint of each question, in order (as Act 1's challenge).
  hints: [
    'El estado de cada contenedor, con su salud, está en un listado que ya conocés.',
    'Docker te puede sacar una foto de cuánto usa cada contenedor.',
    'Qué puerto del server va a qué contenedor sale en una columna del listado que ya conocés.',
  ],
  closing: [lucia('Todo sano 👌')],
};

// --- MVP close: the Wiki update -----------------------------------------------------------------

const wikiClose: LumenMission = {
  id: WIKI_CLOSE,
  title: 'La wiki',
  type: 'answer',
  // W1 and W2 are applied at Lucía's first message (before it, like her other edits).
  effects: ['wiki.w1', 'wiki.w2'],
  trigger: [
    lucia(
      'Una última cosa: la wiki. Lo de la versión y la ruta ya lo cambié con lo que encontraste el lunes.',
    ),
    lucia('Pero el runbook te lo dejo a vos, que ahora sabés más que ella 😉'),
  ],
  // script gap: the MVP close has no guide text; written from its intent.
  goal: 'Contale a Lucía qué anotar en el runbook de la wiki.',
  questions: [
    {
      id: 'w3-runbook',
      ask: [
        lucia(
          'En el runbook, por lo del martes: cambió algo en el `.env` o en el `compose.yaml`. ¿Qué anotamos?',
        ),
      ],
      options: [
        {
          id: 'compose-up',
          text: '`docker compose up -d` desde `/srv/lumen`',
          correct: true,
          effects: ['wiki.w3'],
          reply: [lucia('Perfecto: y vale para los dos archivos, como viste hoy.')],
        },
        {
          id: 'restart',
          text: '`docker restart` del contenedor que cambió',
          reply: [lucia('Esa fue justo la trampa 😅')],
        },
        {
          id: 'down-up',
          text: '`docker compose down` y después `docker compose up -d`',
          reply: [lucia('Regla de oro 3: para aplicar un cambio no hace falta bajar nada.')],
        },
      ],
    },
    {
      id: 'w4-restarting',
      ask: [lucia('Y por lo de anoche: un contenedor queda en `Restarting`. ¿Qué anotamos?')],
      options: [
        {
          id: 'look-then-cut',
          text: 'Mirar logs y ficha; cortar el loop con `docker stop` o `update --restart=no`',
          correct: true,
          effects: ['wiki.w4'],
          reply: [
            lucia(
              'Eso. Mirá, entendé, cortá, arreglá. `stop` lo frena ya; `update --restart=no` además cambia la política, así nadie revive el loop con un `start`. Y el arreglo, en el archivo: `update` no toca variables, puertos ni imagen, y se pierde al recrear.',
            ),
          ],
        },
        {
          id: 'restart',
          text: '`docker restart` del contenedor, hasta que arranque bien',
          reply: [lucia('Lo arranca de nuevo y vuelve a morir. Y se pierde el contador.')],
        },
        {
          id: 'memory',
          text: 'Subirle la memoria con `docker update -m`, por las dudas',
          reply: [
            lucia(
              'A veces es eso, pero primero hay que ver qué lo mata: no todo loop es memoria. Y un `update` se pierde al recrear.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [],
  closing: [lucia('Quedó mucho mejor. El que entre la semana que viene te lo va a agradecer 🙌')],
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
    editsProjectFile,
    wrongFolder,
    containerAsService,
    recreatedEverything,
    restartedProject,
    removedWorker,
    patchedByHand,
    scheduledRestart,
    recreatedBeforeChange,
    composeBeforeChange,
    storeDown,
  ],
  // The first match answers, in the script's order (guard 4's M3.5 line before the plain one).
  guards: [composeDown, upAttached, outsideIncident, theStoreInM35, theStore, theEvidence],
  missions: [m31, m32, m33, m34, m35],
  challenge,
  epilogue: wikiClose,
  closing: [
    lucia(
      'Tres días y ya apagaste dos incendios: un checkout sin key y un worker sin memoria. Y en los dos miraste antes de tocar.',
    ),
    lucia('Primera semana superada, y eso que recién es miércoles 😄'),
  ],
  estimatedMinutes: 25,
};
