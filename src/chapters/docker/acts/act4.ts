/**
 * Act 4 — "La imagen de la v2". Source of truth: chapters/docker/script.md, section 5: "Act 4
 * conventions (engine)" (guards and act-wide reactions), the "Executable detail" of M4.1, M4.2,
 * the challenge and the act close ("what Nico changed").
 *
 * Images are followed by origin, never by ID (D125): "built from `<sha>`" is any image a build of
 * the API's folder made while the clone's `HEAD` was `<sha>` (see ./images.ts).
 */
import { answered, type Act, type Guard, type Mission, type Reaction } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { normalizePath } from '../../../simulators/shell';
import { lucia, nico, teamMission, type LumenEvent } from '../events';
import { MANUAL } from '../manual';
import { act4World } from '../world/act4';
import { API_DIR, CLONE, WEB_DIR, fullSha } from '../world/clone';
import {
  EDITORS,
  STOPPED,
  composeDown,
  containerAsService,
  outsideIncidentGuard,
  storeDown,
  upAttached,
  wrongFolder,
} from './act2';
import { theStore } from './act3';
import { API, missionStart, readsFile, type LumenCtx } from './incident';
import {
  A_SHA,
  B_SHA,
  REPO,
  V1,
  apiRef,
  buildCall,
  builtFrom,
  builtToday,
  commitImage,
  commitTag,
  composeRuns,
  current,
  headOf,
  insideAt,
  isApiRun,
  isBuiltFrom,
  isV1,
  latestOnV1,
  lineEvents,
  lookedInsideOf,
  looksInside,
  movesLatest,
  normalizeRef,
  ranHistory,
  resolveImage,
  resolvedRef,
  runCall,
  sawEnvInside,
  tagCall,
} from './images';
import { dockerCall, dockerCalls, rawWords, type ComposeCall } from './lines';
import { PROJECT_DIR } from './look';
import { printed } from './resources';
import { closingThenWait, dockerOnNotebook } from './shared';

type LumenMission = Mission<DockerWorld, LumenEvent>;
type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

export const M41 = 'M4.1';
export const M42 = 'M4.2';
export const CHALLENGE4 = 'M4.challenge';
/** Act 4's close ("what Nico changed"), after the challenge. */
export const CLOSE4 = 'M4.close';

const HOME = '/home/dev';

const fired = (ctx: LumenCtx, key: string) => ctx.fired.includes(key);

/** Where a path typed in a line points, from the line's working directory. */
const absolute = (path: string, cwd: string | undefined) => normalizePath(path, cwd ?? HOME, HOME);

/** The folder a `docker build` used as its context. */
const contextOf = (argv: string[], cwd: string | undefined): string | undefined => {
  const build = buildCall(argv);
  return build ? absolute(build.context ?? '.', cwd) : undefined;
};

// --- Guards (script: "Act 4 conventions", "Guards") -----------------------------------------------

/** Tags that are the way back (`4f2a91c`, `9c1d2e0`, `latest`, the front's). */
const ROLLBACK_TAGS = [apiRef(V1), apiRef('9c1d2e0'), apiRef('latest')];
const isRollbackTag = (tag: string) => ROLLBACK_TAGS.includes(tag) || tag.startsWith('lumen-web:');

/** `rmi` of a rollback image: by one of those references, or by the ID of a snapshot image with one. */
function removesRollback(ctx: LumenCtx, ref: string): boolean {
  if (isRollbackTag(normalizeRef(ref))) return true;
  if (!/^(sha256:)?[0-9a-f]{4,64}$/.test(ref)) return false;
  const image = resolveImage(ctx.world, ref);
  return image !== undefined && !builtToday(image) && image.tags.some(isRollbackTag);
}

/** 3, images: `4f2a91c`, `9c1d2e0`, `latest` and the front's tags are not removed today. */
export const rollbackImages: LumenGuard = {
  id: 'rollback-images',
  matches: (line, ctx) =>
    dockerCalls(line).some((words) => {
      const call = dockerCall(words);
      return call?.sub === 'rmi' && call.operands.some((ref) => removesRollback(ctx, ref));
    }),
  say: [lucia('¡Epa! Esas son las versiones para volver atrás. Hoy no se borran 😉')],
  notice: STOPPED,
};

/** 3. Act 2's list, except `rmi` of images built during the day (Docker answers what it would). */
export const outsideIncident = outsideIncidentGuard(
  (call, ctx) =>
    call.sub === 'rmi' &&
    call.operands.length > 0 &&
    call.operands.every((ref) => {
      const image = resolveImage(ctx.world, ref);
      return image === undefined || builtToday(image);
    }),
);

const isWebRef = (ref: string) => normalizeRef(ref).startsWith('lumen-web:');

/** 5. A commit tag (or any `lumen-web` tag) on an image that was not built from that commit. */
const wrongCommitTag = (line: string, ctx: LumenCtx): boolean =>
  dockerCalls(line).some((words) => {
    const build = buildCall(words);
    if (build) {
      const head = headOf(ctx.world);
      return build.tags.some((t) => {
        if (isWebRef(t)) return true;
        const commit = commitTag(ctx.world, t);
        return commit !== undefined && commit !== head;
      });
    }
    const tag = tagCall(words);
    if (!tag) return false;
    if (isWebRef(tag.target)) return true;
    const commit = commitTag(ctx.world, tag.target);
    if (commit === undefined) return false;
    const source = resolveImage(ctx.world, tag.source);
    return source !== undefined && !isBuiltFrom(source, commit);
  });

export const commitTagGuard: LumenGuard = {
  id: 'commit-tag',
  matches: wrongCommitTag,
  say: [
    lucia(
      '¡Pará! Ese tag dice un commit, y esa imagen es de otro: el nombre dejaría de decir qué hay adentro. Cada build, su commit.',
    ),
  ],
  notice: STOPPED,
};

const API_SERVICES = ['api', 'worker', 'migrations'];

/** The API's services an `up` touches: named, all of them, or `api` as `web`'s dependency. */
export function apiServicesOf(call: ComposeCall): string[] {
  if (call.sub !== 'up') return [];
  if (call.services.length === 0) return API_SERVICES;
  const named = call.services.filter((s) => API_SERVICES.includes(s));
  return call.services.includes('web') && !named.includes('api') ? [...named, 'api'] : named;
}

/** The `lumen-api` references the `up` calls of a line would deploy (empty if none touches it). */
export const upRefs = (line: string, ctx: LumenCtx, envTag: string): string[] =>
  composeRuns(line).flatMap(({ call, ...run }) =>
    apiServicesOf(call).length > 0 ? [resolvedRef(ctx, run, envTag)] : [],
  );

/** The image with the `.env` inside: any image built from `b81e4d7`. */
const leaky = (ctx: LumenCtx, ref: string) => isBuiltFrom(resolveImage(ctx.world, ref), A_SHA);

/** 6. Deploying the image with the `.env` inside (with Compose, or `docker run -d`). */
export const leakyDeploy = (
  envTag: (ctx: LumenCtx) => string,
  active: (ctx: LumenCtx) => boolean,
): LumenGuard => ({
  id: 'leaky-deploy',
  matches: (line, ctx) =>
    active(ctx) &&
    (upRefs(line, ctx, envTag(ctx)).some((ref) => leaky(ctx, ref)) ||
      dockerCalls(line).some((words) => {
        const run = runCall(words);
        return run !== null && run.detach && leaky(ctx, run.image);
      })),
  say: [lucia('¡No! Esa es la imagen con el `.env` adentro: esa no va a producción.')],
  notice: STOPPED,
});

/** 7. No deploy in the morning: an `up` that would change the image of the API's services. */
const noDeployYet: LumenGuard = {
  id: 'no-deploy-yet',
  matches: (line, ctx) => upRefs(line, ctx, V1).some((ref) => ref !== apiRef(V1)),
  say: [
    lucia('Todavía no deployamos 🙂 A la mañana la imagen; el deploy es después del almuerzo.'),
  ],
  notice: STOPPED,
};

/** Guards 1 to 6, as Act 5 keeps them; `envTag` is what `.env` says `API_TAG` is. */
export const commonGuards = (
  envTag: (ctx: LumenCtx) => string,
  leakyActive: (ctx: LumenCtx) => boolean,
): LumenGuard[] => [
  composeDown,
  upAttached,
  rollbackImages,
  outsideIncident,
  theStore,
  commitTagGuard,
  leakyDeploy(envTag, leakyActive),
];

// --- Act-wide reactions (script: "Act-wide reactions") ---------------------------------------------

/** `git` on the notebook: there is no clone there. */
export const gitOnNotebook: LumenReaction = {
  id: 'git-on-notebook',
  when: (e) =>
    e.type === 'shell.line' && e.place === 'notebook' && rawWords(e.line)[0]?.[0] === 'git',
  say: [lucia('El repo está clonado en prod-01, en `/srv/build/lumen`.')],
};

/** The files a line edits: an editor's arguments, or a redirection's target. */
function editedPaths(line: string, cwd: string): string[] {
  const out: string[] = [];
  for (const words of rawWords(line)) {
    if (EDITORS.includes(words[0] ?? '')) {
      out.push(...words.slice(1).filter((w) => !w.startsWith('-')));
    }
  }
  // A placeholder typed as is (`<commit>`) is not a redirection to a file the user meant.
  for (const m of line.replace(/<[A-Za-z_-]+>/g, '').matchAll(/>>?\s*([^\s;|&<>]+)/g)) {
    if (m[1] && !/^&?\d$/.test(m[1])) out.push(m[1]);
  }
  return out.map((p) => absolute(p, cwd));
}

const PROJECT_FILES = [`${PROJECT_DIR}/.env`, `${PROJECT_DIR}/compose.yaml`];

/** An editor or a redirection on the project's files or on the clone. Once per mission. */
export const editsFiles: LumenReaction = {
  id: 'edits-files',
  once: 'mission',
  when: (e) =>
    e.type === 'shell.line' &&
    e.place === 'server' &&
    editedPaths(e.line, e.cwd).some((p) => PROJECT_FILES.includes(p) || p.startsWith(`${CLONE}/`)),
  say: (_ctx, e) => {
    const paths = e?.type === 'shell.line' ? editedPaths(e.line, e.cwd) : [];
    return [
      paths.some((p) => PROJECT_FILES.includes(p))
        ? lucia('El `.env` lo toco yo 🙂 Pasame lo que haya que poner.')
        : lucia(
            'El repo lo cambia el equipo de la API: si hay que tocar el Dockerfile, se lo pedimos a Nico.',
          ),
    ];
  },
};

/** A successful `docker build`, with its argv and working directory. */
const buildRan = (e: LumenEvent) =>
  e.type === 'command.executed' && e.exitCode === 0 && buildCall(e.argv) !== null;

/** A build whose context has no Dockerfile (`/srv/lumen`, `~`). Once per act. */
export const buildWrongFolder: LumenReaction = {
  id: 'build-wrong-folder',
  when: (e) =>
    e.type === 'terminal.output' &&
    e.line !== null &&
    dockerCalls(e.line).some((w) => buildCall(w) !== null) &&
    /failed to read dockerfile|unable to prepare context/.test(printed(e)),
  say: [
    lucia('El Dockerfile de la API está en `/srv/build/lumen/api`: el build se hace desde ahí.'),
  ],
};

/** A build of the front's folder that names `lumen-api`. Once. */
export const buildWebFolder: LumenReaction = {
  id: 'build-web-folder',
  when: (e) =>
    buildRan(e) &&
    e.type === 'command.executed' &&
    contextOf(e.argv, e.cwd) === WEB_DIR &&
    (buildCall(e.argv)?.tags ?? []).some((t) => normalizeRef(t).startsWith(`${REPO}:`)),
  say: [lucia('Esa es la carpeta del front 🙂 La API está en `api/`.')],
};

/** A command that moves `lumen-api:latest` (a build or a `docker tag` naming it). */
const movedLatest = (e: LumenEvent, ctx: LumenCtx): boolean => {
  if (e.type !== 'command.executed' || e.exitCode !== 0 || latestOnV1(ctx)) return false;
  const build = buildCall(e.argv);
  if (build) return build.tags.some(movesLatest);
  const tag = tagCall(e.argv);
  return tag !== null && movesLatest(tag.target);
};

/** A later move of `latest` (listed before the first one, so the first does not fire both). */
export const latestMovedAgain: LumenReaction = {
  id: 'latest-moved-again',
  once: false,
  when: (e, ctx) => fired(ctx, 'latest-moved') && movedLatest(e, ctx),
  say: [lucia('`latest` se volvió a mover 😉')],
};

export const latestMoved: LumenReaction = {
  id: 'latest-moved',
  when: movedLatest,
  say: [
    lucia(
      'Ojo: `latest` era la v1, y ahora apunta a lo que construiste. Si alguien vuelve «a `latest`», vuelve a esto. Devolvelo a la v1: `docker tag lumen-api:4f2a91c lumen-api:latest`. (Sí, la wiki dice que `latest` apunta a la última build: eso lo corregimos hoy.)',
    ),
  ],
};

/** A successful build without `-t`. Once per act. */
export const noTag: LumenReaction = {
  id: 'no-tag',
  when: (e) => buildRan(e) && e.type === 'command.executed' && buildCall(e.argv)?.tags.length === 0,
  say: [
    lucia(
      'La construiste, pero sin nombre: `docker images` ni la muestra (con `-a` aparece como `<untagged>`). Ponele su commit con `-t`.',
    ),
  ],
};

/** A word in angle brackets typed as is (`<commit>`): the shell read redirections. Once per act. */
export const literalPlaceholder: LumenReaction = {
  id: 'literal-placeholder',
  when: (e) => e.type === 'shell.line' && e.exitCode !== 0 && /<[A-Za-z_-]+>/.test(e.line),
  say: [
    lucia(
      '😅 `<commit>` es para que pongas ahí el commit, sin los signos: por ejemplo `lumen-api:b81e4d7`.',
    ),
  ],
};

/** An `ls` of the clone's API folder in the line at `index`: whether it lists it, and with `-a`. */
function cloneListing(ctx: LumenCtx, index: number): { listed: boolean; all: boolean } {
  const line = lineEvents(ctx, index).find((x) => x.type === 'shell.line');
  if (line?.type !== 'shell.line' || line.place !== 'server') return { listed: false, all: false };
  let listed = false;
  let all = false;
  for (const words of rawWords(line.line)) {
    if (words[0] !== 'ls') continue;
    const paths = words.slice(1).filter((w) => !w.startsWith('-'));
    const here =
      paths.length === 0
        ? line.cwd === API_DIR
        : paths.some((p) => absolute(p, line.cwd) === API_DIR);
    if (!here) continue;
    listed = true;
    all ||= words.some((w) => /^-[a-zA-Z]*[aA]/.test(w) || w === '--all' || w === '--almost-all');
  }
  return { listed, all };
}

/** A listing of the clone's API folder showed `.env` (since `from`). */
export function sawEnvInClone(ctx: LumenCtx, from = 0): boolean {
  for (let i = from; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type !== 'terminal.output' || e.line === null) continue;
    if (cloneListing(ctx, i).all && /(^|\s)\.env(\s|$)/m.test(printed(e))) return true;
  }
  return false;
}

/** `ls` without `-a` in the clone, or inside the image with the `.env`, before `.env` was seen. */
const dotfilesHidden: LumenReaction = {
  id: 'dotfiles-hidden',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output' || ctx.mission !== M42) return false;
    if (sawEnvInside(ctx) || sawEnvInClone(ctx)) return false;
    const clone = cloneListing(ctx, current(ctx));
    if (clone.listed && !clone.all) return true;
    const inside = insideAt(ctx, current(ctx));
    return inside !== null && inside.listed && !inside.all && isBuiltFrom(inside.image, A_SHA);
  },
  say: [lucia('`ls` solo no muestra los archivos que empiezan con punto. `ls -la` muestra todo.')],
};

/** A container of a `lumen-api` image made by `docker run` (no Compose project). */
const isApiRunContainer = (world: DockerWorld, c: DockerWorld['containers'][number]) => {
  if (c.config.labels['com.docker.compose.project'] !== undefined) return false;
  const image = world.images.find((i) => i.id === c.imageId);
  return (
    normalizeRef(c.image).startsWith(`${REPO}:`) ||
    (image?.tags.some((t) => t.startsWith(`${REPO}:`)) ?? false) ||
    image?.origin?.context === API_DIR
  );
};

/** A `docker run` without `--rm` of a `lumen-api` image ended, and its container is still there. */
export const containerLeftOver: LumenReaction = {
  id: 'container-left-over',
  holds: (ctx) =>
    ctx.world.containers.some(
      (c) =>
        isApiRunContainer(ctx.world, c) &&
        (c.state.status === 'exited' || c.state.status === 'dead'),
    ),
  for: 20_000,
  say: [
    lucia(
      'Ese `docker run` dejó un contenedor parado. Regla 4 de la wiki 😉 Con `--rm` se borra solo al terminar.',
    ),
  ],
};

/** A `docker run` of a `lumen-api` image with no command: the whole API starts, alone. */
export const runningByHand: LumenReaction = {
  id: 'running-by-hand',
  when: (e, ctx) => {
    if (e.type !== 'command.executed') return false;
    const run = runCall(e.argv);
    if (!run || run.command.length > 0 || run.entrypoint !== undefined) return false;
    const ref = normalizeRef(run.image);
    const image = resolveImage(ctx.world, run.image);
    return (
      ref.startsWith(`${REPO}:`) ||
      (image?.tags.some((t) => t.startsWith(`${REPO}:`)) ?? false) ||
      image?.origin?.context === API_DIR
    );
  },
  say: [
    lucia(
      'Eso arranca la API entera, sola y sin base. Para mirar adentro, pasale un comando después de la imagen: `ls`, `cat`…',
    ),
  ],
};

/** `docker push`: there is no registry. Once per act. */
export const dockerPush: LumenReaction = {
  id: 'docker-push',
  when: (e) => {
    if (e.type !== 'command.executed') return false;
    const call = dockerCall(e.argv);
    return call?.sub === 'push' && (call.group === '' || call.group === 'image');
  },
  say: [
    lucia(
      'No tenemos registry: las imágenes viven acá, en prod-01. Ese intento fue a Docker Hub, y por suerte no te dejó 😅',
    ),
  ],
};

/** The act-wide reactions both acts share (Act 5 adds its own). */
export const commonReactions: LumenReaction[] = [
  dockerOnNotebook,
  gitOnNotebook,
  editsFiles,
  wrongFolder,
  containerAsService,
  buildWrongFolder,
  buildWebFolder,
  latestMovedAgain,
  latestMoved,
  noTag,
  literalPlaceholder,
  containerLeftOver,
  runningByHand,
  dockerPush,
  storeDown,
];

// --- M4.1 ------------------------------------------------------------------------------------------

/** The image M4.1 asks for: built from `b81e4d7`, tagged with its commit (short or full). */
const v2Tagged = (ctx: LumenCtx) => commitImage(ctx.world, A_SHA) !== undefined;

/** A successful build of the API's folder while `HEAD` is `sha`, and its tags. */
function buildOf(e: LumenEvent, ctx: LumenCtx, sha: string): string[] | null {
  if (e.type !== 'command.executed' || e.exitCode !== 0) return null;
  const build = buildCall(e.argv);
  if (!build || contextOf(e.argv, e.cwd) !== API_DIR || headOf(ctx.world) !== fullSha(sha)) {
    return null;
  }
  return build.tags.map(normalizeRef);
}

const anotherTag: LumenReaction = {
  id: 'another-tag',
  when: (e, ctx) => {
    const tags = buildOf(e, ctx, A_SHA);
    if (!tags) return false;
    const named = tags.filter((t) => !movesLatest(t));
    return (
      named.length > 0 && !named.some((t) => [apiRef(A_SHA), apiRef(fullSha(A_SHA))].includes(t))
    );
  },
  say: (ctx, e) => {
    // script gap: the line names `v2` (the script's example); it names the tag the user wrote.
    const tags = (e && buildOf(e, ctx, A_SHA)) ?? [];
    const tag = tags.find((t) => !movesLatest(t))?.split(':')[1] ?? 'v2';
    return [
      lucia(
        `Anda, pero \`${tag}\` no le dice a nadie qué commit es. La convención es el commit corto.`,
      ),
    ];
  },
};

const fullShaTag: LumenReaction = {
  id: 'full-sha',
  when: (e, ctx) => (buildOf(e, ctx, A_SHA) ?? []).includes(apiRef(fullSha(A_SHA))),
  say: [
    lucia(
      'Vale, pero la convención es el corto: `b81e4d7`. Es el que vas a ver en `git log` y en la wiki.',
    ),
  ],
};

/** The user built the v2 with `--no-cache` (the image M4.1 closes with). */
const builtWithoutCache = (ctx: LumenCtx) =>
  commitImage(ctx.world, A_SHA)?.origin?.noCache === true;

/** Her line to the right answer, as Act 5's M5.3 reads it back from the transcript. */
export const NO_CACHE_LINE =
  'Y como usaste `--no-cache`, corrió todo de cero: por eso tardó más. Sin eso, casi todos los pasos salen `CACHED`, reusados de builds anteriores.';

/** A mission after another one's closing opens on the next command or 10 s after it (D238). */
const NEXT_OR = 10_000;

/** M4.1's closing, then Nico (M4.2) on the next command or 10 s (D238; it was 3 s). */
const closeM41 = closingThenWait(
  'm41',
  answered('m41-why-commit'),
  () => [
    lucia(
      'Perfecto. Ya se la pasé a staging (con `docker save` y por `ssh`, que registry no tenemos), así Nico prueba los cupones a la tarde.',
    ),
  ],
  NEXT_OR,
);

const m41: LumenMission = {
  id: M41,
  title: 'La v2, con nombre y apellido',
  type: 'intervene',
  trigger: [
    lucia('¡Buen día! Hoy es día de deploy: sale la v2 de la API, con cupones de descuento 🎉'),
    lucia(
      'La construís vos, acá en prod-01. El repo está clonado en `/srv/build/lumen`: es un monorepo, un solo repo con la API en `api/` y la web en `web/`, cada una con su Dockerfile.',
    ),
    lucia(
      'Por eso las imágenes de las dos llevan commits del mismo repo. Pero cada una lleva el commit desde el que se construyó: hoy construimos solo la API, así que la web se queda con el suyo.',
    ),
    lucia(
      'Antes de construir, leé el Dockerfile: es la receta. Cada línea es un paso, y el build los hace en orden.',
    ),
    lucia('Por las dudas, traé lo último: `git pull` en el clon.'),
    lucia(
      'El nombre de la imagen, como dice la wiki: `lumen-api:<commit>`. Avisame cuando la tengas.',
    ),
  ],
  goal: 'Construí la imagen de la v2 de la API, con el commit como tag.',
  // The `docker-build` entry is available from Lucía's Dockerfile line (its link opens it).
  manualOnOpen: ['docker-build'],
  questions: [
    {
      id: 'm41-why-commit',
      ask: [lucia('¡Bien! Una pregunta de las de Lucía: ¿por qué el commit y no `latest`?')],
      // «¡Bien!» answers the image with its commit: never before it exists.
      askWhen: v2Tagged,
      gate: (ctx) => v2Tagged(ctx) && latestOnV1(ctx),
      // script gap: no disabled text while the image is missing; the default one is used.
      disabledText: (ctx) =>
        v2Tagged(ctx) && !latestOnV1(ctx) ? 'Primero devolvé `latest` a la v1.' : undefined,
      options: [
        {
          id: 'not-allowed',
          text: 'Porque Docker no deja usar `latest` en producción',
          reply: [
            lucia(
              'Dejar, deja: es una etiqueta como cualquier otra. El problema es otro: ¿qué pasa con `latest` cada vez que alguien construye?',
            ),
          ],
        },
        {
          id: 'commit-stays',
          text: 'Porque el commit no cambia; `latest`, sí',
          correct: true,
          reply: (ctx) => [
            lucia(
              'Eso. Con `b81e4d7` sabés qué hay adentro hoy y dentro de un mes. `latest` es una etiqueta que se corre: hoy es la v1, mañana es lo último que alguien construyó.',
            ),
            lucia(
              builtWithoutCache(ctx)
                ? NO_CACHE_LINE
                : 'Y viste que tardó poco: casi todos los pasos dicen `CACHED`. Docker reusó lo que ya tenía de builds anteriores.',
            ),
          ],
        },
        {
          id: 'latest-in-repo',
          text: 'Porque `latest` siempre es lo último que hay en el repo',
          reply: [
            lucia(
              'Ojalá 😅 `latest` es lo último que alguien etiquetó así, nada más. Docker no sabe nada de tu repo.',
            ),
          ],
        },
        {
          id: 'same-today',
          text: 'Da igual: hoy los dos apuntan a la misma imagen',
          reply: [
            lucia('Hoy, sí. Pero `latest` lo mueve cualquier build; el commit no se mueve nunca.'),
          ],
        },
      ],
    },
  ],
  hints: [
    'Una imagen se construye a partir de un Dockerfile y una carpeta. Y en Lumen el tag es el commit con el que se construyó: primero averiguá cuál es.',
    '`cd /srv/build/lumen/api` y `git log --oneline -1`: el primer código es el commit. Después, `docker build -t lumen-api:` seguido del commit, un espacio y un punto (el punto es la carpeta actual: lo que el build puede usar).',
    'El commit es `b81e4d7`. `docker build -t lumen-api:b81e4d7 .` desde `/srv/build/lumen/api` sigue el Dockerfile paso por paso; los que no cambiaron desde la última build dicen `CACHED`. `docker images lumen-api` muestra la nueva al lado de `4f2a91c`. Respuesta: «Porque el commit no cambia; `latest`, sí».',
  ],
  complete: closeM41.complete,
  reactions: [anotherTag, fullShaTag, ...closeM41.reactions],
  closing: [],
  manual: ['docker-build', 'tags-sha-vs-latest'],
  mapReveal: ['staging'],
};

// --- M4.2 ------------------------------------------------------------------------------------------

const ENV_INSIDE = 'env-inside';
const ENV_QUESTION = 'm42-env';

/** Lucía's lines once the `.env` is named, and Nico's, who read them in «Devs». */
const ENV_NAMED = [
  lucia(
    'Eso. Ese `.env` lo dejé yo en agosto, cuando probé la API a mano desde esa carpeta 🤦‍♀️ Tiene la contraseña de la base de producción.',
  ),
  lucia(
    'Git lo ignora, así que nadie lo vio nunca. Pero `COPY . .` no le pregunta a git: copia lo que hay en la carpeta.',
  ),
  nico(
    '😬 Perdón, ni sabía que estaba ahí. Fácil: agrego `RUN rm .env` al final del Dockerfile y listo, ¿no?',
  ),
];

/** A listing of an image built from `b81e4d7` showed `/app/.env` (not only a `cat` of it). */
const listedEnvInside = (ctx: LumenCtx): boolean =>
  looksInside(ctx).some(
    (l) =>
      l.env && l.listed && isApiRun(l) && (l.image === undefined || isBuiltFrom(l.image, A_SHA)),
  );

/**
 * The `.env` inside, named by the user (D237): «¿Ves algo…?» once a listing showed it. If a `cat`
 * printed it before any listing named it, the question is skipped and this sends its correct
 * reply as is (the user already went to the file).
 */
const envInside: LumenReaction = {
  id: ENV_INSIDE,
  holds: (ctx) => sawEnvInside(ctx) && !listedEnvInside(ctx) && !answered(ENV_QUESTION)(ctx),
  say: ENV_NAMED,
};

/** The `.env` is known to be inside: named in the question, or printed by a `cat`. */
const envKnown = (ctx: LumenCtx): boolean => answered(ENV_QUESTION)(ctx) || fired(ctx, ENV_INSIDE);

/** A look inside the v1's `/app` in this mission. Once. */
const comparedWithV1: LumenReaction = {
  id: 'compared-with-v1',
  when: (e, ctx) => {
    if (e.type !== 'terminal.output') return false;
    const inside = insideAt(ctx, current(ctx));
    return inside !== null && inside.listed && isV1(inside.image);
  },
  say: (ctx) => [
    envKnown(ctx)
      ? lucia('Eso: la v1 no lo tiene, porque copiaba solo lo que nombraba.')
      : lucia('La v1 copiaba solo `src` y `tsconfig.json`. Mirá ahora la `b81e4d7`.'),
  ],
};

/** No image built from `b81e4d7` left, and what M4.2 needs of it is not done yet. */
const missingLook = (ctx: LumenCtx) => !sawEnvInside(ctx);
const missingHistory = (ctx: LumenCtx) =>
  !answered('m42-rm')(ctx) && !ranHistory(ctx, (i) => isBuiltFrom(i, A_SHA), missionStart(ctx));

const removedTooEarly: LumenReaction = {
  id: 'removed-too-early',
  holds: (ctx) =>
    builtFrom(ctx.world, A_SHA).length === 0 && (missingLook(ctx) || missingHistory(ctx)),
  say: (ctx) => [
    missingLook(ctx)
      ? lucia(
          'La borraste antes de mirarla 😅 Construila de nuevo con el mismo commit: sale igual, y de la caché tarda segundos.',
        )
      : lucia(
          'Para mirar las capas necesitás la imagen: construila de nuevo con el mismo commit, de la caché tarda segundos.',
        ),
  ],
};

/** `docker exec lumen-api ls …`: the running container is the v1. Once. */
const execInsteadOfRun: LumenReaction = {
  id: 'exec-instead-of-run',
  when: (e) => {
    if (e.type !== 'command.executed') return false;
    const call = dockerCall(e.argv);
    if (call?.sub !== 'exec') return false;
    const args = call.args.filter((a) => !a.startsWith('-'));
    return args[0] === API && args.slice(1).some((a) => a === 'ls' || a === 'cat');
  },
  say: [
    lucia(
      'Ese es el contenedor que corre, de la v1. La v2 no está corriendo en ningún lado: para mirarla, creá uno de paso con `docker run`.',
    ),
  ],
};

/** After question 2, an untagged image of that build is still there. Once. */
const untaggedLeft: LumenReaction = {
  id: 'untagged-left',
  holds: (ctx) => {
    if (!answered('m42-rotate')(ctx)) return false;
    const left = builtFrom(ctx.world, A_SHA);
    return left.length > 0 && left.every((i) => i.tags.length === 0);
  },
  say: [lucia('Queda otra de esa misma build, sin nombre: `docker images -a` la muestra.')],
};

/** M4.2's closing, then the challenge (Nico's push) on the next command or 10 s (D238). */
const closeM42 = closingThenWait(
  'm42',
  (ctx) =>
    sawEnvInside(ctx) &&
    builtFrom(ctx.world, A_SHA).length === 0 &&
    answered('m42-rm')(ctx) &&
    answered('m42-rotate')(ctx),
  () => [
    lucia(
      'Listo. Dos cosas para la wiki: el `.gitignore` no cuida las imágenes, y lo que entra en una capa no sale más.',
    ),
  ],
  NEXT_OR,
);

const m42: LumenMission = {
  id: M42,
  title: '¿Qué se metió?',
  type: 'answer',
  trigger: [
    nico('¡Hola! Soy Nico, del equipo de la API 👋 ¡Gracias por buildear la v2!'),
    nico(
      'Un detalle: en esta versión simplifiqué el Dockerfile. Antes listaba carpeta por carpeta; ahora es `COPY . .` y listo 😎',
    ),
    // One message since v0.17 (D237): the doubt, not the answer.
    lucia(
      'Mmm… ¿y qué copia `COPY . .`, exactamente? Fijate qué terminó adentro de la imagen, que ya está en staging 😬',
    ),
  ],
  goal: 'Fijate qué terminó adentro de la imagen de la v2 y qué capa lo metió.',
  questions: [
    {
      id: ENV_QUESTION,
      ask: [lucia('¿Ves algo en esa lista que no tendría que estar en una imagen?')],
      // Sent with its options once a listing showed `/app/.env` (D237).
      askWhen: listedEnvInside,
      gate: listedEnvInside,
      skip: (ctx) => fired(ctx, ENV_INSIDE),
      options: [
        { id: 'env', text: '`.env`', correct: true, reply: ENV_NAMED },
        {
          id: 'env-example',
          text: '`.env.example`',
          reply: [lucia('Ese es el ejemplo del repo, sin valores de verdad. ¿Hay otro parecido?')],
        },
        {
          id: 'node-modules',
          text: '`node_modules`',
          reply: [
            lucia(
              'Son las librerías: la app las necesita para correr. Buscá algo que no sea de la app.',
            ),
          ],
        },
        {
          id: 'test',
          text: '`test`',
          reply: [
            lucia(
              'Los tests no hacen falta en producción, es cierto, pero no tienen nada secreto. ¿Hay algo que sí?',
            ),
          ],
        },
      ],
    },
    {
      id: 'm42-rm',
      ask: [
        lucia(
          'Nico propone agregar `RUN rm .env` al final del Dockerfile. ¿Con eso la imagen queda sin el `.env`?',
        ),
      ],
      // Asked after the state step (the `.env` named); offered once the layers were looked at.
      askWhen: envKnown,
      gate: (ctx) =>
        envKnown(ctx) && ranHistory(ctx, (i) => isBuiltFrom(i, A_SHA), missionStart(ctx)),
      disabledText: 'Vas a poder responder cuando hayas mirado las capas de la imagen.',
      options: [
        {
          id: 'gone',
          text: 'Sí: después de ese `rm`, el archivo ya no está',
          reply: [
            lucia(
              'Con `ls` no lo verías más, es cierto. Pero mirá `docker history`: la capa del `COPY . .` sigue ahí abajo. Borrar en una capa de arriba no saca nada de las de abajo.',
            ),
          ],
        },
        {
          id: 'same-run',
          text: 'Sí, si el `rm` va en el mismo `RUN` del `npm run build`',
          reply: [lucia('Sigue siendo otra capa: el `COPY . .` ya lo metió antes, en la suya.')],
        },
        {
          id: 'copy-layer',
          text: 'No: sigue en la capa del `COPY . .`',
          correct: true,
          reply: [
            lucia(
              'Exacto. Cada instrucción es una capa, y las capas no se editan: un `rm` en una capa nueva lo esconde, pero la del `COPY` sigue en la imagen con el archivo adentro. Cualquiera que tenga la imagen la puede abrir. Lo único que sirve es que no entre.',
            ),
            nico(
              'Uh, perdón 🙈 Lo arreglo bien: que el `.env` no entre nunca. En un rato lo subo.',
            ),
          ],
        },
        {
          id: 'rmi',
          text: 'No: hay que hacer `docker rmi` de la imagen y listo',
          reply: [
            lucia(
              '`docker rmi` borra esta imagen, sí. Pero la próxima build lo vuelve a meter. ¿Qué hace que no entre?',
            ),
          ],
        },
      ],
    },
    {
      id: 'm42-rotate',
      ask: [
        lucia(
          'Ahora, lo importante: esa imagen ya está en staging. ¿Alcanza con borrarla de los dos lados?',
        ),
      ],
      options: [
        {
          id: 'delete-both',
          text: 'Sí: si la borramos de staging y de acá, no queda ninguna copia',
          reply: [
            lucia(
              '¿Y quién te asegura que nadie la copió mientras estuvo allá? Una vez que salió del server, no sabés a dónde fue.',
            ),
          ],
        },
        {
          id: 'rotate',
          text: 'No: hay que rotar lo que tenía el `.env`',
          correct: true,
          reply: (ctx) => [
            lucia(
              'Eso. Un secreto que viajó en una imagen se da por filtrado: no sabés quién la copió. La contraseña de la base la cambio yo esta noche. La key de pagos que tiene es la vieja, la que dimos de baja el lunes: esa ya no sirve para nada 😅',
            ),
            // The cleanup step (Map: the staging ghost turns gray).
            // script gap: "if they were already removed, she says instead…": the whole line is
            // replaced (the staging half is not said).
            builtFrom(ctx.world, A_SHA).length === 0
              ? lucia('Y veo que la de acá ya la borraste 👌')
              : lucia(
                  'La de staging la borro yo. Borrá vos la de acá: `b81e4d7` no tiene que quedar en ningún lado.',
                ),
          ],
        },
        {
          id: 'not-visible',
          text: 'Sí: desde afuera de la imagen nadie ve el `.env`',
          reply: [
            lucia(
              'Lo acabás de ver vos con un `docker run` 😉 Cualquiera que tenga la imagen puede.',
            ),
          ],
        },
      ],
    },
  ],
  complete: closeM42.complete,
  hints: [
    '`COPY . .` copia la carpeta entera que le diste al build. Mirá qué hay en esa carpeta, y después mirá adentro de la imagen: no es lo mismo que lo que ve git.',
    (ctx) =>
      builtFrom(ctx.world, A_SHA).length === 0
        ? 'Para mirar las capas y los archivos necesitás la imagen: construila de nuevo con el mismo commit (`docker build -t lumen-api:b81e4d7 .` en `/srv/build/lumen/api`), de la caché tarda segundos. Después, `docker history lumen-api:b81e4d7` y `docker run --rm lumen-api:b81e4d7 ls -la /app`.'
        : '`ls -la` en `/srv/build/lumen/api`. `docker history lumen-api:b81e4d7` te muestra las capas y qué instrucción hizo cada una (no los archivos). Para ver los archivos: `docker run --rm lumen-api:b81e4d7 ls -la /app` (crea un contenedor, corre `ls` y lo borra).',
    'En la carpeta hay un `.env` que git ignora (está en `.gitignore`), pero `docker build` no lee el `.gitignore`: `COPY . .` lo metió en la imagen. `docker run --rm lumen-api:b81e4d7 ls -la /app` lo muestra. Un `RUN rm .env` después no sirve: la capa del `COPY` sigue en la imagen (`docker history`). Como la imagen ya salió a staging, hay que rotar lo que tenía. Al final, `docker rmi lumen-api:b81e4d7`. Respuestas: «No: sigue en la capa del `COPY . .`» y «No: hay que rotar lo que tenía el `.env`».',
  ],
  reactions: [
    envInside,
    comparedWithV1,
    removedTooEarly,
    execInsteadOfRun,
    untaggedLeft,
    ...closeM42.reactions,
  ],
  closing: [],
  manual: ['image-layers', 'leaked-secrets'],
  mapReveal: ['staging-gone'],
};

// --- Challenge ---------------------------------------------------------------------------------------

/** A successful build while `HEAD` is still `sha` (the fix not pulled). */
export const builtWithoutPulling = (id: string, sha: string, text: string): LumenReaction => ({
  id,
  when: (e, ctx) => buildOf(e, ctx, sha) !== null,
  say: [lucia(text)],
});

const lookedAtFix = (ctx: LumenCtx) => lookedInsideOf(ctx, B_SHA, missionStart(ctx));

const taggedNotLooked: LumenReaction = {
  id: 'tagged-not-looked',
  holds: (ctx) => commitImage(ctx.world, B_SHA) !== undefined && !lookedAtFix(ctx),
  for: 60_000,
  say: [lucia('¿Y por dentro? 😉')],
};

const challenge: LumenMission = {
  id: CHALLENGE4,
  title: 'El arreglo de Nico',
  type: 'challenge',
  // Nico pushes `c5a09f3` at M4.2's end: the clone gets it with `git pull`.
  effects: ['git.push-c5a09f3'],
  // The task and the question are one message: Lucía's ask.
  trigger: [nico('¡Listo, subido! 🙌')],
  goal: 'Construí la imagen con el arreglo de Nico, comprobá que está limpia y pasale el tag a Lucía.',
  questions: [
    {
      id: 'ch4-tag',
      ask: [
        lucia(
          'Traelo, construí la imagen con su nombre y apellido y fijate que esté limpia. Esta vez, sin ayudita 😉 Cuando esté, ¿qué tag anoto para el deploy de la tarde?',
        ),
      ],
      gate: (ctx) => builtFrom(ctx.world, B_SHA).length > 0 && lookedAtFix(ctx),
      disabledText: 'Vas a poder responder cuando la hayas construido y mirado por dentro.',
      // Correct: the clone's `HEAD` (always `c5a09f3` here: nothing else is pushed in Act 4).
      options: [
        { id: 'b81e4d7', text: '`b81e4d7`', reply: [lucia('Esa es la del `.env` adentro 😬')] },
        { id: 'latest', text: '`latest`', reply: [lucia('Justamente no 😅')] },
        {
          id: 'c5a09f3',
          text: '`c5a09f3`',
          correct: (ctx) => headOf(ctx.world) === fullSha(B_SHA),
          reply: (ctx) =>
            headOf(ctx.world) === fullSha(B_SHA)
              ? [lucia('Anotado: `c5a09f3`. Lo deployamos después del almuerzo.')]
              : // script gap: no reply for this option while the clone is not at it; Lucía's
                // "built without pulling" line.
                [lucia('¿Trajiste el cambio de Nico?')],
        },
        { id: '4f2a91c', text: '`4f2a91c`', reply: [lucia('Esa es la que ya corre.')] },
      ],
    },
  ],
  complete: (ctx) =>
    commitImage(ctx.world, B_SHA)?.tags.includes(apiRef(B_SHA)) === true &&
    lookedAtFix(ctx) &&
    latestOnV1(ctx),
  // The challenge's conceptual hint only (it also follows a wrong answer).
  hints: ['El tag es el commit con el que construiste, y esa imagen tiene que estar revisada.'],
  reactions: [
    builtWithoutPulling('built-without-pulling', A_SHA, '¿Trajiste el cambio de Nico?'),
    taggedNotLooked,
  ],
  closing: [],
};

// --- Act close: what Nico changed ---------------------------------------------------------------------

/** The output that answered the shell line at `index` (the next `terminal.output`). */
export function outputAfter(ctx: LumenCtx, index: number): string {
  for (let i = index + 1; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e?.type === 'shell.line') return '';
    if (e?.type === 'terminal.output') return printed(e);
  }
  return '';
}

/** A read (`cat`, `grep`…) of a clone file whose output matched, from `from` on. */
export function readCloneFile(
  ctx: LumenCtx,
  file: string,
  shows: (text: string) => boolean,
  from = 0,
): boolean {
  for (let i = from; i < ctx.events.length; i++) {
    const e = ctx.events[i];
    if (e && readsFile(e, `${API_DIR}/${file}`) && shows(outputAfter(ctx, i))) return true;
  }
  return false;
}

/** Nico's change was read: the new `.dockerignore`, or the new two-stage Dockerfile. */
const readNicoFix = (ctx: LumenCtx) =>
  readCloneFile(ctx, '.dockerignore', (t) => /(^|\n)\.env(\n|$)/.test(t)) ||
  readCloneFile(ctx, 'Dockerfile', (t) => t.includes('AS build') || t.includes('COPY --from'));

const close4: LumenMission = {
  id: CLOSE4,
  title: 'Lo que cambió Nico',
  type: 'answer',
  trigger: [
    nico('¿Viste el arreglo? Dos cambios: un `.dockerignore`, y el Dockerfile en dos etapas 🤓'),
    lucia(
      'Mirá qué cambió Nico: el `.dockerignore` y el Dockerfile nuevo están en la misma carpeta.',
    ),
  ],
  // script gap: the act close has no guide text; written from its question.
  goal: 'Mirá qué cambió Nico y contale a Lucía cuál de los dos cambios deja afuera el `.env`.',
  questions: [
    {
      id: 'm4-keep-out',
      ask: [lucia('¿Cuál de los dos cambios hace que el `.env` ya no entre?')],
      gate: readNicoFix,
      disabledText: 'Vas a poder responder cuando hayas mirado qué cambió Nico.',
      options: [
        {
          id: 'dockerignore',
          text: 'El `.dockerignore`: el `.env` ni llega al build',
          reply: [lucia('Esa es una. Mirá también qué copia la segunda etapa del Dockerfile.')],
        },
        {
          id: 'multi-stage',
          text: 'El multi-stage: la imagen final copia solo lo que nombra',
          reply: [lucia('Esa es otra. ¿Y el `.dockerignore`?')],
        },
        {
          id: 'both',
          text: 'Los dos, cada uno por su lado',
          correct: true,
          // Lucía deletes her August `.env` from the clone (the bench's greyed node goes).
          effects: ['clone.remove-env'],
          reply: [
            lucia(
              'Eso. El `.dockerignore` saca el `.env` de lo que el build puede ver: ni el `COPY . .` lo encuentra. Y la segunda etapa arranca de cero y se lleva solo `package.json`, `node_modules` y `dist`: aunque algo se colara en la primera, no viaja. Dos cerrojos.',
            ),
            lucia('Y mi `.env` de agosto, borrado de la carpeta. No va más 😅'),
          ],
        },
        {
          id: 'gitignore',
          text: 'Ninguno: ahora lo saca el `.gitignore`',
          reply: [lucia('El `.gitignore` es para git, ¿te acordás? `docker build` no lo lee.')],
        },
      ],
    },
  ],
  hints: [
    'Uno decide qué ve el build; el otro, qué se lleva la imagen final.',
    '`cat .dockerignore` y `cat Dockerfile` en `/srv/build/lumen/api`.',
    // script gap: hint 3 is "the answer"; written as the other acts' third hints end.
    'El `.dockerignore` deja el `.env` afuera de lo que el build puede ver, y la segunda etapa del Dockerfile copia solo `package.json`, `node_modules` y `dist`. Respuesta: «Los dos, cada uno por su lado».',
  ],
  closing: [lucia('Buen trabajo. Después del almuerzo, el deploy.')],
  manual: ['keep-out'],
};

// --- The act ---------------------------------------------------------------------------------------

export const act4: Act<DockerWorld, LumenEvent> = {
  id: 'act4',
  title: 'Acto 4 — La imagen de la v2',
  initialState: act4World,
  // "Al día siguiente": no chat lines; Primer Día tells the jump (see `intro`).
  transition: [],
  // What the catalog shows before jumping here (script, "Act previews").
  preview: {
    summary:
      'Sale la v2 de la API. Construís su imagen con el commit en el tag, la abrís capa por capa y revisás qué quedó adentro antes de que llegue a producción.',
    topics: [
      'Construir una imagen',
      'Tags con el commit, y por qué latest no es una versión',
      'Capas',
      'Qué entra en una imagen',
    ],
    commands: ['git pull', 'docker build -t', 'docker history', 'docker run --rm'],
  },
  intro: 'Al día siguiente',
  premise:
    'Jueves. Hoy sale la v2 de la API: cupones de descuento. A la mañana, la imagen: construirla con su nombre y apellido y revisar qué tiene adentro. El deploy es a la tarde.',
  // Only when the act is entered from the catalog (D246; script, "Entering an act directly").
  recap: [
    lucia(
      '¡Hola! Soy Lucía, tech lead de Plataforma. Esta semana en prod-01 arreglamos el checkout y un worker que se quedaba sin memoria.',
    ),
    lucia(
      'Las imágenes las construimos acá mismo, desde el clon del repo en `/srv/build/lumen`: no tenemos registry.',
    ),
    lucia('Hoy conocés a Nico, del equipo de la API: el código es de ellos, el server es nuestro.'),
  ],
  assumes:
    'Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `docker images`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, y git lo básico (`git log`, `git pull`), y que una imagen es el molde del que sale un contenedor, con un nombre y un tag.',
  // Every Prologue, Act 1, Act 2 and Act 3 entry is available from the start of Act 4.
  manual: MANUAL.filter((e) => e.act <= 3).map((e) => e.id),
  // Act 3's Map, complete, and Act 4's pieces as the user discovers them.
  mapStart: ['all', 'env-file', 'resources', 'act4'],
  mapReveal: ['images'],
  reactions: [...commonReactions, dotfilesHidden],
  // The first match answers, in the script's order. Guard 6 is active once the `.env` was seen
  // inside the image (before that, guard 7 answers).
  guards: [
    ...commonGuards(
      () => V1,
      (ctx) => sawEnvInside(ctx),
    ),
    noDeployYet,
  ],
  // M4.2, the challenge and the close are talks with Nico: they happen in the team's channel.
  missions: [m41, teamMission(m42)],
  challenge: teamMission(challenge),
  epilogue: teamMission(close4),
  closing: [],
  estimatedMinutes: 20,
};
