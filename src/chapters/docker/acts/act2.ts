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
  type Reaction,
} from '../../../engine';
import { asMap, type DockerWorld } from '../../../simulators/docker';
import { caro, inTickets, lucia, type LumenEvent } from '../events';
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
  STOPPED,
  brokenFile,
  emptyVariable,
  envValue,
  evidenceGuard,
  isSave,
  opensInEditor,
  PROJECT_FILES,
  resolvedServices,
} from './edits';
import { outageReactions, userOutage } from './outage';
import { composeCall, dockerCall, dockerCalls, namesTheFile, pipelines } from './lines';
import { PROJECT, PROJECT_DIR, isLook, listingShows, look, names, resolveContainer } from './look';
import { printed } from './resources';
import { closingThenWait, dockerOnNotebook, nextCommandOr45s } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

const CHALLENGE = 'M2.challenge';

/** The index of the current event in a reaction (the engine appends it before asking). */
const current = (ctx: LumenCtx) => ctx.events.length - 1;

// --- Guards (script: "Act 2 conventions", "Guards") --------------------------------------------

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

const UNKNOWN_CAUSE = ['M2.1', 'M2.2'];

/** 4. The evidence (D250): nothing takes `lumen-api` away before the cause is known. */
const apiEvidence = evidenceGuard({
  id: 'api-evidence',
  service: 'api',
  missions: UNKNOWN_CAUSE,
  also: (line, ctx) =>
    dockerCalls(line).some((words) => {
      const compose = composeCall(words);
      if (compose) return compose.sub === 'rm' && compose.services.includes('api');
      const call = dockerCall(words);
      return (
        call?.sub === 'rm' &&
        call.group === '' &&
        call.operands.some((ref) => resolveContainer(ctx.world, ref)?.name === API)
      );
    }),
});

/** In M2.3 only, `down` gets one more line (a mission guard, checked before the act's). */
const composeDownInM23: LumenGuard = {
  ...composeDown,
  id: 'compose-down-m23',
  say: [DOWN, lucia('Para aplicar un cambio no hace falta bajar nada.')],
};

// --- Act-wide reactions (script: "Act-wide reactions") -----------------------------------------

/** `lumen-web` or `lumen-api` not running for 30 seconds in a row. */
export const storeDown: LumenReaction = {
  id: 'store-down',
  once: 'mission',
  // When the user stopped it, `outageReactions` speak instead (D261).
  holds: (ctx) => (!isRunning(ctx.world, WEB) || !isRunning(ctx.world, API)) && !userOutage(ctx),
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

/** M2.1 and M2.2 only: `lumen-api` restarted in place (guard 4 stops a recreation). Once per act. */
const tooEarly: LumenReaction = {
  id: 'too-early',
  when: (e) =>
    (e.type === 'container.restarted' || e.type === 'container.started') && e.name === API,
  say: [
    lucia('Pará, que todavía no sabemos qué pasa 🙂 Reiniciar a ciegas puede tapar la evidencia.'),
  ],
};

/** The two secrets Lucía writes, and the service that takes each one. */
const PAYMENT = {
  key: 'PAYMENT_API_KEY',
  service: 'api',
  value: NEW_PAYMENT_KEY,
  effects: ['env.payment-key', 'compose.payment-key'],
};
const SMTP = {
  key: 'SMTP_PASSWORD',
  service: 'worker',
  value: NEW_SMTP_PASSWORD,
  effects: ['env.smtp-password', 'compose.smtp-password'],
};

/** What `.env` says, and what the service would get (the user may write it in `compose.yaml`). */
function secretInFiles(ctx: LumenCtx, { key, service }: typeof PAYMENT): (string | undefined)[] {
  const model = resolvedServices(ctx).find((s) => s.name === service);
  const inService = model && asMap(model.config.environment)[key];
  return [
    envValue(ctx, key),
    ...(model ? [inService == null ? undefined : String(inService)] : []),
  ];
}

/** A save changed a secret Lucía had written: she sets the line back at once. */
const putBack = (
  id: string,
  secrets: (typeof PAYMENT)[],
  during: (mission: string) => boolean,
): LumenReaction => ({
  id,
  once: false,
  when: (e, ctx) =>
    during(ctx.mission ?? '') &&
    isSave(e, PROJECT_FILES, 'prod') &&
    secrets.some((secret) => secretInFiles(ctx, secret).some((v) => v !== secret.value)),
  effects: secrets.flatMap((secret) => secret.effects),
  say: [lucia('Ese valor lo da el proveedor, no se inventa: lo volví a dejar como estaba 🙂')],
});

const madeUpSecret: LumenReaction[] = [
  {
    id: 'made-up-key',
    when: (e, ctx) =>
      UNKNOWN_CAUSE.includes(ctx.mission ?? '') &&
      isSave(e, PROJECT_FILES, 'prod') &&
      secretInFiles(ctx, PAYMENT).some((v) => v !== undefined && v !== ''),
    say: [
      lucia(
        'Esa key no se inventa: la da el proveedor. Cuando sepamos qué pasa, pongo yo la buena.',
      ),
    ],
  },
  // Every time, so the mission can always be completed.
  putBack('key-put-back', [PAYMENT], (mission) => ![...UNKNOWN_CAUSE, CHALLENGE].includes(mission)),
  putBack('secrets-put-back', [PAYMENT, SMTP], (mission) => mission === CHALLENGE),
];

// --- M2.1 ---------------------------------------------------------------------------------------

/** Marker: the Terminal showed the API's error line in its logs (this mission). */
const readApiError: LumenReaction = {
  id: 'read-api-error',
  once: 'mission',
  when: showedApiError,
  say: [],
};
const readKey = (mission: string) => `${mission}:read-api-error`;

const readTheError = (ctx: LumenCtx) => ctx.fired.includes(readKey('M2.1'));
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
  // Reproduced and read, in any order.
  complete: (ctx) => reproduced(ctx) && readTheError(ctx),
  hints: [
    'Un error que ve el cliente casi siempre deja rastro en los logs del servicio que lo atendió. Primero hacé que te pase a vos; después buscá el rastro.',
    'Abrí https://lumen.example, entrá a un producto y tocá «Comprar». Después, en prod-01: `docker logs lumen-api --since 10m` (lo de los últimos 10 minutos).',
    'La compra falla con «No pudimos procesar tu pago». En `docker logs lumen-api --since 10m` hay dos líneas por cada intento: `ERROR [CheckoutService] PAYMENT_API_KEY is not set`, en rojo, y `POST /checkout 500`. La API no tiene la key del proveedor de pagos.',
  ],
  reactions: [
    readApiError,
    tooEarly,
    {
      id: 'm21-half',
      holds: (ctx) => reproduced(ctx) !== readTheError(ctx),
      for: 45_000,
      say: (ctx) => [
        lucia(
          reproduced(ctx)
            ? 'Falla, sí. ¿Qué anotó la API en ese momento?'
            : 'Ese error, ¿es el del cliente? Probá comprar vos en la tienda.',
        ),
      ],
    },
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
  closing: [
    lucia(
      'Ahí está: a la API le falta la key de pagos. Y `lumen-api` está `(healthy)` desde anoche. Raro, ¿no?',
    ),
  ],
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

/** An environment that lists the key with nothing after it (also in `inspect`'s array). */
const EMPTY_KEY = /PAYMENT_API_KEY=(?=[\s"\]]|$)/;

/**
 * How this mission's Terminal showed the empty variable in `lumen-api`: in a list of variables,
 * or as the blank line of `printenv PAYMENT_API_KEY`. `echo` does not tell empty from missing.
 */
function sawEmpty(ctx: LumenCtx): 'list' | 'blank' | undefined {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'terminal.output' || e.line === null) continue;
    const from = ctx.events.findLastIndex((x, at) => at < i && x.type === 'shell.line');
    if (from < missionStart(ctx)) continue;
    const looks = ctx.events.slice(from, i).some((_, at) => envLookAt(ctx, from + at, API));
    if (!looks) continue;
    const text = printed(e);
    if (EMPTY_KEY.test(text)) return 'list';
    if (/printenv\s+PAYMENT_API_KEY/.test(e.line) && /^\r?\n$/.test(text)) return 'blank';
  }
  return undefined;
}

/** `docker compose config` against project lumen: it prints the values already filled in. */
const composeConfig = happened<DockerWorld, LumenEvent>((e, ctx) => {
  const l = look(e, ctx.world);
  return l?.kind === 'compose config' && l.project === PROJECT && l.event.exitCode === 0;
});

/** A project file read at any point of the act (opening it in the editor counts). */
const readFileInAct = (ctx: LumenCtx, path: string, shows = '') =>
  ctx.events.some((e, i) => {
    if (e.type !== 'shell.line') return false;
    if (e.place === 'server' && opensInEditor(e.line, e.cwd, path)) return true;
    if (!readsFile(e, path)) return false;
    const output = ctx.events.slice(i + 1).find((x) => x.type === 'terminal.output');
    return shows === '' || (output !== undefined && printed(output).includes(shows));
  });

const readCompose = (ctx: LumenCtx) => readFileInAct(ctx, COMPOSE_FILE);
/** The key's line of `.env` on screen, or what Compose fills in from it. */
const readEnv = (ctx: LumenCtx) =>
  readFileInAct(ctx, ENV_FILE, 'PAYMENT_API_KEY') || composeConfig(ctx);

const SOURCE_ASK = '¿Dónde hay que arreglarlo?';

const m22: LumenMission = {
  id: 'M2.2',
  title: 'Confirmá la hipótesis',
  type: 'answer',
  trigger: [
    lucia(
      'El log dice que falta. Confirmalo: fijate si la variable está en el contenedor y, si no está bien, de dónde la tendría que sacar.',
    ),
  ],
  goal: 'Fijate si `lumen-api` tiene la key de pagos y de dónde la tendría que sacar.',
  questions: [
    {
      id: 'm22-source',
      ask: [lucia(SOURCE_ASK)],
      // Right after the takeaway, once the empty variable was on screen.
      askWhen: (ctx) => sawEmpty(ctx) !== undefined,
      asking: (ctx) => [
        lucia(
          sawEmpty(ctx) === 'blank'
            ? 'Una línea en blanco: está, pero vacía. Si no existiera, `printenv` no imprimiría nada. Para la app es lo mismo que no tenerla.'
            : 'Está, pero vacía. Para la app es lo mismo que no tenerla.',
        ),
        lucia(SOURCE_ASK),
      ],
      gate: (ctx) => sawEmpty(ctx) !== undefined && readEnv(ctx),
      disabledText:
        'Vas a poder responder cuando hayas mirado de dónde sale la variable en el server.',
      options: [
        {
          id: 'env',
          text: 'En el `.env`',
          correct: true,
          reply: [
            lucia(
              '¡Bien visto! El `compose.yaml` tiene un hueco, `${PAYMENT_API_KEY}`, y Compose lo llena con lo que dice el `.env`. Si ahí está vacía, al contenedor le llega vacía.',
            ),
          ],
        },
        {
          id: 'compose-yaml',
          text: 'En el `compose.yaml`',
          reply: [
            lucia(
              'Ahí dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: el `${…}` es un hueco, y está bien así. ¿De qué archivo lo llena Compose?',
            ),
          ],
        },
        {
          id: 'image',
          text: 'En la imagen',
          reply: [
            lucia(
              'La imagen trae algunas, como `NODE_ENV` o `PATH`, pero no secretos: la misma imagen corre en todos lados. Esta se la pone Compose al contenedor. Mirá el `compose.yaml`.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Hay que mirar dos lugares: lo que el contenedor tiene ahora y lo que se le quiso dar. Lo que se le da a cada servicio está en el `compose.yaml`, y la wiki dice dónde viven los secretos en Lumen.',
    '`docker exec lumen-api printenv | grep PAYMENT` muestra la variable adentro del contenedor. Después, en `/srv/lumen`: `cat compose.yaml` (¿de dónde dice que sale?) y `cat .env`.',
    'Adentro del contenedor está `PAYMENT_API_KEY=`, vacía. El `compose.yaml` dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: Compose completa ese hueco con el `.env` de la carpeta del proyecto. Y en `/srv/lumen/.env` la línea es `PAYMENT_API_KEY=`, sin valor. Respuesta: «En el `.env`».',
  ],
  reactions: [
    shWithoutIt,
    tooEarly,
    {
      id: 'm22-echo',
      when: (e, ctx) =>
        e.type === 'shell.line' &&
        e.container === API &&
        /^echo\s+["']?\$\{?PAYMENT_API_KEY\}?["']?\s*$/.test(e.line.trim()) &&
        sawEmpty(ctx) === undefined,
      say: [
        lucia(
          'Con `echo` no se nota si está vacía o si no existe. Buscala en la lista completa de variables.',
        ),
      ],
    },
    {
      id: 'm22-only-the-file',
      holds: (ctx) =>
        !lookedInsideApi(ctx) &&
        sawEmpty(ctx) === undefined &&
        ctx.missionEvents.some(
          (e) =>
            e.type === 'shell.line' &&
            [COMPOSE_FILE, ENV_FILE].some(
              (path) =>
                readsFile(e, path) || (e.place === 'server' && opensInEditor(e.line, e.cwd, path)),
            ),
        ),
      for: 45_000,
      say: [lucia('Eso dicen los archivos. ¿Y el contenedor, qué tiene?')],
    },
    {
      id: 'm22-only-compose',
      holds: (ctx) => sawEmpty(ctx) !== undefined && readCompose(ctx) && !readEnv(ctx),
      for: 45_000,
      say: [lucia('Ahí hay un hueco, `${PAYMENT_API_KEY}`. ¿De dónde sale lo que va adentro?')],
    },
  ],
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
  effects: PAYMENT.effects,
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
      ask: [lucia('¡Bien! ¿Con un `restart` también la tomaba?')],
      askWhenOpen: true,
      gate: (ctx) => apiRecreated(ctx) && !restartedFirst(ctx),
      // Branch A: the user already saw the restart fail; there is nothing to ask.
      skip: restartedFirst,
      options: [
        {
          id: 'same-container',
          text: 'No, seguía vacía',
          correct: true,
          reply: [
            lucia(
              'Exacto: mismo contenedor, mismas variables. `restart` sirve cuando algo se cuelga; para un cambio de configuración hay que recrear. Y es fácil confundirse: el runbook de la wiki dice `restart` para todo.',
            ),
          ],
        },
        {
          id: 'rereads',
          text: 'Sí, relee el `.env`',
          reply: [
            lucia(
              '`docker restart` no lee ningún archivo: arranca el mismo contenedor, con las variables que ya tenía. ¿Y cuál tenía?',
            ),
          ],
        },
        {
          id: 'compose-restart',
          text: 'Sí, con `compose restart`',
          reply: [
            lucia(
              '`docker compose restart` sí lee el `compose.yaml` y el `.env`, pero solo para saber qué contenedores son del proyecto: los reinicia tal como están, sin aplicar nada.',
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

/**
 * A purchase from the store that went through: a 201 needs the key, so it can only come after the
 * recreation (act scope: one made while waiting at the end of M2.3 counts).
 */
const paid = happened<DockerWorld, LumenEvent>((e) => isStorePurchase(e, 201));

const M24_PAID = 'm24-paid';
const M24_MINUTE = 'm24-minute';
/** Lucía's closing: the user's next command, or 10 s after Caro's line (D238). */
const afterPaid = nextCommandOr45s('m24', (ctx) => ctx.fired.includes(M24_PAID), 10_000);

/** A command on `lumen-api` in this mission: a listing, `printenv`, its logs, its ficha. */
const lookedAtApi = happened<DockerWorld, LumenEvent>((e, ctx) => {
  const l = look(e, ctx.world);
  return l !== null && (listingShows(l) || names(l, API));
}, 'mission');

const m24: LumenMission = {
  id: 'M2.4',
  title: 'Cerrá el ticket',
  type: 'verify',
  trigger: [caro('¿Cómo va lo del #1042? Me siguen escribiendo 😬 ¿Ya se puede pagar?')],
  goal: 'Probá una compra en la tienda, como un cliente.',
  complete: afterPaid.done,
  hints: [
    'Que el contenedor tenga la key no prueba que el cliente pueda pagar. Probalo como lo haría él.',
    'En el Navegador, https://lumen.example: entrá a un producto y tocá «Comprar». Si querés el rastro, `docker logs lumen-api --tail 5`.',
    'La compra sale confirmada, con un número de pedido, y en `docker logs lumen-api --tail 5` aparecen `Order … paid` y `POST /checkout 201`.',
  ],
  reactions: [
    {
      id: M24_PAID,
      holds: paid,
      say: [
        inTickets(lucia('Caro, ya se puede pagar: lo probamos con una compra.')),
        caro('¡Me avisa el cliente que ya pudo! Cierro el #1042 🎉'),
      ],
    },
    ...afterPaid.reactions,
    { id: M24_MINUTE, holds: (ctx) => !paid(ctx), for: 60_000, say: [] },
    {
      id: 'm24-looked-did-not-buy',
      holds: (ctx) => ctx.fired.includes(M24_MINUTE) && !paid(ctx) && lookedAtApi(ctx),
      say: [lucia('El contenedor está bien. ¿Y el cliente, puede pagar?')],
    },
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

const APPLIED_BEFORE = 'ch-applied-before';
const predicted = answered<DockerWorld, LumenEvent>('ch-predict');

/** The worker that has the new password came from an `up` that recreated everyone. */
const recreatedByForce = (ctx: LumenCtx): boolean =>
  forceRecreatesAll(
    commandBefore(
      ctx,
      ctx.events.findLastIndex((e) => e.type === 'container.created' && e.name === WORKER),
    ),
  );

/** The closing line, then the act's, on the next command or 10 s later (D238). */
const afterKeys = closingThenWait(
  'ch-keys',
  (ctx) => workerRecreated(ctx) && (predicted(ctx) || ctx.fired.includes(APPLIED_BEFORE)),
  (ctx) =>
    // Everyone was recreated: "only the worker" would not be what happened.
    !predicted(ctx) && recreatedByForce(ctx)
      ? []
      : [
          lucia(
            'Eso 👌 `SMTP_PASSWORD` la usa solo el worker, así que era el único que había que recrear.',
          ),
        ],
  10_000,
);

const challenge: LumenMission = {
  id: CHALLENGE,
  title: 'La otra key',
  type: 'challenge',
  effects: SMTP.effects,
  trigger: [
    lucia(
      'Una más y terminamos. El proveedor de mail nos pidió rotar la contraseña: ya puse la nueva `SMTP_PASSWORD` en el `.env`.',
    ),
  ],
  goal: 'Aplicá la contraseña nueva del mail al servicio que la usa. Sin ayuda.',
  complete: afterKeys.complete,
  questions: [
    {
      id: 'ch-predict',
      // The task and the question are one message (Uri, 2026-12-12).
      ask: [
        lucia(
          'Aplicala vos, sin ayudita. Y como dice la wiki, antes de tocar: ¿qué se va a recrear?',
        ),
      ],
      // Applied before warning: withdrawn (Compose's output already showed it).
      skip: workerRecreated,
      options: [
        {
          id: 'worker',
          text: 'Solo el worker',
          correct: true,
          reply: [lucia('Anotado. Dale.')],
        },
        {
          id: 'api-worker',
          text: 'La API y el worker',
          reply: [lucia('¿Seguro? Fijate qué usa cada uno.')],
        },
        { id: 'all', text: 'Todo el proyecto', reply: [lucia('¿Todos usan esa línea?')] },
        {
          id: 'none',
          text: 'Nada, se reinicia',
          reply: [lucia('¿Con un `restart` la toma?')],
        },
      ],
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
    {
      id: APPLIED_BEFORE,
      holds: (ctx) => workerRecreated(ctx) && !predicted(ctx),
      say: [lucia('La próxima, primero avisá 😉')],
    },
    ...afterKeys.reactions,
  ],
  closing: [],
};

// --- The act ------------------------------------------------------------------------------------

/** The user restarted the API or the worker in the act (the trap the close talks about). */
const restartedByHand = (ctx: LumenCtx): boolean =>
  ctx.events.some(
    (e) => e.type === 'container.restarted' && !e.policy && [API, WORKER].includes(e.name),
  );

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
    storeDown,
    ...outageReactions(),
    removedStateless,
    recreatedEverything,
    wrongFolder,
    containerAsService,
    ...madeUpSecret,
    brokenFile,
    emptyVariable([PAYMENT.key, SMTP.key]),
  ],
  guards: [composeDown, outsideIncident, apiEvidence],
  missions: [m21, m22, m23, m24],
  challenge,
  closing: (ctx) => [
    lucia('Listo, las dos keys aplicadas.'),
    lucia(
      'Hoy hiciste un incidente completo: lo reprodujiste, encontraste la causa en los logs, la confirmaste adentro del contenedor, aplicaste el arreglo tocando solo lo necesario y lo verificaste como el cliente.',
    ),
    lucia(
      restartedByHand(ctx)
        ? 'Y lo del `restart`: esa trampa nos pasó a todos 😅 Sumalo a la lista de la wiki: el runbook dice `restart`, pero para un cambio en el `.env` es `docker compose up -d`.'
        : 'Una más para la lista de la wiki: el runbook dice `restart`, y con un cambio en el `.env` eso no alcanza. Es `docker compose up -d`, como hiciste.',
    ),
  ],
  estimatedMinutes: 17,
};
