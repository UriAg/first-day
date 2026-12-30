/**
 * Real commands the simulator does not have, to know what to build next. A line may hold a
 * password or a name, so only known words and the names of the options leave the browser, never
 * their values.
 */
import { send } from './send';

const SIMULATOR = /^simulador: .*todavía no/m;

/** Words after a command that are part of its name, not something the user made up. */
const SUBCOMMANDS = new Set(
  (
    'attach build builder buildx commit compose config container context cp create diff down events ' +
    'exec export history image images import info inspect kill load login logout logs ls network ' +
    'pause port prune ps pull push rename restart rm rmi run save scan search start stats stop ' +
    'system tag top unpause up update version volume wait watch df'
  ).split(' '),
);

/** `docker run -p 80:80 --name=shop nginx` → `docker run -p --name`. */
export function commandShape(line: string): string | null {
  const words = line.trim().split(/\s+/);
  const command = words.shift() ?? '';
  if (!/^[a-z][a-z0-9.-]{0,15}$/.test(command)) return null;
  const shape = [command];
  let named = command !== 'docker';
  for (const word of words) {
    if (/^[|;&<>]/.test(word)) break;
    if (/^--[a-z]/.test(word)) shape.push(/^--[a-z-]{1,30}/.exec(word)?.[0] ?? '');
    // `-psecret`: a short option may carry its value stuck to it.
    else if (/^-[a-zA-Z]/.test(word)) shape.push(word.slice(0, 2));
    else if (!named && SUBCOMMANDS.has(word)) shape.push(word);
    else named = true;
  }
  return shape.slice(0, 8).join(' ');
}

export function measureUnsupported(
  slug: string,
  line: string | null,
  chunks: readonly { text: string }[],
): void {
  if (line === null || !chunks.some(({ text }) => SIMULATOR.test(text))) return;
  const shape = commandShape(line);
  if (shape) send(slug, 'unsupported', shape);
}
