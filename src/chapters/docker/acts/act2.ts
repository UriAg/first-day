/**
 * Act 2 — "Error en el checkout". Source of truth: chapters/docker/script.md, "ACT 2": "Act 2
 * conventions (engine)" (guards and act-wide reactions), the "Executable detail" of M2.1–M2.4,
 * the challenge and the act close.
 */
import {
  answered,
  happened,
  type Act,
  type ChatMessage,
  type Guard,
  type Mission,
  type Option,
  type Reaction,
} from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { simulatorMessage } from '../../../simulators/shell';
import { caro, lucia, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { NEW_PAYMENT_KEY, NEW_SMTP_PASSWORD } from '../world/effects';
import { act2World } from '../world/act2';
import {
  API,
  COMPOSE_FILE,
  DB,
  ENV_FILE,
  MIGRATIONS,
  REDIS,
  WEB,
  WORKER,
  commandBefore,
  composeLogsOf,
  envLookAt,
  envLooksInMission,
  envOf,
  firstRestartInPlace,
  forceRecreatesAll,
  fromServer,
  isCheckout,
  isEnvLook,
  isRestartInPlace,
  isRunning,
  isStorePurchase,
  lookedInside,
  logsOf,
  missionStart,
  readsFile,
  recreatedWithChange,
  restartedInPlace,
  shown,
  showedApiError,
  type LumenCtx,
} from './incident';
import {
  composeCall,
  dockerCall,
  dockerCalls,
  hasShort,
  namesTheFile,
  pipelines,
  rawWords,
} from './lines';
import { PROJECT, PROJECT_DIR, isLook, look, names, resolveContainer } from './look';
import { dockerOnNotebook } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenOption = Option<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

const CHALLENGE = 'M2.challenge';

/** The index of the current event in a reaction (the engine appends it before asking). */
const current = (ctx: LumenCtx) => ctx.events.length - 1;

// --- Guards (script: "Act 2 conventions", "Guards") --------------------------------------------

/** What the Terminal prints instead of running the line (outside the story). */
export const STOPPED = simulatorMessage('Lucía te frenó antes de que corriera: no se ejecutó.');

const DOWN = lucia(
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉',
);

export const composeCalls = (line: string) =>
  dockerCalls(line).flatMap((w) => {
    const call = composeCall(w);
    return call ? [call] : [];
  });

const runsDown = (line: string) => composeCalls(line).some((c) => c.sub === 'down');

/** 1. `docker compose down`, any flags. */
export const composeDown: LumenGuard = {
  id: 'compose-down',
  matches: runsDown,
  say: [DOWN],
  notice: STOPPED,
};

/** 2. `docker compose up` without `-d`/`--detach` (`--help` excepted). */
export const upAttached: LumenGuard = {
  id: 'up-attached',
  matches: (line) =>
    composeCalls(line).some(
      (c) =>
        c.sub === 'up' &&
        !hasShort(c.args, 'd', 'detach') &&
        !c.args.includes('--help') &&
        !c.args.includes('-h'),
    ),
  say: [
    lucia(
      '¡Ojo! Sin `-d`, `up` se queda pegado a tu terminal mostrando los logs de todos los contenedores, y si lo cortás con Ctrl+C, los frena a todos. En el server, siempre con `-d`.',
    ),
  ],
  notice: STOPPED,
};

const DATA = [DB, REDIS];
const DATA_SERVICES = ['db', 'redis'];

/**
 * 3. Data and things outside the incident. `allowed` lets a call through (Act 3: removing an
 * image pulled during the act).
 */
export const outsideIncidentGuard = (
  allowed: (call: NonNullable<ReturnType<typeof dockerCall>>, ctx: LumenCtx) => boolean = () =>
    false,
): LumenGuard => ({
  id: 'outside-incident',
  matches: (line, ctx) =>
    dockerCalls(line).some((words) => {
      const compose = composeCall(words);
      if (compose) {
        return (
          ['rm', 'stop', 'kill', 'pause'].includes(compose.sub) &&
          (compose.services.length === 0 || compose.services.some((s) => DATA_SERVICES.includes(s)))
        );
      }
      const call = dockerCall(words);
      if (!call || allowed(call, ctx)) return false;
      if (call.sub === 'prune' || call.sub === 'rmi') return true;
      if (call.group === 'volume' && call.sub === 'rm') return true;
      if (call.group === 'network' && call.sub === 'rm') return true;
      return (
        call.group === '' &&
        ['rm', 'stop', 'kill', 'pause'].includes(call.sub) &&
        call.operands.some((ref) => DATA.includes(resolveContainer(ctx.world, ref)?.name ?? ''))
      );
    }),
  say: [
    lucia(
      '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉',
    ),
  ],
  notice: STOPPED,
});

const outsideIncident = outsideIncidentGuard();

/** In M2.3 only, `down` gets one more line (a mission guard, checked before the act's). */
const composeDownInM23: LumenGuard = {
  ...composeDown,
  id: 'compose-down-m23',
  say: [DOWN, lucia('Para aplicar un cambio no hace falta bajar nada.')],
};

// --- Act-wide reactions (script: "Act-wide reactions") -----------------------------------------

export const EDITORS = ['nano', 'vim', 'vi', 'sed', 'tee'];
const isEnvPath = (word: string) => word === '.env' || word.endsWith('/.env');

/** Any line that runs an editor with `.env` among its arguments, or redirects to it. */
const editsEnv: LumenReaction = {
  id: 'edits-env',
  once: 'mission',
  when: (e) =>
    e.type === 'shell.line' &&
    e.place !== 'container' &&
    (rawWords(e.line).some((w) => EDITORS.includes(w[0] ?? '') && w.slice(1).some(isEnvPath)) ||
      />>?\s*\S*\.env(\s|$)/.test(e.line)),
  say: (ctx) => [
    ctx.mission === 'M2.1' || ctx.mission === 'M2.2'
      ? lucia(
          'Pará, que todavía no sabemos qué pasa 🙂 Primero entendamos; los cambios los hago yo.',
        )
      : lucia(
          'El `.env` ya lo edité yo 🙂 No hace falta tocarlo: lo que falta es que el contenedor lo tome.',
        ),
  ],
};

/** `lumen-web` or `lumen-api` not running for 30 seconds in a row. */
export const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  holds: (ctx) => !isRunning(ctx.world, WEB) || !isRunning(ctx.world, API),
  for: 30_000,
  say: [caro('¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬')],
};

const STATELESS = [API, WEB, WORKER];

/** `docker rm -f` (or `stop` + `rm`) of a stateless container succeeded. */
const removedStateless: LumenReaction = {
  id: 'removed-stateless',
  when: (e, ctx) => {
    if (e.type !== 'container.removed' || !STATELESS.includes(e.name)) return false;
    const argv = commandBefore(ctx, current(ctx));
    return argv !== null && dockerCall(argv)?.sub === 'rm';
  },
  say: (ctx, e) => {
    const name = e?.type === 'container.removed' ? e.name : API;
    const gone = `¡Uh! Borraste \`${name}\`: hasta que haya otro, eso no anda. Su receta sigue en el \`compose.yaml\``;
    return [
      lucia(
        ctx.mission === CHALLENGE
          ? `${gone}.`
          : `${gone}, así que \`docker compose up -d\` desde \`/srv/lumen\` lo vuelve a crear.`,
      ),
    ];
  },
};

/** `docker compose up -d --force-recreate` with no service names succeeded. */
export const recreatedEverything: LumenReaction = {
  id: 'recreated-everything',
  when: (e) => e.type === 'command.executed' && e.exitCode === 0 && forceRecreatesAll(e.argv),
  say: [
    lucia(
      'Anduvo, pero recreaste todos los contenedores, base incluida. En prod, cuanto menos toques, mejor: `up -d` sin `--force-recreate` recrea solo lo que cambió.',
    ),
  ],
};

const inProject = (cwd: string | undefined) =>
  cwd !== undefined && (cwd === PROJECT_DIR || cwd.startsWith(`${PROJECT_DIR}/`));

/** A Compose command that failed because there is no `compose.yaml` where the user stands. */
export const fromWrongFolder = (e: LumenEvent): boolean => {
  if (e.type !== 'command.executed' || e.exitCode === 0) return false;
  const call = composeCall(e.argv);
  return (
    call !== null &&
    !['ls', 'version', ''].includes(call.sub) &&
    !namesTheFile(call) &&
    !inProject(e.cwd)
  );
};

export const wrongFolder: LumenReaction = {
  id: 'wrong-folder',
  once: 'mission',
  when: fromWrongFolder,
  say: [
    lucia(
      'Compose busca el `compose.yaml` en la carpeta donde estás parado. ¿Dónde estaba el del proyecto?',
    ),
  ],
};

/** `docker compose <cmd> lumen-api`: Compose names services, not containers. */
export const containerAsService: LumenReaction = {
  id: 'container-as-service',
  when: (e) => {
    if (e.type !== 'command.executed' || e.exitCode === 0 || fromWrongFolder(e)) return false;
    return composeCall(e.argv)?.services.some((s) => s.startsWith('lumen-')) ?? false;
  },
  say: [lucia('Compose habla en servicios, no en contenedores: el de la API es `api`.')],
};

/** M2.1 and M2.2 only: `lumen-api` restarted in place or recreated before M2.3. Once per act. */
const tooEarly: LumenReaction = {
  id: 'too-early',
  when: (e, ctx) => {
    const touched =
      ((e.type === 'container.restarted' || e.type === 'container.started') && e.name === API) ||
      (e.type === 'container.recreated' && e.name === API);
    // `up -d --force-recreate` with no names only gets "Recreated everything".
    return touched && !forceRecreatesAll(commandBefore(ctx, current(ctx)));
  },
  say: [
    lucia('Pará, que todavía no sabemos qué pasa 🙂 Reiniciar a ciegas puede tapar la evidencia.'),
  ],
};

// --- M2.1 ---------------------------------------------------------------------------------------

/** Marker: the Terminal showed the API's error line in its logs (this mission). */
const readApiError: LumenReaction = {
  id: 'read-api-error',
  once: 'mission',
  when: showedApiError,
  say: [],
};
const readKey = (mission: string) => `${mission}:read-api-error`;

const reproduced = happened<DockerWorld, LumenEvent>((e) => isCheckout(e, 500), 'mission');

const m21: LumenMission = {
  id: 'M2.1',
  title: 'Reproducilo',
  type: 'verify',
  trigger: [
    lucia('¡Buen día! Caro, de Soporte, va a dejar un ticket en «Tickets»: es para vos.'),
    caro('¡Hola! Soy Caro, de Soporte 👋'),
    caro(
      'Ticket #1042: un cliente no puede pagar. Elige el producto, toca «Comprar» y le sale «No pudimos procesar tu pago». Ya van tres reclamos iguales desde anoche 😬',
    ),
    lucia(
      'Antes que nada, reproducilo vos en la tienda. Después fijate en los logs de la API qué pasa cuando alguien compra.',
    ),
  ],
  goal: 'Reproducí el error del ticket en la tienda y buscá en los logs de la API qué pasa.',
  questions: [
    {
      id: 'm21-found',
      ask: [lucia('¿Qué encontraste?')],
      gate: (ctx) => reproduced(ctx) && ctx.fired.includes(readKey('M2.1')),
      askWhenOpen: true,
      disabledText:
        'Vas a poder responder cuando lo hayas reproducido en la tienda y lo hayas visto en los logs.',
      options: [
        {
          id: 'missing-key',
          text: 'A la API le falta la key de pagos: `PAYMENT_API_KEY is not set`',
          correct: true,
          reply: [
            lucia(
              'Eso. Y mirá este detalle: `lumen-api` está `(healthy)` desde anoche. Raro, ¿no?',
            ),
          ],
        },
        {
          id: 'nginx-502',
          text: 'nginx no le llega a la API: es un 502',
          reply: [
            lucia(
              'nginx le llega bien: en su log el checkout sale con 500, no con 502. El 500 lo devuelve la API. ¿Qué dice ella?',
            ),
          ],
        },
        {
          id: 'db-down',
          text: 'La base de datos no responde',
          reply: [
            lucia(
              'Si fuera la base, tampoco cargaría el catálogo, y carga. Mirá la línea `ERROR` de la API: ¿qué nombra?',
            ),
          ],
        },
        {
          id: 'not-found-404',
          text: 'La ruta del checkout no existe: es un 404',
          reply: [
            lucia(
              'Un 404 sería «no encontré esa ruta». Acá la API la encontró y falló adentro: fijate el status en la línea del `POST /checkout`.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Un error que ve el cliente casi siempre deja rastro en los logs del servicio que lo atendió. Primero hacé que te pase a vos; después buscá el rastro.',
    'Abrí https://lumen.example, entrá a un producto y tocá «Comprar». Después, en prod-01: `docker logs lumen-api --since 10m` (lo de los últimos 10 minutos).',
    'La compra falla con «No pudimos procesar tu pago». En `docker logs lumen-api --since 10m` hay dos líneas por cada intento: `ERROR [CheckoutService] PAYMENT_API_KEY is not set`, en rojo, y `POST /checkout 500`. La API no tiene la key del proveedor de pagos. Respuesta: «A la API le falta la key de pagos».',
  ],
  reactions: [
    readApiError,
    tooEarly,
    {
      id: 'm21-only-nginx',
      when: (e, ctx) =>
        e.type === 'terminal.output' &&
        e.line !== null &&
        !ctx.fired.includes(readKey('M2.1')) &&
        /"POST \/api\/checkout HTTP\/1\.1" 500 /.test(shown(e)) &&
        dockerCalls(e.line).some((w) => logsOf(w, ctx.world, WEB) || composeLogsOf(w, 'web')),
      say: [
        lucia(
          'Ese es nginx: anota que el checkout salió con 500, pero el 500 lo generó la API. Mirá qué dice ella.',
        ),
      ],
    },
    {
      id: 'm21-grep-leak',
      when: (e, ctx) => e.type === 'terminal.output' && grepLetErrorsThrough(e, ctx),
      say: [
        lucia(
          'Ojo: esas líneas rojas pasaron sin filtrar. Los errores salen por stderr, y el `|` solo le pasa stdout al `grep`. Si agregás `2>&1` antes del `|`, filtra todo.',
        ),
      ],
    },
  ],
  closing: [],
  manual: ['searching-logs'],
};

/** The pattern and flags of a `grep` call: `grep -i error` → `error`, case-insensitive. */
function grepPattern(
  words: string[],
): { pattern: string; ignoreCase: boolean; invert: boolean } | null {
  const args = words.slice(1);
  let pattern: string | undefined;
  let ignoreCase = false;
  let invert = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (a === '-e' || a === '--regexp') pattern ??= args[++i];
    else if (a.startsWith('--')) {
      if (a === '--ignore-case') ignoreCase = true;
      if (a === '--invert-match') invert = true;
    } else if (/^-[a-zA-Z]+$/.test(a)) {
      if (a.includes('i')) ignoreCase = true;
      if (a.includes('v')) invert = true;
    } else pattern ??= a;
  }
  return pattern === undefined ? null : { pattern, ignoreCase, invert };
}

const matches = (line: string, p: { pattern: string; ignoreCase: boolean }) => {
  try {
    return new RegExp(p.pattern, p.ignoreCase ? 'i' : '').test(line);
  } catch {
    return p.ignoreCase
      ? line.toLowerCase().includes(p.pattern.toLowerCase())
      : line.includes(p.pattern);
  }
};

/**
 * `docker logs lumen-api … | grep <pattern>` without `2>&1` printed stderr lines that do not
 * match the pattern: they skipped the pipe.
 */
function grepLetErrorsThrough(
  e: Extract<LumenEvent, { type: 'terminal.output' }>,
  ctx: LumenCtx,
): boolean {
  if (e.line === null) return false;
  const leaked = e.chunks
    .filter((c) => c.stream === 'stderr')
    .flatMap((c) => c.text.split('\n'))
    .filter((l) => l.trim() !== '');
  if (leaked.length === 0) return false;
  return pipelines(e.line).some((pipeline) => {
    const [first, ...rest] = pipeline;
    if (!first || first.mergeStderr || !logsOf(first.words, ctx.world, API)) return false;
    const grep = rest.find((c) => c.words[0] === 'grep');
    const p = grep ? grepPattern(grep.words) : null;
    return p !== null && !p.invert && leaked.some((l) => !matches(l, p));
  });
}

// --- M2.2 ---------------------------------------------------------------------------------------

/** M1.6's reaction, reused once in this mission. */
const shWithoutIt: LumenReaction = {
  id: 'm22-sh-without-it',
  when: isLook(
    (l) =>
      l.kind === 'exec' &&
      names(l, API, WORKER) &&
      l.command.length === 1 &&
      (l.command[0] === 'sh' || l.command[0] === '/bin/sh') &&
      !l.flags.values.get('interactive')?.length &&
      !l.flags.values.get('tty')?.length,
  ),
  say: [
    lucia(
      'Sin `-it`, `sh` arranca, no tiene teclado del cual leer y termina al toque. Para quedarte adentro: `docker exec -it lumen-api sh`.',
    ),
  ],
};

const lookedInsideApi = happened<DockerWorld, LumenEvent>(
  (e, ctx) => lookedInside(e, ctx, API),
  'mission',
);

/** `docker compose config` against project lumen, in this mission. */
const composeConfig = happened<DockerWorld, LumenEvent>((e, ctx) => {
  const l = look(e, ctx.world);
  return l?.kind === 'compose config' && l.project === PROJECT && l.event.exitCode === 0;
}, 'mission');

const readCompose = (ctx: LumenCtx) =>
  ctx.missionEvents.some((e) => readsFile(e, COMPOSE_FILE)) || composeConfig(ctx);
/** `compose config` prints the values already filled in from the `.env`. */
const readEnv = (ctx: LumenCtx) =>
  ctx.missionEvents.some((e) => readsFile(e, ENV_FILE)) || composeConfig(ctx);

const SOURCE_ASK = '¿Y de dónde sale ese valor?';

/**
 * Lucía already said the value comes from the `.env` («¿Y qué hay ahí?»): «Está escrita en el
 * `compose.yaml`» was picked since the question was last asked (restarting the act asks again).
 */
const pointedToEnv = (ctx: LumenCtx): boolean => {
  const transcript = ctx.transcript ?? [];
  const asked = transcript.findLastIndex((e) => e.kind === 'message' && e.text === SOURCE_ASK);
  return transcript
    .slice(asked + 1)
    .some(
      (e) => e.kind === 'answer' && e.questionId === 'm22-source' && e.optionId === 'compose-yaml',
    );
};

const ENV_EMPTY_REPLY = lucia(
  '¡Bien visto! El `compose.yaml` tiene un hueco, `${PAYMENT_API_KEY}`, y Compose lo llena con lo que dice el `.env`. Si ahí está vacía, al contenedor le llega vacía.',
);

/** «¿Y de dónde sale ese valor?» */
const whereFrom: LumenOption[] = [
  {
    id: 'env-empty',
    text: 'Del `.env` de `/srv/lumen`, y ahí la línea está vacía',
    when: readEnv,
    correct: true,
    reply: [ENV_EMPTY_REPLY],
  },
  {
    id: 'compose-yaml',
    text: 'Está escrita en el `compose.yaml`',
    when: readCompose,
    reply: [
      lucia(
        'El `compose.yaml` dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: el `${…}` es un hueco que Compose llena con lo que encuentra en el `.env` de la misma carpeta. ¿Y qué hay ahí?',
      ),
    ],
  },
  {
    id: 'image',
    text: 'Viene adentro de la imagen',
    when: readEnv,
    reply: [
      lucia(
        'La imagen trae algunas, como `NODE_ENV` o `PATH`, pero no secretos: la misma imagen corre en todos lados. Esta se la pone Compose al contenedor. Mirá el `compose.yaml`.',
      ),
    ],
  },
  {
    id: 'env-fine',
    text: 'Del `.env`, y ahí la key está bien',
    when: readEnv,
    reply: [lucia('Mirá de nuevo el `.env`: ¿qué hay después de `PAYMENT_API_KEY=`?')],
  },
];

/** «¿Y qué hay ahí?», after «Está escrita en el `compose.yaml`»: the same ids, other words. */
const whatIsInEnv: LumenOption[] = [
  {
    id: 'env-empty',
    text: 'La línea de la key está vacía: `PAYMENT_API_KEY=`',
    correct: true,
    reply: [ENV_EMPTY_REPLY],
  },
  {
    id: 'env-fine',
    text: 'La key está, con su valor',
    reply: [lucia('Mirá de nuevo: ¿qué hay después de `PAYMENT_API_KEY=`?')],
  },
];

const m22: LumenMission = {
  id: 'M2.2',
  title: 'Confirmá la hipótesis',
  type: 'answer',
  trigger: [
    lucia('Bueno, hipótesis: a la API le falta la key.'),
    lucia(
      'Confirmala: fijate si la variable está en el contenedor y, si no está bien, de dónde la tendría que sacar.',
    ),
  ],
  goal: 'Fijate si `lumen-api` tiene la key de pagos y de dónde la tendría que sacar.',
  questions: [
    {
      id: 'm22-has-key',
      ask: [lucia('¿La API tiene la key de pagos?')],
      gate: lookedInsideApi,
      askWhenOpen: true,
      disabledText: 'Vas a poder responder cuando lo hayas mirado adentro del contenedor.',
      options: [
        {
          id: 'empty',
          text: 'No: la variable está, pero vacía',
          correct: true,
          reply: [
            lucia(
              'Exacto: `PAYMENT_API_KEY=` y nada más. Para la app, vacía es lo mismo que no tenerla: por eso dice «is not set».',
            ),
          ],
        },
        {
          id: 'present',
          text: 'Sí: `PAYMENT_API_KEY` aparece en el contenedor',
          reply: [lucia('Aparece, sí… ¿pero qué tiene después del `=`?')],
        },
        {
          id: 'missing',
          text: 'No: la variable no existe en el contenedor',
          reply: (ctx) => {
            const looks = envLooksInMission(ctx, API);
            const onlySingle = looks.length > 0 && looks.every((l) => l.single);
            return [
              lucia(
                onlySingle
                  ? 'Con eso solo no se nota la diferencia, es verdad: imprime una línea en blanco. Probá `printenv` sin nombre y buscala en la lista.'
                  : 'Casi. Si no existiera, no aparecería en la lista, y aparece: `PAYMENT_API_KEY=`, sin nada después del igual. Existe, pero vacía.',
              ),
            ];
          },
        },
      ],
    },
    {
      id: 'm22-source',
      ask: [lucia(SOURCE_ASK)],
      // Each option appears with the file it comes from (teaching principle 12). After «Está
      // escrita en el `compose.yaml`», Lucía asks what is in the `.env`: the options answer that.
      gate: (ctx) => (pointedToEnv(ctx) ? readEnv(ctx) : readCompose(ctx) || readEnv(ctx)),
      disabledText: (ctx) =>
        pointedToEnv(ctx)
          ? 'Vas a poder responder cuando hayas mirado el `.env` de `/srv/lumen`.'
          : 'Vas a poder responder cuando hayas mirado de dónde sale la variable en el server.',
      options: (ctx) => (pointedToEnv(ctx) ? whatIsInEnv : whereFrom),
    },
  ],
  hints: [
    'Hay que mirar dos lugares: lo que el contenedor tiene ahora y lo que se le quiso dar. Lo que se le da a cada servicio está en el `compose.yaml`, y la wiki dice dónde viven los secretos en Lumen.',
    '`docker exec lumen-api printenv | grep PAYMENT` muestra la variable adentro del contenedor. Después, en `/srv/lumen`: `cat compose.yaml` (¿de dónde dice que sale?) y `cat .env`.',
    'Adentro del contenedor está `PAYMENT_API_KEY=`, vacía. El `compose.yaml` dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: Compose completa ese hueco con el `.env` de la carpeta del proyecto. Y en `/srv/lumen/.env` la línea es `PAYMENT_API_KEY=`, sin valor. Respuestas: «No: la variable está, pero vacía» y «Del `.env` de `/srv/lumen`, y ahí la línea está vacía».',
  ],
  reactions: [shWithoutIt, tooEarly],
  closing: [],
  manual: ['env-from-compose'],
  mapReveal: ['env-file'],
};

// --- M2.3 ---------------------------------------------------------------------------------------

const apiRecreated = recreatedWithChange('api', 'PAYMENT_API_KEY', NEW_PAYMENT_KEY);

/** Branch A: `lumen-api` was restarted in place after the trigger (and before recreating it). */
const restartedFirst = (ctx: LumenCtx) => restartedInPlace(ctx, API);

const STILL_EMPTY = 'm23-still-empty';

/** Evidence after the restart: a checkout (any answer), or a look at the API's environment. */
const evidenceSinceRestart = (ctx: LumenCtx): boolean => {
  const from = firstRestartInPlace(ctx, API);
  if (from === -1) return false;
  for (let i = from; i < ctx.events.length; i++) {
    const e = ctx.events[i] as LumenEvent;
    if (isCheckout(e) || isStorePurchase(e) || envLookAt(ctx, i, API)) return true;
  }
  return false;
};

/** An `up` of this mission started `lumen-migrations` (the job that had finished). */
const upStartedMigrations = (ctx: LumenCtx): boolean => {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'container.started' || e.name !== MIGRATIONS) continue;
    const argv = commandBefore(ctx, i);
    if (argv && composeCall(argv)?.sub === 'up') return true;
  }
  return false;
};

/** `docker compose restart` with no service names succeeded. */
export const restartedProject: LumenReaction = {
  id: 'm23-restarted-project',
  when: (e) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const call = composeCall(e.argv);
    return call?.sub === 'restart' && call.services.length === 0;
  },
  say: [
    lucia(
      'Reiniciaste todo el proyecto, base incluida, y hasta `migrations` corrió de nuevo. En prod, tocá solo lo que hace falta.',
    ),
  ],
};

const MIGRATIONS_LINE = lucia(
  'Ah, y si viste que arrancó `lumen-migrations`: `up -d` arranca todo servicio que no esté corriendo, y `migrations` es un job que había terminado. Corrió, no encontró nada pendiente y salió con 0. Normal.',
);

const m23: LumenMission = {
  id: 'M2.3',
  title: 'Hacé que la tome',
  type: 'repair',
  effects: ['env.payment-key'],
  trigger: [
    lucia(
      '¡Ahí está! 🤦‍♀️ Ayer a la tarde rotamos la key del proveedor de pagos: nos dio una nueva y dimos de baja la vieja.',
    ),
    lucia('Se ve que al pegar la nueva en el `.env` no entró nada. Culpa nuestra.'),
    lucia('Ya puse la key nueva en el `.env`. Hacé que la API la tome.'),
  ],
  goal: 'Lucía ya puso la key nueva en el `.env`. Hacé que `lumen-api` la tome.',
  complete: apiRecreated,
  questions: [
    {
      // Branch B: asked as soon as the API is recreated with the change without a restart first.
      id: 'm23-restart',
      ask: [lucia('¡Bien! Mucha gente prueba primero con `restart`. ¿Hubiera funcionado?')],
      askWhenOpen: true,
      gate: (ctx) => apiRecreated(ctx) && !restartedFirst(ctx),
      // Branch A: the user already saw the restart fail; there is nothing to ask.
      skip: restartedFirst,
      options: [
        {
          id: 'same-container',
          text: 'No: arranca el mismo contenedor, que ya tiene sus variables',
          correct: true,
          reply: [
            lucia(
              'Exacto: mismo contenedor, mismas variables. `restart` sirve cuando algo se cuelga; para un cambio de configuración hay que recrear. Y es fácil confundirse: el runbook de la wiki dice `restart` para todo.',
            ),
          ],
        },
        {
          id: 'reads-once',
          text: 'No: la API lee el `.env` solo la primera vez que arranca',
          reply: [
            lucia(
              'Casi: la API nunca lee el `.env`. Lo lee Compose, y se lo pasa al contenedor cuando lo crea.',
            ),
          ],
        },
        {
          id: 'rereads',
          text: 'Sí: `restart` vuelve a leer el `.env`',
          reply: [
            lucia(
              '`docker restart` no lee ningún archivo. `docker compose restart` sí lee el `compose.yaml` y el `.env`, pero solo para saber qué contenedores son del proyecto: los reinicia tal como están, sin aplicar nada.',
            ),
          ],
        },
        {
          id: 'not-healthy',
          text: 'No: `restart` no espera a que esté `healthy`',
          reply: [
            lucia(
              'Es cierto que no espera, pero eso no tiene que ver con la key: el contenedor arranca con las mismas variables que tenía.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Lucía cambió el archivo, pero el contenedor ya existía cuando lo cambió. ¿Cuándo recibe un contenedor sus variables?',
    'Las variables se le dan al contenedor cuando se crea. En `/srv/lumen`, `docker compose up -d` compara lo que dice el `compose.yaml` (con el `.env`) con lo que está corriendo, y crea de nuevo lo que cambió.',
    '`docker restart lumen-api` no alcanza: arranca de nuevo el mismo contenedor, con la variable vacía que tenía al crearse. Hacé `cd /srv/lumen` y `docker compose up -d`: Compose ve que la configuración de `api` cambió y recrea solo `lumen-api` (los demás dicen `Running`). Después, `docker exec lumen-api printenv PAYMENT_API_KEY` muestra la key nueva y `docker ps`, otro CONTAINER ID.',
  ],
  guards: [composeDownInM23],
  reactions: [
    {
      id: STILL_EMPTY,
      when: (e, ctx) =>
        restartedFirst(ctx) &&
        (isCheckout(e, 500) ||
          (isEnvLook(ctx, API) && envOf(ctx.world, API, 'PAYMENT_API_KEY') === '')),
      say: [
        lucia(
          'Mmm… el `.env` tiene la key nueva y la API sigue sin verla. Mirá `lumen-api` en `docker ps`: ¿qué dicen CREATED y STATUS?',
        ),
      ],
    },
    {
      id: 'm23-bridge',
      holds: (ctx) => ctx.fired.includes(STILL_EMPTY) && !apiRecreated(ctx),
      for: 60_000,
      say: [lucia('¿Y quién creó ese contenedor la primera vez? 😉')],
    },
    {
      id: 'm23-silence',
      holds: (ctx) => restartedFirst(ctx) && !evidenceSinceRestart(ctx) && !apiRecreated(ctx),
      for: 45_000,
      say: [lucia('¿Y? ¿Ya la toma?')],
    },
    restartedProject,
  ],
  closing: (ctx) => {
    const lines: ChatMessage[] = [];
    if (restartedFirst(ctx)) {
      lines.push(
        ctx.fired.includes(STILL_EMPTY)
          ? lucia('¡Ahora sí! Contenedor nuevo, con la key.')
          : lucia(
              '¡Ahora sí! Ojo que el `restart` de antes no había servido: la API seguía sin la key. Recién ahora, con un contenedor nuevo, la tiene.',
            ),
        lucia(
          'El `restart` de la wiki sirve cuando algo se cuelga: vuelve a arrancar el mismo contenedor, con la misma ficha. Y las variables son parte de la ficha: se fijan cuando el contenedor se crea. Para que tome un cambio de configuración hay que crearlo de nuevo, y eso hace `up -d`.',
        ),
      );
    }
    if (upStartedMigrations(ctx)) lines.push(MIGRATIONS_LINE);
    return lines;
  },
  manual: ['restart-vs-recreate', 'compose-up'],
};

// --- M2.4 ---------------------------------------------------------------------------------------

const m24: LumenMission = {
  id: 'M2.4',
  title: 'Cerrá el ticket',
  type: 'verify',
  // Caro's line is the question itself.
  trigger: [],
  goal: 'Probá una compra en la tienda y contale a Caro si ya se puede pagar.',
  questions: [
    {
      id: 'm24-paid',
      ask: [caro('¿Cómo va lo del #1042? Me siguen escribiendo 😬 ¿Ya se puede pagar?')],
      // A 201 needs the key, so it can only come after the recreation (act scope: a purchase
      // made while waiting at the end of M2.3 counts).
      gate: happened((e) => isStorePurchase(e, 201)),
      disabledText: 'Vas a poder responder cuando hayas probado una compra en la tienda.',
      options: [
        {
          id: 'bought',
          text: 'Sí: hice una compra y salió confirmada',
          correct: true,
          reply: [caro('¡Genial! Le aviso al cliente y cierro el #1042 🎉 ¡Gracias!')],
        },
        {
          id: 'healthy',
          text: 'Sí: `lumen-api` está `healthy`',
          reply: [caro('Ni idea qué es healthy 😅 ¿Pero se puede pagar?')],
        },
        {
          id: 'printenv',
          text: 'Sí: `printenv` muestra la key en el contenedor',
          reply: [caro('Eso no lo entiendo 🙈 ¿Probaste pagar?')],
        },
      ],
    },
  ],
  hints: [
    'Que el contenedor tenga la key no prueba que el cliente pueda pagar. Probalo como lo haría él.',
    'En el Navegador, https://lumen.example: entrá a un producto y tocá «Comprar». Si querés el rastro, `docker logs lumen-api --tail 5`.',
    'La compra sale confirmada, con un número de pedido, y en `docker logs lumen-api --tail 5` aparecen `Order … paid` y `POST /checkout 201`. Respondele a Caro: «Sí: hice una compra y salió confirmada».',
  ],
  reactions: [
    {
      id: 'm24-tested-from-server',
      when: (e, ctx) =>
        isCheckout(e, 201) &&
        fromServer(ctx, current(ctx)) &&
        !ctx.missionEvents.some((m) => isStorePurchase(m, 201)),
      say: [
        lucia(
          'Eso prueba la API desde adentro del server. Caro pregunta por el cliente: probalo en la tienda, como él.',
        ),
      ],
    },
  ],
  closing: [
    lucia(
      'Bien ahí 👌 Fijate que anoche la API estuvo `healthy` todo el tiempo, y cada compra fallaba.',
    ),
    lucia(
      '«El contenedor está sano» no es lo mismo que «la tienda anda». Por eso se prueba como el cliente. Ayer, después de rotar la key, nadie probó una compra: ese fue el error de verdad.',
    ),
  ],
  manual: ['verify-end-to-end'],
};

// --- Challenge ----------------------------------------------------------------------------------

const workerRecreated = recreatedWithChange('worker', 'SMTP_PASSWORD', NEW_SMTP_PASSWORD);

/** The challenge's options: the same four, whether predicted or told after the fact. */
const challengeOptions = (none: string) => [
  {
    id: 'worker',
    text: 'Solo `lumen-worker`',
    correct: true,
    reply: [] as ChatMessage[],
  },
  {
    id: 'api-worker',
    text: '`lumen-api` y `lumen-worker`',
    reply: [lucia('¿Seguro? Fijate qué usa cada uno.')],
  },
  { id: 'all', text: 'Todos los contenedores', reply: [lucia('¿Todos usan esa línea?')] },
  { id: 'none', text: none, reply: [] as ChatMessage[] },
];

/** A command that named the API: `docker restart lumen-api`, `up -d api`, `rm -f lumen-api`… */
const namesTheApi = (e: LumenEvent, ctx: LumenCtx): boolean => {
  if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
  const compose = composeCall(e.argv);
  if (compose) {
    return (
      ['up', 'restart', 'stop', 'start', 'rm', 'create', 'kill'].includes(compose.sub) &&
      compose.services.includes('api')
    );
  }
  const call = dockerCall(e.argv);
  return (
    call !== null &&
    call.group === '' &&
    ['restart', 'stop', 'start', 'rm', 'kill'].includes(call.sub) &&
    call.operands.some(
      (ref) =>
        ref === API || [ctx.world, ctx.initial].some((w) => resolveContainer(w, ref)?.name === API),
    )
  );
};

const predict = challengeOptions('Ninguno: alcanza con reiniciar el worker');
predict[0] = { ...predict[0], reply: [lucia('Anotado. Dale.')] } as (typeof predict)[number];
predict[3] = {
  ...predict[3],
  reply: [lucia('¿Con un `restart` la toma?')],
} as (typeof predict)[number];

const challenge: LumenMission = {
  id: CHALLENGE,
  title: 'La otra key',
  type: 'challenge',
  effects: ['env.smtp-password'],
  trigger: [
    lucia(
      'Una más y terminamos. El proveedor de mail nos pidió rotar la contraseña: ya puse la nueva `SMTP_PASSWORD` en el `.env`.',
    ),
  ],
  goal: 'Aplicá la contraseña nueva del mail al servicio que la usa. Sin ayuda.',
  complete: workerRecreated,
  questions: [
    {
      id: 'ch-predict',
      // The task and the question are one message (Uri, 2026-12-12).
      ask: [
        lucia(
          'Aplicala vos, sin ayudita. Y como dice la wiki, antes de tocar: ¿qué se va a recrear?',
        ),
      ],
      // Applied before warning: the prediction is lost (the Compose output showed it).
      skip: workerRecreated,
      options: predict,
    },
    {
      // "Applied before warning": the question stays open, told after the fact.
      id: 'ch-recreated',
      ask: [lucia('¡Epa, me tenías que avisar antes! 😅 Igual contame: ¿qué se recreó?')],
      askWhenOpen: true,
      gate: workerRecreated,
      skip: answered('ch-predict'),
      options: challengeOptions('Ninguno'),
    },
  ],
  hints: [
    'Es el mismo caso que la key de pagos, con otra variable: fijate quién la usa y qué hace falta para que la reciba.',
  ],
  reactions: [
    {
      id: 'ch-restarted-worker',
      when: (e, ctx) => isRestartInPlace(e, ctx, WORKER),
      say: [lucia('¿Seguro que la tomó? 🤔')],
    },
    {
      id: 'ch-touched-api',
      when: (e, ctx) =>
        (namesTheApi(e, ctx) &&
          !forceRecreatesAll(e.type === 'command.executed' ? e.argv : null)) ||
        (isRestartInPlace(e, ctx, API) && e.type === 'container.restarted'),
      say: [lucia('Eso tocó la API, y esa variable no la usa. ¿Quién manda los mails?')],
    },
  ],
  closing: [
    lucia(
      'Eso 👌 `SMTP_PASSWORD` la usa solo el worker, así que era el único que había que recrear.',
    ),
  ],
};

// --- The act ------------------------------------------------------------------------------------

export const act2: Act<DockerWorld, LumenEvent> = {
  id: 'act2',
  title: 'Acto 2 — Error en el checkout',
  initialState: act2World,
  // "Al día siguiente": no chat lines; Primer Día tells the jump (see `intro`).
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'Los clientes no pueden pagar. Reproducís el error, seguís la pista en los logs y hacés que el checkout vuelva a andar.',
    topics: [
      'Buscar en los logs',
      'De dónde saca un contenedor sus variables',
      'Aplicar un cambio de configuración',
      'Verificar de punta a punta',
    ],
    commands: [
      'docker logs --since',
      'docker exec … env',
      'docker compose config',
      'docker compose up -d',
    ],
  },
  intro: 'Al día siguiente',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma en Lumen, una tienda online. Ayer recorriste prod-01, nuestro server de producción.',
    ),
    lucia(
      'Ahí corre todo con Docker Compose, desde `/srv/lumen`: la web, la API, el worker de los mails, redis y la base.',
    ),
    lucia('Caro es de Soporte: cuando un cliente se queja, nos escribe a nosotros.'),
  ],
  assumes:
    'Este acto asume que ya sabés usar `docker ps`, `logs`, `exec` e `inspect`, y que el proyecto de Lumen está en `/srv/lumen`.',
  // Every Prologue and Act 1 entry is available from the start of Act 2.
  manual: MANUAL.filter((e) => e.act <= 1).map((e) => e.id),
  // Act 1 closed with the map complete; the next day starts from it.
  mapStart: ['all'],
  reactions: [
    dockerOnNotebook,
    editsEnv,
    storeDown,
    removedStateless,
    recreatedEverything,
    wrongFolder,
    containerAsService,
  ],
  guards: [composeDown, upAttached, outsideIncident],
  missions: [m21, m22, m23, m24],
  challenge,
  closing: [
    lucia('Listo, las dos keys aplicadas.'),
    lucia(
      'Hoy hiciste un incidente completo: lo reprodujiste, encontraste la causa en los logs, la confirmaste adentro del contenedor, aplicaste el arreglo tocando solo lo necesario y lo verificaste como el cliente.',
    ),
    lucia(
      'Y lo del `restart`: esa trampa nos pasó a todos 😅 Sumalo a la lista de la wiki: el runbook dice `restart`, pero para un cambio en el `.env` es `docker compose up -d`.',
    ),
  ],
  estimatedMinutes: 20,
};
