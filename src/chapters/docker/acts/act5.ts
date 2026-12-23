/**
 * Act 5 — "Deploy con red". Source of truth: chapters/docker/script.md, section 6: "Act 5
 * conventions (engine)" (guards 1–6 kept, guard 7 replaced, guard 8, act-wide reactions), the
 * "Executable detail" of M5.1–M5.3, the challenge and the act close (the Wiki update, W5–W8).
 *
 * What Compose would deploy comes from `.env` as it is (D248), or from the story where the engine
 * has no disk:
 * `.env` says `API_TAG=c5a09f3` from M5.1's start (Lucía's edit), `4f2a91c` once M5.2's question 2
 * is answered, and `d2f6b18` once the challenge's tag question is.
 */
import { answered, type Act, type Guard, type Mission, type Reaction } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { LUMEN } from '../../../companies/lumen';
import { dbErrorLine, nestLine } from '../apps/lumen';
import { caro, inTickets, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { act5World } from '../world/act4';
import { ENV_PATH, readFile } from '../world/effects';
import { fullSha } from '../world/clone';
import { STOPPED } from './act2';
import {
  NO_CACHE_LINE,
  apiServicesOf,
  builtWithoutPulling,
  commonGuards,
  commonReactions,
  outputAfter,
  readCloneFile,
} from './act4';
import {
  API,
  WORKER,
  commandBefore,
  isStorePurchase,
  missionStart,
  type LumenCtx,
} from './incident';
import {
  B_SHA,
  C_SHA,
  ECONNREFUSED,
  V1,
  apiRef,
  apiTagOf,
  builtFrom,
  composeRuns,
  current,
  deployedWith,
  exportedTag,
  interpolated,
  isBuiltFrom,
  isV1,
  lineOf,
  lookedInsideOf,
  looksInside,
  readEnvAt,
  resolveImage,
  resolvedRef,
  ranHistory,
  runCall,
  sawDbpool,
  showedRefused,
  showedUnhealthy,
  wrote,
} from './images';
import { composeCall, dockerCall, dockerCalls } from './lines';
import { plain, printed } from './resources';
import { closingThenWait, nextCommandOr45s } from './shared';
import { serverView } from './servers';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M51 = 'M5.1';
export const M52 = 'M5.2';
export const M53 = 'M5.3';
export const CHALLENGE5 = 'M5.challenge';
/** Act 5's close: the Wiki update. */
export const WIKI5 = 'M5.wiki';

const LUCIA = LUMEN.people.lucia.id;

const fired = (ctx: LumenCtx, key: string) => ctx.fired.includes(key);
const inMission = (ctx: LumenCtx, ...ids: string[]) =>
  ctx.mission !== undefined && ids.includes(ctx.mission);

/** `API_TAG` in prod-01's `.env` as it is now (the user can edit it too), if it is set. */
const envFileTag = (ctx: LumenCtx): string | undefined => {
  const fs = serverView(ctx, 'prod')?.fs;
  return fs && /^API_TAG=(\S+)/m.exec(readFile(fs, ENV_PATH) ?? '')?.[1];
};

/** What `.env` says `API_TAG` is: the file, or Lucía's three edits by the answers that make them. */
export const envTag = (ctx: LumenCtx): string =>
  envFileTag(ctx) ?? (answered('ch5-tag')(ctx) ? C_SHA : answered('m52-fix')(ctx) ? V1 : B_SHA);

/** Caro's lines, without an introduction after a jump (Uri, 2026-12-14: no jump introductions; Caro and Nico introduced themselves in Acts 2 and 4). */
const caroSays = (_ctx: LumenCtx, text: string) => caro(text);

/** The API's container runs the broken v2 (the app of an image with `dbpool-lite` 2.4.0). */
const brokenApi = (world: DockerWorld) =>
  world.containers.some(
    (c) => c.name === API && c.state.status === 'running' && c.behavior === 'api-v2',
  );

/** Where the last `lumen-api` container came from: the index of its creation. */
export function lastApiCreation(ctx: LumenCtx): number {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e = ctx.events[i];
    if ((e?.type === 'container.created' || e?.type === 'container.recreated') && e.name === API) {
      return i;
    }
  }
  return 0;
}

// --- Markers (reactions with no lines: something that happened, for later conditions) -------------

const V2_DEPLOYED = 'v2-deployed';
export const ROLLED_BACK = 'rolled-back';

/** The API was deployed with `c5a09f3` (API and worker). */
const v2Deployed: LumenReaction = {
  id: V2_DEPLOYED,
  holds: (ctx) => deployedWith(ctx.world, B_SHA),
  say: [],
};

/** After the v2's deploy, the API is deployed with `4f2a91c` again. */
const rolledBack: LumenReaction = {
  id: ROLLED_BACK,
  holds: (ctx) => fired(ctx, V2_DEPLOYED) && deployedWith(ctx.world, V1),
  say: [],
};

// --- Guards (script: "Act 5 conventions") --------------------------------------------------------

/** An `up` of the line would change the image of `api` or `worker` (what each runs now). */
const changesApiImage = (line: string, ctx: LumenCtx): boolean =>
  composeRuns(line).some(({ call, ...run }) => {
    const services = apiServicesOf(call).filter((s) => s === 'api' || s === 'worker');
    const ref = resolvedRef(ctx, run, envTag(ctx));
    return services.some((s) => {
      const name = s === 'api' ? API : WORKER;
      return ctx.world.containers.find((c) => c.name === name)?.image !== ref;
    });
  });

/** 7, the challenge's form: deploying with an override before Lucía wrote the tag in `.env`. */
const tagFirst: LumenGuard = {
  id: 'tag-first',
  matches: (line, ctx) =>
    ctx.mission === CHALLENGE5 &&
    !answered('ch5-tag')(ctx) &&
    composeRuns(line).some(
      ({ call, ...run }) =>
        apiServicesOf(call).length > 0 &&
        (run.prefix !== undefined || exportedTag(ctx) !== undefined) &&
        apiRef(interpolated(run.prefix ?? exportedTag(ctx))) !== apiRef(envTag(ctx)),
    ),
  say: [lucia('Primero pasame el tag 😉')],
  notice: STOPPED,
};

/** 7, M5.3's form: while investigating, no `up` changes the API's image. */
const investigateFirst: LumenGuard = {
  id: 'investigate-first',
  matches: (line, ctx) => ctx.mission === M53 && changesApiImage(line, ctx),
  say: [lucia('Todavía no: primero entendamos qué pasó.')],
  notice: STOPPED,
};

/** 8. The evidence of the failure: `rmi` of an image built from `c5a09f3`, until M5.3 closes. */
const theEvidence: LumenGuard = {
  id: 'v2-evidence',
  matches: (line, ctx) =>
    inMission(ctx, M51, M52, M53) &&
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      return (
        call?.sub === 'rmi' &&
        call.operands.some((ref) => isBuiltFrom(resolveImage(ctx.world, ref), B_SHA))
      );
    }),
  say: [lucia('Esa la necesitamos para entender qué falló. Después vemos.')],
  notice: STOPPED,
};

// --- Act-wide reactions (script: "Act-wide reactions (Act 5)") ------------------------------------

/** The API answered 500 to the catalog for 40 s in a row. Once per mission. */
const catalogFailing: LumenReaction = {
  id: 'catalog-failing',
  once: 'mission',
  holds: (ctx) => brokenApi(ctx.world),
  for: 40_000,
  // Caro asks in «Tickets», and Lucía answers her there, in her terms (D196).
  say: (ctx) => [
    caroSays(
      ctx,
      '¡La tienda no muestra productos! 😱 Me están escribiendo clientes. ¿Están tocando algo?',
    ),
    ...(ctx.mission === M51 ? [inTickets(lucia('Uh. Es la v2. Ya lo estamos resolviendo.'))] : []),
  ],
};

/** The last `docker compose up` before `index`, and whether it waited. */
function lastUp(ctx: LumenCtx, index: number): { index: number; wait: boolean } | undefined {
  for (let i = index; i >= 0; i--) {
    const e = ctx.events[i];
    if (e?.type !== 'command.executed') continue;
    const call = composeCall(e.argv);
    if (call?.sub === 'up')
      return { index: i, wait: call.args.some((a) => a.startsWith('--wait')) };
  }
  return undefined;
}

const PLAIN_WAIT =
  'El deploy se hizo, ojo: Compose cuenta que `migrations` termine como una falla, porque espera que todo quede andando.';

/** `up -d --wait` without service names failed on `lumen-migrations` exiting 0. Once per act. */
const plainWait: LumenReaction = {
  id: 'plain-wait',
  when: (e) =>
    e.type === 'terminal.output' && /container lumen-migrations exited \(\d+\)/.test(printed(e)),
  say: (ctx) => {
    const up = lastUp(ctx, current(ctx));
    const changed =
      up !== undefined &&
      ctx.events.slice(up.index).some((x) => x.type === 'container.recreated' && x.name === API);
    // Two messages (D237: the why after the user lived it; D239: the wait is said).
    if (!changed || ctx.mission === CHALLENGE5) return [lucia(PLAIN_WAIT)];
    return [
      lucia(`${PLAIN_WAIT} Por eso deployamos nombrando \`api worker\`.`),
      lucia('¿Y la API? Todavía no decidió si está sana: en un minuto y medio fijate cómo quedó.'),
    ];
  },
};

/** Ctrl+C while `up --wait` held the Terminal. Once per act. */
const cutTheWait: LumenReaction = {
  id: 'cut-the-wait',
  when: (e, ctx) => {
    if (e.type !== 'terminal.interrupted') return false;
    const up = lastUp(ctx, current(ctx));
    if (!up?.wait) return false;
    // Nothing else ran since the `up` (the Terminal was held by it).
    return !ctx.events
      .slice(up.index + 1)
      .some((x) => x.type === 'command.executed' || (x.type === 'terminal.interrupted' && x !== e));
  },
  say: [
    lucia(
      'Cortaste la espera, no el deploy: la versión nueva sigue ahí. Mirá cómo está con `docker ps`.',
    ),
  ],
};

/** `--wait-timeout` shorter than the failure. Once per act. */
const shortTimeout: LumenReaction = {
  id: 'short-timeout',
  when: (e) => e.type === 'terminal.output' && printed(e).includes('application not healthy after'),
  say: [
    lucia(
      'Se cansó de esperar antes de que el chequeo de salud decidiera: hacen falta tres fallas, con 30 segundos entre una y otra. El deploy sigue andando.',
    ),
  ],
};

/** The API on one tag and the worker on another. */
const workerApart = (ctx: LumenCtx): boolean => {
  const api = ctx.world.containers.find((c) => c.name === API);
  const worker = ctx.world.containers.find((c) => c.name === WORKER);
  return (
    api?.state.status === 'running' &&
    worker?.state.status === 'running' &&
    apiTagOf(ctx.world, API) !== undefined &&
    apiTagOf(ctx.world, WORKER) !== undefined &&
    apiTagOf(ctx.world, API) !== apiTagOf(ctx.world, WORKER)
  );
};

const workerElsewhere: LumenReaction = {
  id: 'worker-elsewhere',
  holds: (ctx) => ctx.mission !== CHALLENGE5 && workerApart(ctx),
  for: 20_000,
  say: [
    lucia(
      'La API quedó en una versión y el worker en otra: el worker es la misma imagen, y también tiene que ir. Nombrá `api worker`.',
    ),
  ],
};

/** After the rollback, `c5a09f3` deployed again (typically a plain `up -d`). Once per act. */
const redeployedBroken: LumenReaction = {
  id: 'redeployed-broken',
  holds: (ctx) =>
    ctx.mission !== CHALLENGE5 && fired(ctx, ROLLED_BACK) && apiTagOf(ctx.world, API) === B_SHA,
  say: [
    lucia('¡Volvió la v2! El `.env` todavía dice `c5a09f3`, y `up -d` hace lo que dice el `.env`.'),
  ],
};

/** A Compose `config` or `up` whose result the session's exported `API_TAG` changed. */
const exportedApiTag: LumenReaction = {
  id: 'exported-api-tag',
  once: 'mission',
  when: (e, ctx) => {
    if (e.type !== 'command.executed') return false;
    const call = composeCall(e.argv);
    if (call?.sub !== 'config' && call?.sub !== 'up') return false;
    const line = lineOf(ctx, current(ctx));
    if (!line || line.place !== 'server') return false;
    const run = composeRuns(line.line).find((r) => r.call.sub === call.sub);
    if (!run || run.prefix !== undefined) return false;
    const exported = exportedTag(ctx);
    return exported !== undefined && interpolated(exported) !== envTag(ctx);
  },
  say: (ctx) => [
    ctx.mission === CHALLENGE5
      ? lucia('Tu `export` de `API_TAG` sigue ganándole al `.env` 😉')
      : lucia(
          'Ojo: exportaste `API_TAG` en tu sesión, y le gana al `.env` en cada comando que corras ahí. Yo, o cualquiera que entre después, no la tiene. `unset API_TAG` y listo.',
        ),
  ],
};

// --- M5.1 ------------------------------------------------------------------------------------------

/** The logs question (D237): the user reads the line; it was a state step. */
const LOGS_STEP = 'm51-logs';
const LOGS_SEEN = 'm51-logs-seen';
const EARLY_ROLLBACK = 'early-rollback';

/** The failure was on screen in this mission (`is unhealthy`, `(unhealthy)`, an inspect). */
const sawUnhealthy = (ctx: LumenCtx): boolean => {
  for (let i = missionStart(ctx); i < ctx.events.length; i++) {
    if (showedUnhealthy(ctx, i)) return true;
  }
  return false;
};

const deployStarts: LumenReaction = {
  id: 'deploy-starts',
  // The wait's line: only for a deploy that waits.
  when: (e, ctx) =>
    e.type === 'container.recreated' &&
    e.name === API &&
    apiTagOf(ctx.world, API) === B_SHA &&
    lastUp(ctx, current(ctx))?.wait === true,
  say: [lucia('Va a tardar un poco: el primer chequeo de salud es a los 30 segundos.')],
};

const withoutWait: LumenReaction = {
  id: 'without-wait',
  when: (e, ctx) => {
    if (e.type !== 'container.recreated' || e.name !== API) return false;
    if (apiTagOf(ctx.world, API) !== B_SHA) return false;
    const argv = commandBefore(ctx, current(ctx));
    const call = argv ? composeCall(argv) : null;
    return call?.sub === 'up' && !call.args.some((a) => a.startsWith('--wait'));
  },
  say: [
    lucia(
      'Te pedí `--wait` 😅 Así Compose te devolvió la terminal apenas arrancó, y no sabés si quedó sana. Mirá `docker ps` en un ratito.',
    ),
  ],
};

/** `docker restart lumen-api` (or `compose restart api`) while the v2 runs. Once. */
const restartToFix: LumenReaction = {
  id: 'restart-to-fix',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || !brokenApi(ctx.world)) return false;
    const compose = composeCall(e.argv);
    if (compose) {
      return (
        compose.sub === 'restart' &&
        (compose.services.length === 0 || compose.services.includes('api'))
      );
    }
    const call = dockerCall(e.argv);
    return call?.sub === 'restart' && call.operands.includes(API);
  },
  say: [
    lucia('Es la misma imagen: va a volver a fallar igual. Primero entendamos y volvamos atrás.'),
  ],
};

/** Marker: the v2's `ECONNREFUSED` on screen, from its logs (the logs question is sent). */
const logsSeen: LumenReaction = {
  id: LOGS_SEEN,
  when: (e, ctx) => e.type === 'terminal.output' && showedRefused(ctx, current(ctx)),
  say: [],
};

/** Three lines of the v2 API's log, as Lucía saw them before the rollback (no ANSI colors). */
function quotedLogs(ctx: LumenCtx): string {
  const t = Math.floor((ctx.world.now - 20_000) / 5_000) * 5_000;
  // "As a quoted block in Charla": lines that start with `> ` (Charla draws them as a quote).
  return [
    dbErrorLine(t, ECONNREFUSED),
    nestLine(t + 2_000, 'HTTP', 'GET /products 500 2ms'),
    dbErrorLine(t + 5_000, ECONNREFUSED),
  ]
    .map((l) => `> ${plain(l)}`)
    .join('\n');
}

/** The early-rollback branch (D122): back on `4f2a91c` before the logs' state step. */
const earlyRollback: LumenReaction = {
  id: EARLY_ROLLBACK,
  holds: (ctx) => fired(ctx, ROLLED_BACK) && !answered(LOGS_STEP)(ctx),
  say: (ctx) => [
    lucia('Bien ahí, volviste rápido 👍 Yo alcancé a mirar los logs de la v2 antes:'),
    lucia(quotedLogs(ctx)),
    ...(answered('m51-state')(ctx)
      ? []
      : [
          lucia(
            'Y ojo: `--wait` no te iba a volver atrás solo. Cuando dice `unhealthy`, la v1 ya no está hace rato.',
          ),
        ]),
  ],
};

const m51: LumenMission = {
  id: M51,
  title: 'Deploy con red',
  type: 'intervene',
  // Lucía writes the tag in `.env` (her line 3 says so).
  effects: ['env.api-tag-c5a09f3'],
  trigger: (ctx) => [
    lucia(
      wrote(ctx, LUCIA)
        ? '¡Volviste! Antes de deployar, te cuento lo que preparé ayer.'
        : '¡Buenas! Antes de deployar, te cuento lo que preparé ayer.',
    ),
    lucia(
      'En el `compose.yaml`, la imagen de la API ya no dice un tag fijo: dice `lumen-api:${API_TAG:-latest}`. Compose completa ese hueco con la variable `API_TAG`, que saca del `.env` de `/srv/lumen`. Si no la encuentra en ningún lado, usa lo que va después de `:-`, o sea `latest`.',
    ),
    lucia(
      'Así la versión se cambia en un solo lugar. Ya anoté la tuya: `API_TAG=c5a09f3`. Staging quedó vacío desde lo del `.env`: hoy la probamos acá, con `--wait`. La próxima, primero staging.',
    ),
    lucia(
      'Deployala desde `/srv/lumen`, con `--wait`: así Compose no te devuelve la terminal hasta que la API diga que está sana.',
    ),
  ],
  goal: 'Deployá la v2 con `--wait` y fijate cómo quedó.',
  questions: [
    {
      id: 'm51-state',
      ask: [lucia('¿En qué estado quedó prod?')],
      // Asked once the deploy has ended, not with the instructions (Uri's feedback).
      askWhen: sawUnhealthy,
      gate: sawUnhealthy,
      disabledText: 'Vas a poder responder cuando sepas cómo terminó el deploy.',
      // The early-rollback branch makes it moot.
      skip: (ctx) => fired(ctx, EARLY_ROLLBACK),
      options: [
        {
          id: 'v1-back',
          text: 'Corre la v1: Compose volvió atrás cuando falló',
          reply: [lucia('Ojalá 😅 Mirá la columna IMAGE de `lumen-api` en `docker ps`.')],
        },
        {
          id: 'nothing',
          text: 'No corre nada: Compose frenó la API al fallar',
          reply: [lucia('La API está `Up`: mirá `docker ps`. Compose solo dejó de esperar.')],
        },
        {
          id: 'v2-unhealthy',
          text: 'Corre la v2, `unhealthy`',
          correct: true,
          reply: [
            lucia(
              'Exacto: `--wait` te avisa, pero no vuelve atrás. Cuando dice `unhealthy`, la v1 ya fue reemplazada hace rato. Mirá rápido qué dice la API y volvemos.',
            ),
          ],
        },
        {
          id: 'v2-works',
          text: 'Corre la v2 y anda: el que falló fue Compose',
          reply: [
            lucia(
              'Caro dice que la tienda no muestra productos 😬 Y mirá el STATUS de `lumen-api`.',
            ),
          ],
        },
      ],
    },
    {
      id: LOGS_STEP,
      ask: [lucia('¿Qué dice el log? ¿Adónde se quiere conectar?')],
      // Sent with its options once the `ECONNREFUSED` line was on screen (D237).
      askWhen: (ctx) => fired(ctx, LOGS_SEEN),
      gate: (ctx) => fired(ctx, LOGS_SEEN),
      skip: (ctx) => fired(ctx, EARLY_ROLLBACK),
      options: [
        {
          id: 'localhost',
          text: 'A `127.0.0.1:3306`: busca la base adentro de su propio contenedor',
          correct: true,
          reply: [
            lucia('Eso. Y `DB_HOST` sigue siendo `db`. Raro.'),
            lucia('Lo investigamos después: primero, volver.'),
          ],
        },
        {
          id: 'db-host',
          text: 'A `db:3306`, y la base no le contesta',
          reply: [lucia('Mirá bien la dirección que dice el error: ¿dice `db`?')],
        },
        {
          id: 'no-password',
          text: 'A ningún lado: no tiene la contraseña de la base',
          reply: [
            lucia(
              'Sin contraseña diría `Access denied`. `ECONNREFUSED` es otra cosa: ¿a qué dirección fue?',
            ),
          ],
        },
      ],
    },
  ],
  complete: (ctx) =>
    fired(ctx, V2_DEPLOYED) && (answered(LOGS_STEP)(ctx) || fired(ctx, EARLY_ROLLBACK)),
  hints: [
    'Lucía ya anotó el tag en el `.env`. Deployá desde `/srv/lumen`, esperando a que la API diga que está sana, y fijate cómo termina.',
    'En `/srv/lumen`: `docker compose up -d --wait api worker`. Si falla, `docker ps` y `docker logs lumen-api --tail 20`.',
    '`docker compose up -d --wait api worker` recrea la API y el worker con la v2 y espera: unos 95 segundos después dice que `lumen-api` está `unhealthy` y sale con error. La v1 ya no está: `docker ps` muestra `lumen-api:c5a09f3 … (unhealthy)`. Respuesta: «Corre la v2, `unhealthy`». Después, `docker logs lumen-api --tail 20`: `connect ECONNREFUSED 127.0.0.1:3306`, o sea, busca la base adentro de su propio contenedor. Respuesta: «A `127.0.0.1:3306`…».',
  ],
  reactions: [deployStarts, withoutWait, restartToFix, logsSeen, earlyRollback],
  closing: [],
  manual: ['compose-wait'],
};

// --- M5.2 ------------------------------------------------------------------------------------------

/** A `docker compose config` (no override, no export in effect) or a read of `.env`, from `from`. */
export function checkedWhatComposeWouldDeploy(
  ctx: LumenCtx,
  from: number,
  shows?: (text: string) => boolean,
): boolean {
  for (let i = from; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (!e) continue;
    if (e.type === 'shell.line' && readEnvAt(e) && (!shows || shows(outputAfter(ctx, i)))) {
      return true;
    }
    if (
      e.type !== 'command.executed' ||
      e.exitCode !== 0 ||
      composeCall(e.argv)?.sub !== 'config'
    ) {
      continue;
    }
    const line = lineOf(ctx, i);
    const run = line ? composeRuns(line.line).find((r) => r.call.sub === 'config') : undefined;
    if (!run || run.prefix !== undefined || exportedTag(ctx, i) !== undefined) continue;
    if (!shows) return true;
    const lineAt = line ? ctx.events.indexOf(line) : i;
    if (shows(outputAfter(ctx, lineAt))) return true;
  }
  return false;
}

/** After Lucía's edit: a `config` that shows `4f2a91c`, or an `up -d` that left API and worker. */
function confirmedV1(ctx: LumenCtx): boolean {
  if (!answered('m52-fix')(ctx)) return false;
  const start = missionStart(ctx);
  const shows = (t: string) => t.includes(apiRef(V1)) && !t.includes(apiRef(B_SHA));
  if (checkedWhatComposeWouldDeploy(ctx, start, shows)) return true;
  // An `up` without override that touched `api` and `worker` and recreated neither.
  for (let i = start; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'command.executed') continue;
    const call = composeCall(e.argv);
    if (!call || !apiServicesOf(call).includes('api') || !apiServicesOf(call).includes('worker')) {
      continue;
    }
    const line = lineOf(ctx, i);
    const run = line ? composeRuns(line.line).find((r) => r.call.sub === 'up') : undefined;
    if (!run || run.prefix !== undefined || exportedTag(ctx, i) !== undefined) continue;
    const next = ctx.events.slice(i + 1).findIndex((x) => x.type === 'shell.line');
    const after = ctx.events.slice(i + 1, next === -1 ? undefined : i + 1 + next);
    const recreated = after.some(
      (x) =>
        (x.type === 'container.recreated' || x.type === 'container.created') &&
        (x.name === API || x.name === WORKER),
    );
    if (!recreated && deployedWith(ctx.world, V1)) return true;
  }
  return false;
}

/** After the rollback: "Volvió" (unless the early branch said it), and Caro if she complained. */
const afterRollback: LumenReaction = {
  id: 'after-rollback',
  holds: (ctx) => fired(ctx, ROLLED_BACK),
  say: (ctx) => [
    ...(fired(ctx, EARLY_ROLLBACK) ? [] : [lucia('Volvió 😮‍💨')]),
    // Caro's thanks, in «Tickets», where she asked.
    ...(ctx.fired.some((k) => k.endsWith(':catalog-failing'))
      ? [caro('¡Ya se ven los productos! Gracias 🙏')]
      : []),
  ],
};

/** An `up` in M5.2 before the rollback, with nothing in front: it deploys what `.env` says. */
const plainUpRollback: LumenReaction = {
  id: 'plain-up-rollback',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || fired(ctx, ROLLED_BACK)) return false;
    // The user already wrote the v1 there (D248).
    if (envFileTag(ctx) === V1) return false;
    const call = composeCall(e.argv);
    if (call?.sub !== 'up' || apiServicesOf(call).length === 0) return false;
    const line = lineOf(ctx, current(ctx));
    const run = line ? composeRuns(line.line).find((r) => r.call.sub === 'up') : undefined;
    return run !== undefined && run.prefix === undefined && exportedTag(ctx) === undefined;
  },
  say: [
    lucia(
      'Compose hizo lo que dice el `.env`, y el `.env` dice la v2. Para volver, la variable tiene que decir otra cosa: ponela adelante del comando.',
    ),
  ],
};

const backToLatest: LumenReaction = {
  id: 'back-to-latest',
  holds: (ctx) => deployedWith(ctx.world, 'latest'),
  say: [
    lucia(
      'Anduvo, porque `latest` todavía apunta a la v1. Pero en `docker ps` ahora dice `latest`: ¿qué versión es esa mañana? Dejala con su commit.',
    ),
  ],
};

const tooFarBack: LumenReaction = {
  id: 'too-far-back',
  holds: (ctx) => deployedWith(ctx.world, '9c1d2e0'),
  say: [lucia('Esa es la de hace dos semanas 😅 Volvé a la que andaba: `4f2a91c`.')],
};

const rollbackByHand: LumenReaction = {
  id: 'rollback-by-hand',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || e.exitCode !== 0) return false;
    const run = runCall(e.argv);
    return run !== null && isV1(resolveImage(ctx.world, run.image));
  },
  say: [
    lucia(
      'Ese contenedor no es parte del proyecto: nginx no lo encuentra. La API la levanta Compose.',
    ),
  ],
};

const envFileFlag: LumenReaction = {
  id: 'env-file',
  when: (e) =>
    e.type === 'command.executed' && composeCall(e.argv)?.globals.has('env-file') === true,
  say: [
    lucia(
      '`--env-file` cambia de qué archivo saca Compose las variables para armar el YAML. Acá alcanza con el `.env` de siempre.',
    ),
  ],
};

const ENV_FIXED = 'm52-env-fixed';

/** The v1 runs and `.env` says it. */
const fixedInFile = (ctx: LumenCtx) => deployedWith(ctx.world, V1) && envFileTag(ctx) === V1;

/** The user wrote the v1 in `.env` themselves: the file already says it, nothing to ask (D248). */
const envFixed: LumenReaction = {
  id: ENV_FIXED,
  holds: (ctx) => fired(ctx, ROLLED_BACK) && fixedInFile(ctx) && !answered('m52-fix')(ctx),
  say: [
    lucia(
      'Vi que además lo dejaste escrito en el `.env` 👏 Así, el que haga `up -d` mañana también levanta la v1.',
    ),
  ],
};

/** M5.2's closing, then M5.3 on the next command or 10 s (D238). */
const closeM52 = closingThenWait(
  'm52',
  (ctx) => deployedWith(ctx.world, V1) && (fired(ctx, ENV_FIXED) || confirmedV1(ctx)),
  () => [
    lucia('Ahora sí: el archivo y lo que corre dicen lo mismo. Eso es un rollback terminado.'),
  ],
  10_000,
);

const m52: LumenMission = {
  id: M52,
  title: 'Volvé a la v1',
  type: 'repair',
  // With the early rollback done, the mission starts at "after the rollback".
  trigger: (ctx) =>
    fired(ctx, EARLY_ROLLBACK)
      ? []
      : [
          lucia('Volvé a la v1 ya, que la tienda está caída.'),
          lucia(
            'Yo estoy al teléfono con Caro y no llego a tocar el `.env`: no lo esperes. Una variable que ponés adelante del comando, en la misma línea, le gana a la del `.env`, solo para ese comando: `VARIABLE=valor comando`.',
          ),
        ],
  goal: 'Volvé la API a la `4f2a91c` y asegurate de que el próximo `up -d` no traiga la v2 de vuelta.',
  questions: [
    {
      id: 'm52-next-up',
      ask: [
        lucia(
          'Antes de investigar: si mañana alguien hace `docker compose up -d` en `/srv/lumen`, ¿qué versión de la API levanta?',
        ),
      ],
      askWhen: (ctx) => fired(ctx, ROLLED_BACK),
      skip: fixedInFile,
      gate: (ctx) =>
        deployedWith(ctx.world, V1) && checkedWhatComposeWouldDeploy(ctx, lastApiCreation(ctx)),
      disabledText:
        'Vas a poder responder cuando hayas mirado qué armaría Compose, sin nada adelante.',
      options: [
        {
          id: 'running',
          text: 'La v1, porque es la que está corriendo ahora',
          reply: [
            lucia(
              'Compose no mira lo que corre para elegir la versión: arma el nombre con el `compose.yaml` y el `.env`. ¿Qué dice el `.env`?',
            ),
          ],
        },
        {
          id: 'v2-broken',
          text: 'La v2 rota: el `.env` sigue diciendo `c5a09f3`',
          correct: true,
          reply: [
            lucia(
              'Eso. El `API_TAG=4f2a91c` no quedó escrito en ningún lado: el próximo `up -d` lee el `.env`… y deploya la v2 otra vez. Pasa más de lo que parece.',
            ),
          ],
        },
        {
          id: 'latest',
          text: '`latest`, porque nadie le va a pasar `API_TAG`',
          reply: [
            lucia(
              'El `:-latest` es solo por si `API_TAG` no aparece en ningún lado. ¿Aparece en el `.env`?',
            ),
          ],
        },
      ],
    },
    {
      id: 'm52-fix',
      skip: fixedInFile,
      ask: [lucia('¿Y qué cambiamos para que quede la v1?')],
      options: [
        {
          id: 'always-prefix',
          text: 'Deployar siempre con `API_TAG=…` adelante del comando',
          reply: [
            lucia(
              'Eso depende de que todos se acuerden siempre. El que no se acuerde, deploya la v2.',
            ),
          ],
        },
        {
          id: 'delete-line',
          text: 'Borrar la línea `API_TAG` del `.env`',
          reply: [
            lucia(
              'Hoy andaría de casualidad, porque `latest` apunta a la v1. El primer build que mueva `latest` te cambia la versión sin avisar.',
            ),
          ],
        },
        {
          id: 'env-file',
          text: 'Agregarle `env_file: .env` al servicio `api`',
          reply: [
            lucia(
              '`env_file:` le pasa variables al **contenedor**, como la key de pagos. `API_TAG` no es para el contenedor: Compose la usa para armar el nombre de la imagen, y eso lo lee del `.env` del proyecto. Son dos usos distintos.',
            ),
          ],
        },
        {
          id: 'env',
          text: 'Poner `API_TAG=4f2a91c` en el `.env`',
          correct: true,
          // Lucía edits `.env`.
          effects: ['env.api-tag-4f2a91c'],
          reply: [
            lucia('Eso: el `.env` es lo que lee cualquiera que haga `up -d`. Ya lo cambio.'),
            lucia('Listo. Comprobá que quedó.'),
          ],
        },
      ],
    },
  ],
  complete: closeM52.complete,
  hints: [
    'La versión sale de `API_TAG`. Para volver, Compose tiene que armar el nombre con el tag anterior. Y después pensá: ¿quién más va a leer el `.env`?',
    'En `/srv/lumen`: `API_TAG=4f2a91c docker compose up -d --wait api worker` (la variable vale solo para ese comando). Después, `docker compose config --images` sin nada adelante te muestra qué armaría el próximo `up -d`.',
    '`API_TAG=4f2a91c docker compose up -d --wait api worker` recrea la API y el worker con la v1 y la tienda vuelve. Pero el `.env` sigue diciendo `c5a09f3`: `docker compose config --images` sin override muestra `lumen-api:c5a09f3`, y el próximo `up -d` deployaría la v2 rota. Lo que queda es `API_TAG=4f2a91c` en el `.env` (lo cambia Lucía); después, `docker compose config --images` muestra `4f2a91c`. Respuestas: «La v2 rota: el `.env` sigue diciendo `c5a09f3`» y «Poner `API_TAG=4f2a91c` en el `.env`».',
  ],
  reactions: [
    afterRollback,
    envFixed,
    plainUpRollback,
    backToLatest,
    tooFarBack,
    rollbackByHand,
    envFileFlag,
    ...closeM52.reactions,
  ],
  closing: [],
  manual: ['rollback-by-tag', 'compose-interpolation'],
};

// --- M5.3 ------------------------------------------------------------------------------------------

const VERSIONS_STEP = 'm53-versions';

const v2Version = (ctx: LumenCtx) =>
  sawDbpool(ctx, (i) => isBuiltFrom(i, B_SHA), missionStart(ctx)) !== undefined;
const v1Version = (ctx: LumenCtx) => sawDbpool(ctx, isV1, missionStart(ctx)) !== undefined;

/** State step: `dbpool-lite`'s version seen inside the v2 and inside a v1 image. */
const versionsStep: LumenReaction = {
  id: VERSIONS_STEP,
  holds: (ctx) => v2Version(ctx) && v1Version(ctx),
  say: [
    // D237: she no longer reads the two numbers back; the user has them on screen.
    lucia('Ahí está: no es la misma 👀'),
    nico(
      '¡Ahhh! La 2.4.0 salió ayer y le cambió el nombre a una opción: `host` ahora es `hostname` 🤦 Nuestro código le pasa `host`, así que lo ignora y se conecta a su valor por defecto, `127.0.0.1`. En mi notebook tengo la 2.3.1: es la que dice el `package-lock.json`.',
    ),
  ],
};

const onlyV2Version: LumenReaction = {
  id: 'only-v2-version',
  holds: (ctx) => v2Version(ctx) && !v1Version(ctx),
  for: 60_000,
  say: [lucia('¿Y la v1 qué tiene?')],
};

/**
 * `docker exec lumen-api npm …` before the v2 was seen: the running container is the v1 (which
 * counts as the v1's look). Once, before the state step.
 */
const lookedAtRunning: LumenReaction = {
  id: 'looked-at-running',
  when: (e, ctx) => {
    if (e.type !== 'command.executed' || fired(ctx, VERSIONS_STEP) || v2Version(ctx)) return false;
    const call = dockerCall(e.argv);
    if (call?.sub !== 'exec') return false;
    const args = call.args.filter((a) => !a.startsWith('-'));
    return args[0] === API && args[1] === 'npm';
  },
  say: [
    lucia(
      'Ese es el contenedor de la v1: esa ya la tenés. La v2 ya no corre, así que no hay dónde hacer `exec`: para mirarla, `docker run --rm` con su imagen.',
    ),
  ],
};

/** A look at the variables: `docker inspect`, or `env`/`printenv` in a container. */
const lookedAtEnv = (e: LumenEvent): boolean => {
  if (e.type === 'shell.line') {
    return e.place === 'container' && /^\s*(env|printenv)(\s|$)/.test(e.line);
  }
  if (e.type !== 'command.executed') return false;
  const call = dockerCall(e.argv);
  if (!call) return false;
  if (call.sub === 'inspect') return true;
  return (
    (call.sub === 'exec' || call.sub === 'run') &&
    call.args.some((a) => a === 'env' || a === 'printenv')
  );
};

/** The variables compared, before the versions: they are the same, the library is not. Once. */
const envSame: LumenReaction = {
  id: 'm53-env-same',
  when: (e, ctx) => !fired(ctx, VERSIONS_STEP) && lookedAtEnv(e),
  say: [
    lucia(
      'Las variables están bien: las dos versiones reciben `DB_HOST=db` del mismo `.env`. El valor llega; lo que cambió es qué hace `dbpool-lite` con él.',
    ),
  ],
};

/** The v2's history seen before the versions: its libraries were installed this morning. */
const v2InstalledToday: LumenReaction = {
  id: 'm53-v2-installed-today',
  holds: (ctx) =>
    !v2Version(ctx) && ranHistory(ctx, (i) => isBuiltFrom(i, B_SHA), missionStart(ctx)),
  say: [
    lucia(
      'Fijate la fila del `node_modules` de la v2: es de esta mañana. Las librerías se instalaron hoy. ¿Qué versiones quedaron adentro?',
    ),
  ],
};

/** Three minutes without a version seen: where to look. */
const whereToLook: LumenReaction = {
  id: 'm53-where-to-look',
  holds: (ctx) => !v2Version(ctx) && !v1Version(ctx),
  for: 180_000,
  say: [
    lucia(
      'npm tiene un comando que lista qué versión de cada librería quedó instalada. ¿Y cómo corrés un comando adentro de una imagen que no está corriendo?',
    ),
  ],
};

/**
 * The versions seen and, a minute later, still no `docker history` of the v1: how to read it
 * (CREATED per layer against the image's own date). Once.
 */
const howToReadHistory: LumenReaction = {
  id: 'm53-read-history',
  holds: (ctx) => fired(ctx, VERSIONS_STEP) && !ranHistory(ctx, isV1),
  for: 60_000,
  say: [
    lucia(
      'Las capas de una imagen tienen fecha. La de la v1 es de hace cinco días: ¿su `npm install` también?',
    ),
  ],
};

/** The clone's Dockerfile read in this mission, with a line of the build stage on screen. */
const readBuildStage = (ctx: LumenCtx) =>
  readCloneFile(
    ctx,
    'Dockerfile',
    (t) => /RUN npm (install|ci)|COPY package\.json|AS build/.test(t),
    missionStart(ctx),
  );

/** Act 4 was played with `--no-cache` on the v2 (its M4.1 line is in the transcript). */
const v2BuiltWithoutCache = (ctx: LumenCtx) =>
  (ctx.transcript ?? []).some((e) => e.kind === 'message' && e.text === NO_CACHE_LINE);

/** Within a block, a line follows the previous one 4 s after it, 8 s after a long one (D238). */
const TYPING = 4_000;
const READING = 8_000;
const M53_LINE2 = 'm53-line-2';
const M53_LINE3 = 'm53-line-3';
const M53_LINE4 = 'm53-line-4';
const M53_LINE5 = 'm53-line-5';
const afterM53Line3 = nextCommandOr45s('m53-line-3', (ctx) => fired(ctx, M53_LINE3), 10_000);

const m53Lines: LumenReaction[] = [
  {
    id: M53_LINE2,
    holds: () => true,
    for: TYPING,
    say: [lucia('El código lo probó Nico. Lo que no probó nadie es esta imagen.')],
  },
  {
    id: M53_LINE3,
    holds: (ctx) => fired(ctx, M53_LINE2),
    for: TYPING,
    say: [
      lucia(
        'El log dice que se conecta a `127.0.0.1`, aunque le pasamos `DB_HOST=db`. Nico, ¿dónde se usa esa variable?',
      ),
    ],
  },
  ...afterM53Line3.reactions,
  {
    id: M53_LINE4,
    holds: afterM53Line3.done,
    say: [
      nico(
        'En la conexión a la base: la arma `dbpool-lite`, una librería de npm, y le pasamos `DB_HOST` como `host`. Esa parte del código es igual que en la v1 🤔',
      ),
    ],
  },
  {
    id: M53_LINE5,
    holds: (ctx) => fired(ctx, M53_LINE4),
    for: READING,
    say: [
      lucia(
        'Mismo código y misma variable, y la v2 hace otra cosa. ¿Qué más va adentro de una imagen, además del código de Nico?',
      ),
    ],
  },
];

const m53: LumenMission = {
  id: M53,
  title: 'La build que andaba',
  type: 'answer',
  // Line 1 only (D238): lines 2–3 follow with the reading time, lines 4–5 after the user's next
  // command or 10 s.
  trigger: [
    nico(
      'Vi lo de la v2 😬 Pero no entiendo: en mi notebook anda perfecto, y el código es el de la v1 más los cupones.',
    ),
  ],
  goal: 'Fijate qué versión de `dbpool-lite` trae cada imagen y encontrá por qué la v2 trae otra.',
  questions: [
    {
      id: 'm53-why-v1',
      ask: [
        lucia('¿Y por qué la v1 tiene la 2.3.1, si su Dockerfile tampoco copiaba el lockfile?'),
      ],
      askWhen: (ctx) => fired(ctx, VERSIONS_STEP),
      gate: (ctx) => fired(ctx, VERSIONS_STEP) && ranHistory(ctx, isV1),
      disabledText:
        'Vas a poder responder cuando hayas mirado las capas de la v1 (`docker history`).',
      options: [
        {
          id: 'nico-notebook',
          text: 'Porque la v1 se construyó en la notebook de Nico',
          reply: [
            lucia(
              'Se construyó acá, en prod-01, como todas. Mirá en `docker history` cuándo se creó su capa del `npm install`.',
            ),
          ],
        },
        {
          id: 'cache',
          text: 'Porque su `npm install` salió de la caché',
          correct: true,
          reply: [
            lucia(
              'Eso: la imagen es de hace cinco días, pero su capa del `npm install` es de hace tres semanas. Docker reusa un paso mientras ese paso y **todo lo de arriba** sean iguales. En el Dockerfile de Nico, la etapa de build ya no tiene el `RUN apk add`: su `WORKDIR` quedó apoyado directo en la imagen base, una cadena que ninguna build anterior tenía. Desde ahí, nada salió de la caché: el `npm install` corrió de nuevo y trajo lo último.',
            ),
            lucia(
              'Pero ojo: el multi-stage fue el disparador, no el problema. Un `npm install` sin lockfile instala lo último que haya el día de la build. Cualquier cosa que rompa la caché (un cambio en el `package.json`, `--no-cache`, un server nuevo) habría traído la 2.4.0 igual, con una sola etapa. La caché no nos cuidaba: nos tapaba el problema.',
            ),
            nico(
              'Eso es lo del `package-lock.json`: anota la versión exacta de cada librería, y por eso en mi notebook tengo la 2.3.1. `npm install` lo usa si lo encuentra; si no, resuelve de nuevo y trae lo último. `npm ci` instala exactamente lo que dice, y si no está, falla en vez de improvisar.',
            ),
          ],
        },
        {
          id: 'docker-knows',
          text: 'Porque Docker guarda qué versión de cada librería usaste',
          reply: [
            lucia(
              'Docker no sabe nada de npm: guarda capas. Mirá cuándo se creó la del `npm install`.',
            ),
          ],
        },
        {
          id: 'no-cache',
          text: 'Porque la v1 se construyó con `--no-cache`',
          reply: [
            lucia('Al revés 😉 Mirá en `docker history` la fecha de su capa del `npm install`.'),
          ],
        },
      ],
    },
    {
      id: 'm53-lockfile',
      ask: [
        lucia(
          '¿Cómo hacemos para que la build no dependa de la caché? Fijate en el Dockerfile de Nico qué se copia antes del `npm install`.',
        ),
      ],
      gate: readBuildStage,
      disabledText:
        'Vas a poder responder cuando hayas leído el Dockerfile de Nico (`cat Dockerfile` en el clon): ¿copia el `package-lock.json` antes del `npm install`?',
      options: [
        {
          id: 'always-cache',
          text: 'Construir siempre con caché, para no perder la buena',
          reply: [
            lucia(
              'Hasta el día que no esté (un server nuevo, una limpieza de disco) y te pase esto mismo.',
            ),
          ],
        },
        {
          id: 'always-no-cache',
          text: 'Construir siempre con `--no-cache`, para enterarnos antes',
          reply: [
            lucia(
              'Así te enterás antes, que no es poco. Pero cada build podría traer versiones distintas: el problema sigue.',
            ),
          ],
        },
        {
          id: 'lockfile-ci',
          text: 'Copiar el lockfile e instalar con `npm ci`',
          correct: true,
          reply: [
            nico(
              'Dale, lo subo ya: `COPY package.json package-lock.json ./` y `npm ci`. Así instala exactamente lo del lockfile, en mi notebook y acá.',
            ),
          ],
        },
        {
          id: 'single-stage',
          text: 'Volver al Dockerfile de una sola etapa, que salía de la caché',
          reply: [
            lucia(
              'Volvería a andar, hasta que algo rompa la caché: un cambio en el `package.json`, un server nuevo. El multi-stage solo la rompió; lo que trae otra versión es instalar sin lockfile.',
            ),
          ],
        },
      ],
    },
  ],
  hints: [
    'Mismo código y misma variable: lo distinto está en la librería que arma la conexión. ¿Qué versión de `dbpool-lite` hay adentro de cada imagen?',
    'Qué versión de cada librería quedó adentro: `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` (y lo mismo con `4f2a91c`). Y `docker history` de las dos: en la v1, la fila del `npm install`; en la v2 no está (fue en la primera etapa): mirá cuándo se creó la del `COPY` de `node_modules`.',
    'La v2 tiene `dbpool-lite` 2.4.0 y la v1 la 2.3.1. El `package.json` pide `^2.3.0` (cualquier 2.x desde la 2.3.0) y el lockfile fija la 2.3.1, pero el Dockerfile no copia el lockfile antes del `npm install` (`cat Dockerfile`). En la v1, esa capa es de hace tres semanas (`docker history`): salía de la caché. En la etapa de build de Nico ya no está el `apk add`, así que nada de arriba coincidió con la caché y el install corrió de nuevo, con la 2.4.0 que salió ayer. Respuestas: «Porque su `npm install` salió de la caché» y «Copiar el lockfile e instalar con `npm ci`».',
  ],
  reactions: [
    ...m53Lines,
    versionsStep,
    onlyV2Version,
    lookedAtRunning,
    envSame,
    v2InstalledToday,
    whereToLook,
    howToReadHistory,
  ],
  closing: (ctx) => [
    lucia(
      v2BuiltWithoutCache(ctx)
        ? 'Y fijate qué ironía: la imagen con el `.env`, si salía de la caché, tenía la versión buena 😅'
        : 'Y fijate qué ironía: la imagen con el `.env` tenía la versión buena, porque salió de la caché 😅',
    ),
  ],
  manual: ['build-cache-lockfile'],
};

// --- Challenge ---------------------------------------------------------------------------------------

const fixedV2Proven = (ctx: LumenCtx) => {
  const from = missionStart(ctx);
  return (
    builtFrom(ctx.world, C_SHA).length > 0 &&
    lookedInsideOf(ctx, C_SHA, from) &&
    !looksInside(ctx, from).some((l) => l.env && isBuiltFrom(l.image, C_SHA)) &&
    sawDbpool(ctx, (i) => isBuiltFrom(i, C_SHA), from) !== undefined
  );
};

const apiHealthy = (world: DockerWorld) =>
  world.containers.find((c) => c.name === API)?.state.health === 'healthy';

const v2Live = (ctx: LumenCtx) => deployedWith(ctx.world, C_SHA) && apiHealthy(ctx.world);

/** A purchase from the Browser got 201 after the current `lumen-api` was created. */
const boughtAfterDeploy = (ctx: LumenCtx) =>
  ctx.events.slice(lastApiCreation(ctx)).some((e) => isStorePurchase(e, 201));

const unhealthyAgain: LumenReaction = {
  id: 'unhealthy-again',
  holds: (ctx) => apiTagOf(ctx.world, API) === B_SHA,
  say: [lucia('Esa es la de antes 😬')],
};

const workerElsewhereShort: LumenReaction = {
  id: 'worker-elsewhere-short',
  holds: workerApart,
  for: 20_000,
  say: [lucia('¿Y el worker?')],
};

const challenge: LumenMission = {
  id: CHALLENGE5,
  title: 'La v2, ahora sí',
  type: 'challenge',
  // Nico pushes `d2f6b18` at M5.3's end.
  effects: ['git.push-d2f6b18'],
  // The task's second half and the question are one message: Lucía's ask.
  trigger: [lucia('Nico ya subió el arreglo. Deployá la v2 vos, de punta a punta, sin ayudita 😉')],
  goal: 'Deployá la v2 arreglada. Sin sorpresas.',
  questions: [
    {
      id: 'ch5-tag',
      ask: [
        lucia(
          'Antes de pasarme el tag, demostrame que esta no tiene ninguno de los dos problemas de hoy. Cuando esté, ¿qué tag pongo?',
        ),
      ],
      gate: fixedV2Proven,
      disabledText: 'Primero, la prueba de que está limpia y trae la librería del lockfile.',
      options: [
        {
          id: 'c5a09f3',
          text: '`c5a09f3`',
          reply: [lucia('Esa es la que falló. ¿Trajiste el cambio?')],
        },
        { id: 'latest', text: '`latest`', reply: [lucia('😅')] },
        { id: '4f2a91c', text: '`4f2a91c`', reply: [lucia('Esa es la que corre.')] },
        {
          id: 'd2f6b18',
          text: '`d2f6b18`',
          // Computed from `HEAD` (the gate needs an image built from it, so it is `d2f6b18`).
          correct: (ctx) => ctx.world.git?.repos[0]?.head === fullSha(C_SHA),
          // Lucía writes the tag in `.env`.
          effects: ['env.api-tag-d2f6b18'],
          reply: [lucia('Anotado. Dale.')],
        },
      ],
    },
    {
      id: 'ch5-caro',
      ask: [caro('Me dijo Lucía que salió la v2 🎉 ¿Anda todo? ¿Ya puedo contarle a Ventas?')],
      askWhen: v2Live,
      gate: (ctx) => v2Live(ctx) && boughtAfterDeploy(ctx),
      // Playtest 2026-12-19: the default «en el servidor» sent users to the wrong place.
      disabledText: 'Vas a poder responder cuando lo hayas probado como un cliente.',
      options: [
        {
          id: 'tag',
          text: 'Sí: ya corre el tag `d2f6b18`',
          reply: [caro('🙈 ¿Eso es que sí?')],
        },
        {
          id: 'bought',
          text: 'Sí: probé una compra y salió',
          correct: true,
          reply: [
            caro(
              '¡Genial! Le aviso a Ventas 🙌 El campo del cupón en la web sale la semana que viene, ¿no?',
            ),
          ],
        },
        {
          id: 'healthy',
          text: 'Sí: Compose dijo que está `Healthy`',
          reply: [caro('Ni idea qué es eso 😅 ¿Pero se puede comprar?')],
        },
      ],
    },
  ],
  complete: v2Live,
  // The conceptual hint of each question, in order.
  // By stage (playtest 2026-12-19: hint 1 spoke of the tag after it was given).
  hints: [
    (ctx) =>
      answered('ch5-tag')(ctx)
        ? 'Caro no pregunta por contenedores: pregunta si un cliente puede comprar.'
        : 'Los dos problemas de hoy: algo que no tenía que entrar, y una librería que no era la del lockfile. Mirá adentro de la imagen nueva.',
    (ctx) =>
      answered('ch5-tag')(ctx)
        ? 'Probalo como un cliente: en el Navegador, entrá a la tienda y comprá algo.'
        : 'Con `docker run --rm` sobre la imagen nueva podés mirar si trae el `.env` y qué versión de `dbpool-lite` tiene.',
  ],
  hintStage: (ctx) => (answered('ch5-tag')(ctx) ? '1' : '0'),
  reactions: [
    builtWithoutPulling('built-without-pulling-5', B_SHA, '¿Trajiste el arreglo de Nico?'),
    unhealthyAgain,
    workerElsewhereShort,
  ],
  closing: [lucia('Ahora sí 👌 La v2 en producción, con nombre y apellido: `d2f6b18`.')],
};

// --- Act close: the Wiki update ------------------------------------------------------------------------

const wikiClose: LumenMission = {
  id: WIKI5,
  title: 'La wiki',
  type: 'answer',
  // W5 and W6 are applied at Lucía's first message.
  effects: ['wiki.w5', 'wiki.w6'],
  trigger: [
    lucia(
      'Antes de cerrar, la wiki: hoy aprendimos cosas que no estaban. Y alguna que estaba mal: lo de `latest` lo escribí yo 🙈',
    ),
    lucia('La convención de `latest` y la versión ya las cambié yo.'),
  ],
  // script gap: the Wiki close has no guide text; the MVP close's is used.
  goal: 'Contale a Lucía qué anotar en el runbook de la wiki.',
  questions: [
    {
      id: 'w7-deploy',
      ask: [lucia('En el runbook: ¿cómo se deploya la API?')],
      options: [
        {
          id: 'latest',
          text: 'Build con `latest` y `docker compose up -d`, como siempre',
          reply: [lucia('Eso fue justo lo que no queríamos 😅')],
        },
        {
          id: 'commit-env-wait',
          text: 'Build con el commit, `API_TAG` en el `.env` y deploy con `--wait`',
          correct: true,
          effects: ['wiki.w7'],
          reply: [lucia('Perfecto. Y probar una compra al final.')],
        },
        {
          id: 'commit-prefix',
          text: 'Build con el commit y `API_TAG=<commit>` adelante del deploy',
          reply: [lucia('Y el próximo `up -d` vuelve atrás sin avisar.')],
        },
      ],
    },
    {
      id: 'w8-unhealthy',
      ask: [lucia('¿Y si un deploy queda `unhealthy`?')],
      options: [
        {
          id: 'wait',
          text: 'Esperar: `--wait` vuelve atrás solo si falla',
          reply: [lucia('`--wait` avisa, no vuelve.')],
        },
        {
          id: 'restart',
          text: '`docker restart lumen-api` hasta que quede sana',
          reply: [lucia('Es la misma imagen: va a seguir igual.')],
        },
        {
          id: 'previous-commit',
          text: 'Volver al commit anterior, también en el `.env`',
          correct: true,
          effects: ['wiki.w8'],
          reply: [lucia('Eso: primero la tienda y que quede escrito, después el porqué.')],
        },
      ],
    },
  ],
  hints: [],
  closing: [],
};

// --- The act ---------------------------------------------------------------------------------------

export const act5: Act<DockerWorld, LumenEvent> = {
  id: 'act5',
  title: 'Acto 5 — Deploy con red',
  initialState: act5World,
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'La v2 va a producción. Deployás esperando a que quede sana, aprendés a volver atrás por tag, y comparás dos imágenes que deberían ser iguales.',
    topics: [
      'Deploy que espera al healthcheck',
      'Volver atrás por tag',
      'Variables del .env en el compose',
      'La caché de build y el lockfile',
    ],
    commands: [
      'docker compose up -d --wait',
      'API_TAG=… docker compose up',
      'docker compose config --images',
      'npm ls',
    ],
  },
  intro: 'Después del almuerzo',
  premise:
    'Después del almuerzo. La imagen de la v2 está lista y revisada: ahora va a producción. Deployar es fácil; lo que importa es saber si quedó sana y cómo volver atrás si no.',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma. A la mañana construiste la imagen de la v2 de la API, `c5a09f3`, y la revisaste por dentro.',
    ),
    lucia(
      'La primera build traía un `.env` adentro; Nico, de la API, la arregló con un `.dockerignore` y un Dockerfile en dos etapas.',
    ),
    lucia('Caro, de Soporte, nos avisa si la tienda falla.'),
  ],
  assumes:
    'Este acto asume lo del Acto 4: que la imagen de la API se construye en `/srv/build/lumen/api` con `docker build -t lumen-api:<commit> .`, que el tag es el commit y `latest` no es una versión, que `docker history` muestra las capas y `docker run --rm <imagen> <comando>` deja mirar adentro, y que la imagen `c5a09f3` (el arreglo de Nico: `.dockerignore` y multi-stage) ya está construida y revisada. Y, de antes: que un cambio en el `.env` o el `compose.yaml` se aplica con `docker compose up -d` desde `/srv/lumen`, y qué es un healthcheck.',
  // Every entry up to Act 4 is available from the start of Act 5.
  manual: MANUAL.filter((e) => e.act <= 4).map((e) => e.id),
  mapStart: ['all', 'env-file', 'resources', 'images', 'act5'],
  mapReveal: ['deploy'],
  // Markers first: the reactions after them read what they mark.
  reactions: [
    v2Deployed,
    rolledBack,
    ...commonReactions,
    catalogFailing,
    plainWait,
    cutTheWait,
    shortTimeout,
    workerElsewhere,
    redeployedBroken,
    exportedApiTag,
  ],
  // Guards 1 to 6 (6 always: the leaky image is the morning's), guard 7's two forms, guard 8.
  guards: [...commonGuards(envTag, () => true), tagFirst, investigateFirst, theEvidence],
  // M5.3 is a talk with Nico: it happens in the team's channel.
  missions: [m51, m52, teamMission(m53)],
  challenge,
  epilogue: wikiClose,
  closing: [
    lucia(
      'Primer deploy, y no fue de los fáciles 😅 Encontraste un secreto en una imagen, volviste atrás sin drama y entendiste por qué una build que «andaba» no andaba.',
    ),
    lucia('Esta noche roto la contraseña de la base. Vos, a descansar 🙂'),
  ],
  estimatedMinutes: 21,
};
