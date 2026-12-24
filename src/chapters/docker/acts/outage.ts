/**
 * The user took the store down (script, section 0, "Outages the user can undo run", D261): an
 * attached `docker compose up` cut with Ctrl+C, or a `stop`/`kill`/`pause` of `lumen-web` or
 * `lumen-api`. The command runs; Caro despairs in «Tickets», Lucía corrects, and both say so when
 * the store is back. Shared by Acts 2 to 9.
 */
import type { ChatMessage, Guard, Reaction } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { caro, inTickets, lucia, type LumenEvent } from '../events';
import { STOPPED } from './edits';
import { API, WEB, isRunning, type LumenCtx } from './incident';
import { composeCall, dockerCall, dockerCalls, hasShort } from './lines';
import { lineHost, serverView } from './servers';

type LumenReaction = Reaction<DockerWorld, LumenEvent>;
type LumenGuard = Guard<DockerWorld, LumenEvent>;

const STORE: Record<string, string> = { web: WEB, api: API };
const STOPS = ['stop', 'kill', 'pause'];

/** The services of a `docker compose up` that stays attached to the terminal (none: all). */
export function attachedUp(line: string): string[] | undefined {
  for (const words of dockerCalls(line)) {
    const call = composeCall(words);
    if (
      call?.sub === 'up' &&
      !hasShort(call.args, 'd', 'detach') &&
      !call.args.some((a) => a.startsWith('--wait')) &&
      !call.args.includes('--help') &&
      !call.args.includes('-h')
    )
      return call.services;
  }
  return undefined;
}

/**
 * An attached `up` of `service` while its evidence matters: its Ctrl+C would stop it, and starting
 * it again resets what the user has to read. The only moment it is still stopped (D261).
 */
export const attachedUpGuard = (
  service: string,
  active: (ctx: LumenCtx) => boolean,
): LumenGuard => ({
  id: 'up-attached',
  matches: (line, ctx) => {
    const services = attachedUp(line);
    return (
      services !== undefined && active(ctx) && (services.length === 0 || services.includes(service))
    );
  },
  say: [
    lucia(
      '¡Ojo! Sin `-d`, `up` queda pegado a tu terminal, y cortarlo con Ctrl+C frena los contenedores. Ahora perderíamos la evidencia: con `-d`.',
    ),
  ],
  notice: STOPPED,
});

const prod = (ctx: LumenCtx): DockerWorld => serverView(ctx, 'prod')?.world ?? ctx.world;
const down = (ctx: LumenCtx): string[] => [WEB, API].filter((name) => !isRunning(prod(ctx), name));

type Cause = { kind: 'cut' } | { kind: 'stop'; name: string };

/** What the user did on prod-01, at this event, that stops services: a Ctrl+C or a stop. */
function causeAt(ctx: LumenCtx, index: number): Cause | undefined {
  const e = ctx.events[index];
  if (e?.type !== 'terminal.interrupted' && e?.type !== 'command.executed') return undefined;
  const line = ctx.events.slice(0, index).findLast((x) => x.type === 'shell.line');
  // A line's own event may come after its commands: a command says where it ran by its line.
  if (line && lineHost(line) === 'staging') return undefined;
  if (e.type === 'terminal.interrupted') {
    return line?.type === 'shell.line' && attachedUp(line.line) ? { kind: 'cut' } : undefined;
  }
  if (e.exitCode !== 0) return undefined;
  const compose = composeCall(e.argv);
  if (compose) {
    const service = compose.services.find((s) => s in STORE);
    return STOPS.includes(compose.sub) && service !== undefined
      ? { kind: 'stop', name: STORE[service] ?? service }
      : undefined;
  }
  const call = dockerCall(e.argv);
  if (call?.group !== '' || !STOPS.includes(call.sub)) return undefined;
  const name = down(ctx).find((n) => {
    const c = prod(ctx).containers.find((x) => x.name === n);
    return call.operands.some((ref) => ref === n || (ref.length > 2 && c?.id.startsWith(ref)));
  });
  return name === undefined ? undefined : { kind: 'stop', name };
}

/** The user's last such action in the act. */
function lastCause(ctx: LumenCtx): Cause | undefined {
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const cause = causeAt(ctx, i);
    if (cause) return cause;
  }
  return undefined;
}

/** The store is down because of the user: nothing started what is down since they stopped it. */
export function userOutage(ctx: LumenCtx): Cause | undefined {
  const missing = down(ctx);
  if (missing.length === 0) return undefined;
  for (let i = ctx.events.length - 1; i >= 0; i--) {
    const e = ctx.events[i];
    const cause = causeAt(ctx, i);
    if (cause) return cause;
    if (
      (e?.type === 'container.started' || e?.type === 'container.created') &&
      missing.includes(e.name)
    )
      return undefined;
  }
  return undefined;
}

const CARO = 'outage-caro';
const OVER = 'outage-over';

/** Said in this outage: since the store was last back, in any mission (a stop may close one). */
function toldIn(ctx: LumenCtx, id: string): boolean {
  const last = (key: string) => ctx.fired.findLastIndex((x) => x.endsWith(`:${key}`));
  return last(id) > last(OVER);
}

/**
 * `active`: false while the act's story has the store down, or an announced cut (Act 7).
 * `says`: who corrects the user (Lucía; Nico while he is the one with them in Act 7).
 */
export function outageReactions(
  active: (ctx: LumenCtx) => boolean = () => true,
  says: (ctx: LumenCtx, text: string) => ChatMessage = (_ctx, text) => lucia(text),
): LumenReaction[] {
  const out = (ctx: LumenCtx) => active(ctx) && userOutage(ctx) !== undefined;
  return [
    {
      id: CARO,
      once: 'mission',
      holds: (ctx) => out(ctx) && !toldIn(ctx, CARO),
      for: 4_000,
      say: [caro('¿Se cayó la tienda? 😱 No le carga a nadie.')],
    },
    {
      id: 'outage-lucia',
      once: 'mission',
      holds: (ctx) => out(ctx) && !toldIn(ctx, 'outage-lucia'),
      for: 10_000,
      say: (ctx) => {
        const cause = userOutage(ctx);
        return [
          inTickets(says(ctx, 'Ya lo vemos, Caro.')),
          says(
            ctx,
            cause?.kind === 'stop'
              ? `Frenaste \`${cause.name}\`, y sin eso no hay tienda. ¡Levantalo ya! Después vemos qué buscabas.`
              : 'Fue tu Ctrl+C: sin `-d`, `up` queda pegado a tu terminal, y al cortarlo frena los contenedores. ¡Levantalos ya, y con `-d`!',
          ),
        ];
      },
    },
    {
      id: 'outage-caro-again',
      once: 'mission',
      holds: (ctx) => out(ctx) && !toldIn(ctx, 'outage-caro-again'),
      for: 35_000,
      say: [caro('Me explota el teléfono 😭 Nadie puede comprar. ¿Falta mucho?')],
    },
    {
      id: 'outage-lucia-again',
      once: 'mission',
      holds: (ctx) => out(ctx) && !toldIn(ctx, 'outage-lucia-again'),
      for: 60_000,
      say: (ctx) => [
        says(
          ctx,
          'Cada minuto así son ventas que no vuelven. Desde `/srv/lumen`, `docker compose up -d` levanta lo que esté frenado.',
        ),
      ],
    },
    {
      id: OVER,
      once: 'mission',
      holds: (ctx) => toldIn(ctx, CARO) && down(ctx).length === 0,
      say: (ctx) => [
        caro('¡Volvió! 🙏 Les aviso a los clientes.'),
        says(
          ctx,
          lastCause(ctx)?.kind === 'cut'
            ? 'Uf. A todos nos pasa una vez 😅 En el server, `up` siempre con `-d`: sin eso, tu Ctrl+C frena los contenedores.'
            : 'Uf. A todos nos pasa una vez 😅 En prod, antes de frenar algo, fijate quién lo está usando.',
        ),
      ],
    },
    {
      // The store did not fall (`up worker`), or it was back before anybody noticed.
      id: 'up-cut',
      holds: (ctx) =>
        active(ctx) &&
        lastCause(ctx)?.kind === 'cut' &&
        !ctx.fired.some((key) => key.endsWith(`:${CARO}`)) &&
        down(ctx).length === 0,
      for: 2_000,
      say: (ctx) => [
        says(
          ctx,
          'Ojo: sin `-d`, `up` queda pegado a tu terminal, y tu Ctrl+C frenó lo que tenía pegado. En el server, siempre con `-d`.',
        ),
      ],
    },
  ];
}
