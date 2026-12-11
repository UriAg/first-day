import { describe, expect, it } from 'vitest';
import { testMachine } from './fixture';
import { run } from './machine';

const out = (line: string) => {
  const result = run(testMachine(), line);
  return { text: result.output.map((c) => c.text).join(''), exit: result.exitCode };
};

// The real usage, description and option texts (docs.docker.com/reference/cli), trimmed to the
// options this scenario runs.
describe('--help in the CLI format', () => {
  it('docker run --help explains each option that works here', () => {
    const { text, exit } = out('docker run --help');
    expect(exit).toBe(0);
    expect(text).toMatch(
      /^Usage: {2}docker run \[OPTIONS\] IMAGE \[COMMAND\] \[ARG\.\.\.\]\n\nCreate and run a new container from an image\n\nAliases:\n {2}docker container run, docker run\n\nOptions:\n/,
    );
    expect(text).toContain(
      "  -p, --publish list        Publish a container's port(s) to the host\n",
    );
    expect(text).toContain(
      '  -d, --detach              Run container in background and print container ID\n',
    );
    expect(text).toContain(
      '      --restart string      Restart policy to apply when a container\n                            exits (default "no")\n',
    );
    expect(text).toContain('ayuda recortada');
    // What the simulator does not run is not offered.
    expect(text).not.toContain('--volume');
  });

  it('the usage line names the command as typed, not by its canonical name', () => {
    expect(out('docker ps --help').text).toMatch(
      /^Usage: {2}docker ps \[OPTIONS\]\n\nList containers\n/,
    );
    // `docker build` is buildx's alias: its help is buildx's, as in reference/outputs' errors.
    expect(out('docker build --help').text).toMatch(
      /^Usage: {2}docker buildx build \[OPTIONS\] PATH/,
    );
  });

  it('multi-line descriptions stay in their column', () => {
    expect(out('docker ps --help').text).toContain(
      "      --format string   Format output using a custom template:\n                        'table':",
    );
  });

  it('management commands list the subcommands that work here', () => {
    const { text } = out('docker network --help');
    expect(text).toMatch(
      /^Usage: {2}docker network COMMAND\n\nManage networks\n\nCommands:\n {2}inspect /,
    );
    expect(text).toContain(
      "Run 'docker network COMMAND --help' for more information on a command.",
    );
    expect(out('docker compose --help').text).toContain(
      '  up        Create and start containers\n',
    );
  });
});
