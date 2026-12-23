/**
 * Act 5 — "Deploy con red". Source of truth: chapters/docker/script.md, section 6: "Act 5
 * conventions (engine)" (guards 1–6 kept, guard 7 replaced, guard 8, act-wide reactions), the
 * "Executable detail" of M5.1–M5.3, the challenge and the act close (the Wiki update, W5–W8).
 *
 * The user writes `API_TAG` in `.env` three times (v0.19, D252): `c5a09f3` in M5.1, `4f2a91c` in
 * M5.2 and `d2f6b18` in the challenge. What Compose would deploy is read from the files as they
 * are, never from a shell override (`fileSays`); an override deploys all the same.
 */
import { answered, type Act, type Guard, type Mission, type Reaction } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { LUMEN } from '../../../companies/lumen';
import { dbErrorLine, nestLine } from '../apps/lumen';
import { caro, inTickets, lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { act5World } from '../world/act4';
import { fullSha } from '../world/clone';
import {
  ALREADY_EDITED,
  STOPPED,
  composeError,
  composeValue,
  envFileTag,
  isSave,
  resolvedImage,
  savedNotApplied,
} from './edits';
import {
  NO_CACHE_LINE,
  apiServicesOf,
  builtWithoutPulling,
  commonGuards,
  commonReactions,
  imageChanges,
  lookedWithoutDotfiles,
  readCloneFile,
  taggedElse,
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
  composeRuns,
  current,
  deployedWith,
  exportedTag,
  interpolated,
  isBuiltFrom,
  isV1,
  lineOf,
  resolveImage,
  ranHistory,
  runCall,
  seenWithoutEnv,
  sawDbpool,
  showedRefused,
  showedUnhealthy,
  wrote,
} from './images';
import { composeCall, dockerCall, dockerCalls } from './lines';
import { COMPOSE_PATH, ENV_PATH } from '../world/effects';
import { plain, printed } from './resources';
import { closingThenWait, nextCommandOr45s } from './shared';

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

/** The tag `.env` gives the image: `latest` with the variable empty or missing (the default). */
const envTag = (ctx: LumenCtx): string => interpolated(envFileTag(ctx));

/** What Compose would deploy for `api` from the files, with no shell variable, is this tag. */
const fileSays = (ctx: LumenCtx, tag: string): boolean => resolvedImage(ctx, 'api') === apiRef(tag);

/** An image has this tag. */
const imageExists = (ctx: LumenCtx, tag: string): boolean =>
  ctx.world.images.some((i) => i.tags.includes(apiRef(tag)));

/** This event saved `.env`, and Compose can still read the project. */
const savedEnv = (e: LumenEvent, ctx: LumenCtx): boolean =>
  isSave(e, ENV_PATH, 'prod') && composeError(ctx) === undefined;

/** The save left `API_TAG` on the default: `latest` written, an empty value, or no line. */
const savedLatest = (e: LumenEvent, ctx: LumenCtx): boolean =>
  savedEnv(e, ctx) && envTag(ctx) === 'latest';

/** The images an `up` of the line would give `api` or `worker` instead of what they run. */
const changesApiImage = (line: string, ctx: LumenCtx): string[] =>
  imageChanges(line, ctx)
    .filter((s) => s.service === 'api' || s.service === 'worker')
    .map((s) => s.image);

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
const ROLLED_BACK = 'rolled-back';
/** The file said the v2 at some point of the act (it never does after an override deploy). */
const FILE_SAID_V2 = 'file-said-v2';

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

const fileSaidV2: LumenReaction = {
  id: FILE_SAID_V2,
  holds: (ctx) => fileSays(ctx, B_SHA),
  say: [],
};

/** A one-off `API_TAG=…` or an `export` was used for an `up` in this act. */
const usedOverride = (ctx: LumenCtx): boolean =>
  exportedTag(ctx) !== undefined ||
  ctx.events.some(
    (e) =>
      e.type === 'shell.line' &&
      composeRuns(e.line).some((r) => r.call.sub === 'up' && r.prefix !== undefined),
  );

// --- Guards (script: "Act 5 conventions") --------------------------------------------------------

/** The challenge's proofs, seen since its trigger: no `.env` inside, and which `dbpool-lite`. */
const cleanProven = (ctx: LumenCtx) => seenWithoutEnv(ctx, C_SHA, missionStart(ctx));
const libraryProven = (ctx: LumenCtx) =>
  sawDbpool(ctx, (i) => isBuiltFrom(i, C_SHA), missionStart(ctx)) !== undefined;

/** The line deploys an image built from `d2f6b18` (whatever its tag), in the challenge. */
const deploysFixed = (line: string, ctx: LumenCtx): boolean =>
  ctx.mission === CHALLENGE5 &&
  changesApiImage(line, ctx).some((ref) => isBuiltFrom(resolveImage(ctx.world, ref), C_SHA));

/** 7, the challenge's form: deploying what nobody checked, by what is missing. */
const lookInside: LumenGuard = {
  id: 'look-inside-first',
  matches: (line, ctx) => !cleanProven(ctx) && deploysFixed(line, ctx),
  say: [lucia('¿Ya miraste qué trae adentro?')],
  notice: STOPPED,
};
const checkLibrary: LumenGuard = {
  id: 'check-library-first',
  matches: (line, ctx) => cleanProven(ctx) && !libraryProven(ctx) && deploysFixed(line, ctx),
  say: [lucia('Limpia de secretos, sí. ¿Y la librería que rompió todo?')],
  notice: STOPPED,
};

/** 7, M5.3's form: while investigating, no `up` changes the API's image. */
const investigateFirst: LumenGuard = {
  id: 'investigate-first',
  matches: (line, ctx) => ctx.mission === M53 && changesApiImage(line, ctx).length > 0,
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
    ctx.mission !== CHALLENGE5 &&
    fired(ctx, ROLLED_BACK) &&
    apiTagOf(ctx.world, API) === B_SHA &&
    fileSays(ctx, B_SHA),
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

/** A version written in `compose.yaml` instead of the hole. */
const tagInCompose: LumenReaction = {
  id: 'tag-in-compose',
  once: 'mission',
  when: (e, ctx) =>
    isSave(e, COMPOSE_PATH, 'prod') &&
    ['api', 'worker'].some((service) => {
      const image = composeValue(ctx, ['services', service, 'image']);
      return typeof image === 'string' && !image.includes('${API_TAG');
    }),
  say: [lucia('En el `compose.yaml` dejá el hueco: la versión va en el `.env`, una sola vez.')],
};

/** Compose could not find an image of `lumen-api` (a tag nobody built). */
const pullFailed = (e: LumenEvent, ctx: LumenCtx): boolean =>
  e.type === 'terminal.output' &&
  printed(e).includes('pull access denied for lumen-api') &&
  composeCall(commandBefore(ctx, current(ctx)) ?? [])?.sub === 'up';

/** M5.1 and M5.2: a tag no image has, on save or at the pull error. */
const noSuchImage: LumenReaction = {
  id: 'no-such-image',
  once: 'mission',
  when: (e, ctx) => (savedEnv(e, ctx) && !imageExists(ctx, envTag(ctx))) || pullFailed(e, ctx),
  say: [lucia('¿Existe esa imagen? Fijate en `docker images`.')],
};

/** A plain `up` that covers the API: nothing in front, nothing exported. */
const isPlainUp = (e: LumenEvent, ctx: LumenCtx): boolean => {
  if (e.type !== 'command.executed') return false;
  const call = composeCall(e.argv);
  if (call?.sub !== 'up' || !apiServicesOf(call).includes('api')) return false;
  const line = lineOf(ctx, current(ctx));
  const run = line ? composeRuns(line.line).find((r) => r.call.sub === 'up') : undefined;
  return run !== undefined && run.prefix === undefined && exportedTag(ctx) === undefined;
};

// --- M5.1 ------------------------------------------------------------------------------------------

/** The state step: the v2's log read, and the question answered (v0.19, no question). */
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

/** Marker: the v2's `ECONNREFUSED` on screen, from its logs (the question's reply and the state step read it). */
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
  holds: (ctx) => fired(ctx, ROLLED_BACK) && !fired(ctx, LOGS_STEP),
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

const logsStep: LumenReaction = {
  id: LOGS_STEP,
  holds: (ctx) => fired(ctx, LOGS_SEEN) && answered('m51-state')(ctx) && !fired(ctx, ROLLED_BACK),
  say: [
    lucia(
      'Busca la base en `127.0.0.1`, y `DB_HOST` dice `db`. Lo investigamos después: primero, volver.',
    ),
  ],
};

/** The edit's likely mistakes, until the v2 is out. */
const beforeV2 = (ctx: LumenCtx) => !fired(ctx, V2_DEPLOYED);

const editMistakes51: LumenReaction[] = [
  {
    id: 'm51-not-edited',
    when: (e, ctx) =>
      beforeV2(ctx) && isPlainUp(e, ctx) && fileSays(ctx, V1) && apiTagOf(ctx.world, API) === V1,
    say: [lucia('No cambió nada: la API sigue en la v1. ¿Qué versión pide el `.env`?')],
  },
  {
    id: 'm51-latest',
    when: (e, ctx) => beforeV2(ctx) && savedLatest(e, ctx),
    say: (ctx) => [
      lucia(
        `${envFileTag(ctx) === undefined ? 'Sin un valor ahí, Compose usa `latest`. ' : ''}\`latest\` hoy es la v1. ¿Qué tag tiene la que construiste a la mañana?`,
      ),
    ],
  },
  {
    id: 'm51-older',
    when: (e, ctx) => beforeV2(ctx) && savedEnv(e, ctx) && envTag(ctx) === '9c1d2e0',
    say: [lucia('Esa es más vieja que la que corre 😅 ¿Cuál construiste a la mañana?')],
  },
];

const backToLatest: LumenReaction = {
  id: 'back-to-latest',
  holds: (ctx) => fired(ctx, V2_DEPLOYED) && deployedWith(ctx.world, 'latest'),
  say: [
    lucia(
      'Anduvo, porque `latest` todavía apunta a la v1. Pero en `docker ps` ahora dice `latest`: ¿qué versión es esa mañana? Dejala con su commit.',
    ),
  ],
};

const tooFarBack: LumenReaction = {
  id: 'too-far-back',
  holds: (ctx) => fired(ctx, V2_DEPLOYED) && deployedWith(ctx.world, '9c1d2e0'),
  say: [lucia('Esa es la de hace dos semanas 😅 Volvé a la que andaba: `4f2a91c`.')],
};

const m51: LumenMission = {
  id: M51,
  title: 'Deploy con red',
  type: 'intervene',
  trigger: (ctx) => [
    lucia(
      `${wrote(ctx, LUCIA) ? '¡Volviste!' : '¡Buenas!'} Staging quedó vacío, así que la v2 la probamos acá. Te cuento lo que preparé ayer.`,
    ),
    lucia(
      'En el `compose.yaml`, la imagen de la API es `lumen-api:${API_TAG:-latest}`: Compose completa ese hueco con el `.env`. Poné ahí la que construiste a la mañana.',
    ),
    lucia(
      'Deployala desde `/srv/lumen`, con `--wait`: así Compose no te devuelve la terminal hasta que la API diga que está sana.',
    ),
  ],
  goal: 'Poné la v2 en el `.env`, deployala con `--wait` y fijate cómo quedó.',
  questions: [
    {
      id: 'm51-state',
      ask: [lucia('¿Qué está corriendo ahora en prod?')],
      // Asked once the deploy has ended, not with the instructions (Uri's feedback).
      askWhen: sawUnhealthy,
      gate: sawUnhealthy,
      disabledText: 'Vas a poder responder cuando sepas cómo terminó el deploy.',
      // The early-rollback branch makes it moot.
      skip: (ctx) => fired(ctx, EARLY_ROLLBACK),
      options: [
        {
          id: 'v1-back',
          text: 'La v1, Compose volvió',
          reply: [lucia('Ojalá 😅 Mirá la columna IMAGE de `lumen-api` en `docker ps`.')],
        },
        {
          id: 'nothing',
          text: 'Nada, la API se frenó',
          reply: [lucia('La API está `Up`: mirá `docker ps`. Compose solo dejó de esperar.')],
        },
        {
          id: 'v2-unhealthy',
          text: 'La v2, rota',
          correct: true,
          // Its last sentence sends the user to a log they may have seen already.
          reply: (ctx) => [
            lucia(
              `Exacto: \`--wait\` te avisa, pero no vuelve atrás. Cuando dice \`unhealthy\`, la v1 ya fue reemplazada hace rato.${fired(ctx, LOGS_SEEN) ? '' : ' Mirá rápido qué dice la API y volvemos.'}`,
            ),
          ],
        },
      ],
    },
  ],
  complete: (ctx) =>
    fired(ctx, V2_DEPLOYED) && (fired(ctx, LOGS_STEP) || fired(ctx, EARLY_ROLLBACK)),
  hints: [
    'La versión sale del `.env`. Escribila ahí, deployá desde `/srv/lumen` esperando a que esté sana, y fijate cómo termina.',
    'En `/srv/lumen`: `nano .env`, la última línea (Ctrl+O guarda, Ctrl+X sale). Después, `docker compose up -d --wait api worker`. Si falla, `docker ps` y `docker logs lumen-api --tail 20`.',
    'La última línea del `.env` queda `API_TAG=c5a09f3`. `docker compose up -d --wait api worker` recrea la API y el worker con la v2 y espera: unos 95 segundos después dice que `lumen-api` está `unhealthy` y sale con error. La v1 ya no está: `docker ps` muestra `lumen-api:c5a09f3 … (unhealthy)`. Respuesta: «La v2, rota». Después, `docker logs lumen-api --tail 20`: `connect ECONNREFUSED 127.0.0.1:3306`, o sea, busca la base adentro de su propio contenedor.',
  ],
  reactions: [
    deployStarts,
    withoutWait,
    restartToFix,
    ...editMistakes51,
    noSuchImage,
    savedNotApplied({
      id: 'saved-not-applied',
      ready: (ctx) => fileSays(ctx, B_SHA),
      applied: (ctx) => apiTagOf(ctx.world, API) === B_SHA,
    }),
    // Going back before the logs, but not to the v1: Lucía says where to.
    backToLatest,
    tooFarBack,
    logsSeen,
    logsStep,
    earlyRollback,
  ],
  closing: [],
  manual: ['compose-wait'],
};

// --- M5.2 ------------------------------------------------------------------------------------------

/** Caro's thanks, in «Tickets», where she asked. */
const caroThanks: LumenReaction = {
  id: 'm52-caro-thanks',
  holds: (ctx) => fired(ctx, ROLLED_BACK) && ctx.fired.some((k) => k.endsWith(':catalog-failing')),
  say: [caro('¡Ya se ven los productos! Gracias 🙏')],
};

const MAKE_IT_STICK = 'm52-make-it-stick';

/** The v1 is back and the file still says something else: the ask for the edit. */
const makeItStick: LumenReaction = {
  id: MAKE_IT_STICK,
  holds: (ctx) => fired(ctx, ROLLED_BACK) && deployedWith(ctx.world, V1) && !fileSays(ctx, V1),
  say: [lucia('Volvió 😮‍💨 Pero si mañana alguien hace `up -d`, ¿qué levanta? Que quede en la v1.')],
};

/** The edit's likely mistakes, with the v1 back in production. */
const editMistakes52: LumenReaction[] = [
  {
    id: 'm52-by-chance',
    when: (e, ctx) => deployedWith(ctx.world, V1) && savedLatest(e, ctx),
    say: [lucia('Hoy anda de casualidad: usa `latest`. ¿Y cuando `latest` se mueva?')],
  },
  {
    id: 'm52-another-tag',
    when: (e, ctx) => {
      if (!deployedWith(ctx.world, V1) || !savedEnv(e, ctx)) return false;
      const tag = envTag(ctx);
      return tag !== V1 && tag !== 'latest' && imageExists(ctx, tag);
    },
    say: [lucia('Lo que corre es otra. ¿A cuál volvimos?')],
  },
];

/** An `up` in M5.2 before the rollback, with nothing in front: it deploys what `.env` says. */
const plainUpRollback: LumenReaction = {
  id: 'plain-up-rollback',
  when: (e, ctx) => !fired(ctx, ROLLED_BACK) && fileSays(ctx, B_SHA) && isPlainUp(e, ctx),
  say: [
    lucia(
      'Compose hizo lo que dice el `.env`, y el `.env` dice la v2. Para volver, la variable tiene que decir otra cosa: adelante del comando, o en el archivo.',
    ),
  ],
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

/** M5.2's closing, by how the user got there; then M5.3 on the next command or 10 s (D238). */
const closeM52 = closingThenWait(
  'm52',
  (ctx) => fired(ctx, ROLLED_BACK) && deployedWith(ctx.world, V1) && fileSays(ctx, V1),
  (ctx) => {
    if (fired(ctx, MAKE_IT_STICK)) {
      return [
        lucia('Ahora sí: el archivo y lo que corre dicen lo mismo. Eso es un rollback terminado.'),
      ];
    }
    // An override deploy: the file said the v1 all along.
    if (!fired(ctx, FILE_SAID_V2)) {
      return [
        lucia(
          'Volvió 😮‍💨 Y el `.env` nunca dejó de decir la v1: el próximo `up -d` levanta lo mismo.',
        ),
      ];
    }
    return [
      lucia(
        `Volvió 😮‍💨 El archivo y lo que corre dicen lo mismo.${usedOverride(ctx) ? '' : ' Si un día no podés tocar el archivo, la variable adelante del comando sirve por una vez.'}`,
      ),
    ];
  },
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
            !fileSays(ctx, V1)
              ? 'Lo más rápido: poné la variable adelante del comando, en la misma línea. Le gana al `.env`, solo por esa vez: `VARIABLE=valor comando`.'
              : fired(ctx, FILE_SAID_V2)
                ? ALREADY_EDITED
                : 'El `.env` todavía dice la v1: la v2 la pusiste solo en el comando. ¿Qué levanta el deploy de siempre, sin nada adelante?',
          ),
        ],
  goal: 'Volvé la API a la `4f2a91c` y asegurate de que el próximo `up -d` no traiga la v2 de vuelta.',
  complete: closeM52.complete,
  hints: [
    'La versión sale de `API_TAG`. Para volver, Compose tiene que armar el nombre con el tag anterior. Y después pensá: ¿quién más va a leer el `.env`?',
    'En `/srv/lumen`: `API_TAG=4f2a91c docker compose up -d --wait api worker` (la variable vale solo para ese comando). Después, `docker compose config --images` sin nada adelante te muestra qué armaría el próximo `up -d`: lo que diga se cambia con `nano .env`.',
    '`API_TAG=4f2a91c docker compose up -d --wait api worker` recrea la API y el worker con la v1 y la tienda vuelve. Pero el `.env` sigue diciendo `c5a09f3`: `docker compose config --images` sin override muestra `lumen-api:c5a09f3`, y el próximo `up -d` deployaría la v2 rota. Para que quede, la última línea del `.env` tiene que decir `API_TAG=4f2a91c`; después, `docker compose config --images` muestra `4f2a91c`.',
  ],
  reactions: [
    caroThanks,
    makeItStick,
    ...editMistakes52,
    noSuchImage,
    savedNotApplied({
      id: 'saved-not-applied',
      // Written before Lucía asked, it still has to be applied.
      from: 0,
      ready: (ctx) => fileSays(ctx, V1),
      applied: (ctx) => apiTagOf(ctx.world, API) === V1,
    }),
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
      '¡Ahhh! La 2.4.0 salió ayer y le cambió el nombre a una opción: `host` ahora es `hostname` 🤦 Nuestro código le pasa `host`, así que lo ignora y se conecta a su valor por defecto, `127.0.0.1`.',
    ),
    nico('En mi notebook tengo la 2.3.1, la que dice el `package-lock.json`: por eso ahí anda.'),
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

/** The clone's Dockerfile read in this act (the editor counts), with a line of the build stage on screen. */
const readBuildStage = (ctx: LumenCtx) =>
  readCloneFile(ctx, 'Dockerfile', (t) =>
    /RUN npm (install|ci)|COPY package\.json|AS build/.test(t),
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

/** The question, on the user's next command after Nico's lines or 10 s after them (D238). */
const afterVersions = nextCommandOr45s(
  'm53-versions-said',
  (ctx) => fired(ctx, VERSIONS_STEP),
  10_000,
);

const DOCKERFILE_STEP = 'm53-dockerfile';
const whyAnswered = answered('m53-why-v1');

/** The state step (v0.19): the answer given and the Dockerfile read, Nico names the lockfile. */
const dockerfileStep: LumenReaction = {
  id: DOCKERFILE_STEP,
  holds: (ctx) => whyAnswered(ctx) && readBuildStage(ctx),
  // Nico pushes `d2f6b18`.
  effects: ['git.push-d2f6b18'],
  say: [
    nico(
      'No copio el `package-lock.json`, que anota la versión exacta 🤦 Lo copio y cambio a `npm ci`, que instala justo lo que dice ahí. Ya lo subo.',
    ),
  ],
};

const dockerfileUnread: LumenReaction = {
  id: 'm53-dockerfile-unread',
  holds: (ctx) => whyAnswered(ctx) && !readBuildStage(ctx),
  for: 60_000,
  say: [
    lucia(
      'El Dockerfile está en el clon, en la carpeta de la API. ¿Qué copia justo antes del `npm install`?',
    ),
  ],
};

/** M5.3's closing 4 s after Nico's line, then the challenge on the next command or 10 s (D238). */
const IRONY_DUE = 'm53-irony-due';
const closeM53 = closingThenWait(
  'm53',
  (ctx) => fired(ctx, IRONY_DUE),
  (ctx) => [
    lucia(
      v2BuiltWithoutCache(ctx)
        ? 'Y fijate qué ironía: la imagen con el `.env`, si salía de la caché, tenía la versión buena 😅'
        : 'Y fijate qué ironía: la imagen con el `.env` tenía la versión buena, porque salió de la caché 😅',
    ),
  ],
  10_000,
);
const ironyDue: LumenReaction = {
  id: IRONY_DUE,
  holds: (ctx) => fired(ctx, DOCKERFILE_STEP),
  for: TYPING,
  say: [],
};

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
      ask: [lucia('¿De dónde sacó la v1 la 2.3.1?')],
      askWhen: afterVersions.done,
      gate: (ctx) => ranHistory(ctx, isV1),
      disabledText: 'Vas a poder responder cuando hayas mirado las capas de la v1.',
      options: [
        {
          id: 'cache',
          text: 'De la caché de build',
          correct: true,
          reply: (ctx) => [
            lucia(
              'Eso: esa capa es de hace tres semanas. Docker reusa un paso mientras ese paso y todo lo de arriba sean iguales.',
            ),
            lucia(
              `El cambio de Nico rompió esa cadena, y el \`npm install\` trajo lo último que había. ¿Quién tenía que fijar la versión?${readBuildStage(ctx) ? '' : ' Mirá qué copia su Dockerfile antes de instalar.'}`,
            ),
          ],
        },
        {
          id: 'lockfile',
          text: 'Del `package-lock.json`',
          reply: [lucia('¿El Dockerfile de la v1 lo copiaba?')],
        },
        {
          id: 'npm-friday',
          text: 'De npm, el viernes',
          reply: [lucia('La imagen es del viernes. ¿Y la capa del `npm install`?')],
        },
      ],
    },
  ],
  complete: closeM53.complete,
  hints: [
    'Mismo código y misma variable: lo distinto está en la librería que arma la conexión. ¿Qué versión de `dbpool-lite` hay adentro de cada imagen?',
    'Qué versión de cada librería quedó adentro: `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` (y lo mismo con `4f2a91c`). Y `docker history` de las dos: en la v1, la fila del `npm install`; en la v2 no está (fue en la primera etapa): mirá cuándo se creó la del `COPY` de `node_modules`. Al final, `cat /srv/build/lumen/api/Dockerfile`.',
    'La v2 tiene `dbpool-lite` 2.4.0 y la v1 la 2.3.1. El `package.json` pide `^2.3.0` (cualquier 2.x desde la 2.3.0) y el lockfile fija la 2.3.1, pero el Dockerfile no copia el lockfile antes del `npm install` (`cat Dockerfile`). En la v1, esa capa es de hace tres semanas (`docker history`): salía de la caché. En la etapa de build de Nico ya no está el `apk add`, así que nada de arriba coincidió con la caché y el install corrió de nuevo, con la 2.4.0 que salió ayer. Respuesta: «De la caché de build».',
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
    ...afterVersions.reactions,
    dockerfileStep,
    dockerfileUnread,
    ironyDue,
    ...closeM53.reactions,
  ],
  closing: [],
  manual: ['build-cache-lockfile'],
};

// --- Challenge ---------------------------------------------------------------------------------------

const apiHealthy = (world: DockerWorld) =>
  world.containers.find((c) => c.name === API)?.state.health === 'healthy';

/** The two ways to name the fixed v2: the short SHA, or the full one (Act 4 accepts it). */
const FIXED_TAGS = [C_SHA, fullSha(C_SHA)];
const fixedDeployed = (ctx: LumenCtx) => FIXED_TAGS.some((t) => deployedWith(ctx.world, t));
const fileSaysFixed = (ctx: LumenCtx) => FIXED_TAGS.some((t) => fileSays(ctx, t));
const v2Live = (ctx: LumenCtx) => fixedDeployed(ctx) && apiHealthy(ctx.world);

/** A purchase from the Browser got 201 after the current `lumen-api` was created. */
const boughtAfterDeploy = (ctx: LumenCtx) =>
  ctx.events.slice(lastApiCreation(ctx)).some((e) => isStorePurchase(e, 201));

const PROVEN = 'ch5-proven';
const CARO_ASKS = 'ch5-caro-asks';
const BOUGHT = 'ch5-bought';

/** The challenge's steps, each by state (v0.19, no questions). */
const challengeSteps: LumenReaction[] = [
  {
    id: PROVEN,
    holds: (ctx) => cleanProven(ctx) && libraryProven(ctx),
    say: [lucia('Limpia, y con la librería del lockfile 👌 Dale.')],
  },
  {
    id: CARO_ASKS,
    holds: (ctx) => v2Live(ctx) && !boughtAfterDeploy(ctx) && !fired(ctx, BOUGHT),
    say: [caro('Me dijo Lucía que salió la v2 🎉 ¿Ya se puede comprar?')],
  },
  {
    id: BOUGHT,
    holds: (ctx) => v2Live(ctx) && boughtAfterDeploy(ctx),
    // Lucía answers Caro in «Tickets», in her terms (D196).
    say: (ctx) => [
      inTickets(
        lucia(
          fired(ctx, CARO_ASKS)
            ? 'Sí, Caro: lo probamos recién con una compra.'
            : 'Caro, salió la v2: ya se puede comprar, lo probamos recién.',
        ),
      ),
      caro('¡Ya anda! Le aviso a Ventas 🙌'),
    ],
  },
];

const challengeSlips: LumenReaction[] = [
  {
    id: 'ch5-not-built',
    when: pullFailed,
    say: [lucia('¿Ya la construiste?')],
  },
  {
    id: 'ch5-latest',
    when: savedLatest,
    say: [lucia('`latest` hoy es la v1 😅')],
  },
  {
    id: 'ch5-only-override',
    holds: (ctx) => fixedDeployed(ctx) && !fileSaysFixed(ctx),
    for: 20_000,
    say: [
      lucia('La v2 corre, pero solo porque lo dijo el comando. ¿Qué levanta el próximo `up -d`?'),
    ],
  },
  savedNotApplied({
    id: 'saved-not-applied',
    // With the proofs missing, the guard answers a deploy: nothing to hurry.
    ready: (ctx) => fileSaysFixed(ctx) && fired(ctx, PROVEN),
    applied: fixedDeployed,
  }),
];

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
  trigger: [
    lucia('Nico ya subió el arreglo. Deployá la v2 vos, de punta a punta, sin ayudita 😉'),
    lucia('Antes de deployarla, comprobá que no tenga ninguno de los dos problemas de hoy.'),
  ],
  goal: 'Deployá la v2 arreglada. Sin sorpresas.',
  complete: (ctx) => fired(ctx, PROVEN) && fired(ctx, BOUGHT) && v2Live(ctx) && fileSaysFixed(ctx),
  // One conceptual hint per stage.
  hints: [
    (ctx) =>
      !fired(ctx, PROVEN)
        ? 'Los dos problemas de hoy: algo que no tenía que entrar, y una librería que no era la del lockfile. Mirá adentro de la imagen nueva.'
        : !v2Live(ctx) || fired(ctx, BOUGHT)
          ? 'La versión se cambia en un solo lugar, y el deploy espera a que quede sana.'
          : 'Caro no pregunta por contenedores: pregunta si un cliente puede comprar. Probalo como un cliente, en el Navegador.',
  ],
  hintStage: (ctx) => (!fired(ctx, PROVEN) ? '0' : !v2Live(ctx) || fired(ctx, BOUGHT) ? '1' : '2'),
  reactions: [
    builtWithoutPulling('built-without-pulling-5', B_SHA, '¿Trajiste el arreglo de Nico?'),
    taggedElse('fix-another-tag-5', C_SHA),
    lookedWithoutDotfiles('fix-dotfiles-hidden-5', C_SHA),
    ...challengeSteps,
    ...challengeSlips,
    unhealthyAgain,
    workerElsewhereShort,
  ],
  closing: [lucia('Ahora sí 👌 La v2 en producción, con nombre y apellido: `d2f6b18`.')],
};

// --- Act close: the Wiki update ------------------------------------------------------------------------

const opensWiki = (e: LumenEvent): boolean =>
  (e.type === 'browser.visit' || e.type === 'wiki.read') && e.url.startsWith(LUMEN.sites.wiki);

/** The act's last lines: on the next command, on opening the Wiki, or 10 s after the lines. */
const afterWiki = nextCommandOr45s('m5-wiki', () => true, 10_000);

const wikiClose: LumenMission = {
  id: WIKI5,
  title: 'La wiki',
  type: 'tour',
  // W5 to W8, applied at her first message; nothing is asked (v0.19).
  effects: ['wiki.w5', 'wiki.w6', 'wiki.w7', 'wiki.w8'],
  trigger: [
    lucia('El deploy y el rollback ya están en la wiki, como los hiciste hoy.'),
    lucia('Y corregí una que estaba mal: lo de `latest` lo había escrito yo 🙈'),
  ],
  goal: 'Lucía actualizó la wiki con lo de hoy.',
  complete: (ctx) => afterWiki.done(ctx) || ctx.missionEvents.some(opensWiki),
  hints: [],
  reactions: afterWiki.reactions,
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
    'Este acto asume lo del Acto 4: que la imagen de la API se construye en `/srv/build/lumen/api` con `docker build -t lumen-api:<commit> .`, que el tag es el commit y `latest` no es una versión, que `docker history` muestra las capas y `docker run --rm <imagen> <comando>` deja mirar adentro, y que la imagen `c5a09f3` (el arreglo de Nico: `.dockerignore` y multi-stage) ya está construida y revisada. Y, de antes: que un cambio en el `.env` o el `compose.yaml` se escribe con `nano` y se aplica con `docker compose up -d` desde `/srv/lumen`, y qué es un healthcheck.',
  // Every entry up to Act 4 is available from the start of Act 5.
  manual: MANUAL.filter((e) => e.act <= 4).map((e) => e.id),
  mapStart: ['all', 'env-file', 'resources', 'images', 'act5'],
  mapReveal: ['deploy'],
  // Markers first: the reactions after them read what they mark.
  reactions: [
    fileSaidV2,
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
    tagInCompose,
  ],
  // Guards 1 to 6 (6 always: the leaky image is the morning's), guard 7's two forms, guard 8.
  guards: [...commonGuards(() => true), lookInside, checkLibrary, investigateFirst, theEvidence],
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
