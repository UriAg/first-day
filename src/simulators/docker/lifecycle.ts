/**
 * `docker restart`, `stop`, `start` and `rm`: the Docker CLI acts on each container in turn,
 * prints each name as typed when it is done and reports the errors at the end (Engine 29,
 * reference/outputs 39, 44, 45, 46 and act2-10).
 */
import { flagBool, flagValue, type CommandSpec } from './args';
import { argsError, parseOrFail } from './commands';
import type { CommandEnv, DockerCommand } from './output';
import { Timeline } from './timeline';
import type { Container } from './types';
import { findContainer } from './world';

type Step = (
  tl: Timeline,
  container: Container,
  ref: string,
  done: (error?: string) => void,
) => void;

interface Lifecycle {
  usage: string;
  spec: CommandSpec;
  /** `rm -f` ignores containers that do not exist. */
  ignoreMissing?: (flags: Parameters<typeof flagBool>[0]) => boolean;
  step: (flags: Parameters<typeof flagBool>[0]) => Step;
  /** Printed after the per-container errors (`docker start`). */
  summary?: (failed: string[]) => string;
}

/** `-t`: seconds before SIGKILL (Docker's default is 10). */
function timeoutOf(flags: Parameters<typeof flagBool>[0]): number {
  const value = Number.parseInt(flagValue(flags, 'timeout') ?? '10', 10);
  return Number.isNaN(value) || value < 0 ? 10 : value;
}

function lifecycle(def: Lifecycle): DockerCommand {
  return (args, env: CommandEnv, out) => {
    const flags = parseOrFail(args, def.spec, out);
    if (typeof flags === 'number') return flags;
    if (flags.operands.length === 0) {
      return argsError(out, def.spec.path, 'at least 1 argument', def.usage);
    }
    const step = def.step(flags);
    const tl = new Timeline(out.world, env.behaviors, env.shell.fs);
    const errors: string[] = [];
    const failed: string[] = [];
    const refs = [...flags.operands];

    const next = (i: number): void => {
      const ref = refs[i];
      if (ref === undefined) return;
      const found = findContainer(tl.world, ref);
      if (!found.ok) {
        if (!def.ignoreMissing?.(flags)) {
          errors.push(found.error);
          failed.push(ref);
        }
        next(i + 1);
        return;
      }
      out.discovered('container', found.value.name);
      step(tl, found.value, ref, (error) => {
        if (error === undefined) out.write('stdout', `${ref}\n`, tl.now);
        else {
          errors.push(`Error response from daemon: ${error}`);
          failed.push(ref);
        }
        next(i + 1);
      });
    };
    tl.at(tl.now, () => next(0));
    tl.run();

    out.world = tl.world;
    out.events.push(...tl.events);
    if (errors.length === 0) return 0;
    out.write('stderr', errors.join('\n') + '\n' + (def.summary?.(failed) ?? ''), tl.now);
    return 1;
  };
}

const timeoutFlag = { long: 'timeout', short: 't', value: true };

export const restart: DockerCommand = lifecycle({
  usage: 'docker restart [OPTIONS] CONTAINER [CONTAINER...]',
  spec: { path: 'docker restart', flags: [timeoutFlag], unsupported: ['signal'] },
  step: (flags) => (tl, c, ref, done) => {
    const timeout = timeoutOf(flags);
    // The same container stops and starts again: same ID, same configuration. The daemon wraps
    // a failed start with the name it was given (act7-net-59).
    tl.stop(
      c.id,
      () =>
        tl.startContainer(c.id, (error) => {
          if (error === undefined)
            tl.events.push({ type: 'container.restarted', id: c.id, name: c.name, policy: false });
          done(error === undefined ? undefined : `Cannot restart container ${ref}: ${error}`);
        }),
      timeout,
    );
  },
});

export const stop: DockerCommand = lifecycle({
  usage: 'docker stop [OPTIONS] CONTAINER [CONTAINER...]',
  spec: { path: 'docker stop', flags: [timeoutFlag], unsupported: ['signal'] },
  step: (flags) => (tl, c, _ref, done) => {
    const timeout = timeoutOf(flags);
    tl.stop(c.id, () => done(), timeout);
  },
});

export const start: DockerCommand = lifecycle({
  usage: 'docker start [OPTIONS] CONTAINER [CONTAINER...]',
  spec: {
    path: 'docker start',
    flags: [],
    unsupported: ['attach', 'interactive', 'detach-keys', 'checkpoint', 'checkpoint-dir'],
  },
  step: () => (tl, c, _ref, done) => {
    if (c.state.status === 'running') {
      done();
      return;
    }
    tl.startContainer(c.id, done);
  },
  // Engine 29 prints it without `Error:` (act3-24).
  summary: (failed) => `failed to start containers: ${failed.join(', ')}\n`,
});

export const rm: DockerCommand = lifecycle({
  usage: 'docker rm [OPTIONS] CONTAINER [CONTAINER...]',
  spec: {
    path: 'docker rm',
    flags: [
      { long: 'force', short: 'f' },
      { long: 'volumes', short: 'v' },
    ],
    unsupported: ['link'],
  },
  // The CLI skips "No such container" with --force. TODO(reference): capture it on Engine 29.
  ignoreMissing: (flags) => flagBool(flags, 'force'),
  step: (flags) => (tl, c, _ref, done) => {
    const running = c.state.status === 'running' || c.state.status === 'restarting';
    if (running && !flagBool(flags, 'force')) {
      done(
        `cannot remove container "${c.name}": container is ${c.state.status}: stop the container before removing or force remove`,
      );
      return;
    }
    // -f kills it (SIGKILL, no grace period) and removes it.
    if (running) tl.kill(c.id);
    // -v: its anonymous volumes go too (never a named one).
    tl.remove(c.id, flagBool(flags, 'volumes'));
    done();
  },
});

export const kill: DockerCommand = lifecycle({
  usage: 'docker kill [OPTIONS] CONTAINER [CONTAINER...]',
  spec: { path: 'docker kill', flags: [], unsupported: ['signal'] },
  step: () => (tl, c, _ref, done) => {
    // A restarting container has no process: the pending restart is cancelled (act3-15).
    if (c.state.status === 'restarting') {
      tl.stop(c.id, () => done());
      return;
    }
    if (c.state.status !== 'running') {
      // TODO(reference): capture `docker kill` of a stopped container on Engine 29.
      done(`cannot kill container: ${c.name}: container ${c.id} is not running`);
      return;
    }
    tl.kill(c.id);
    done();
  },
});
