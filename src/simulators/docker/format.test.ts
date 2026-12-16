import { describe, expect, it } from 'vitest';
import { parseFlags } from './args';
import {
  ellipsis,
  formatPorts,
  goQuote,
  hexId,
  humanDuration,
  humanSize,
  rfc3339Nano,
  tabwrite,
} from './format';
import { compileTemplate, goJson, goMap, GoStringer, TemplateError } from './template';

const s = 1000;
const m = 60 * s;
const h = 60 * m;
const d = 24 * h;

describe('humanDuration (go-units)', () => {
  it.each([
    [0, 'Less than a second'],
    [1 * s, '1 second'],
    [30 * s, '30 seconds'],
    [59 * s, '59 seconds'],
    [1 * m, 'About a minute'],
    [3 * m, '3 minutes'],
    [59 * m, '59 minutes'],
    [60 * m, 'About an hour'],
    [2 * h, '2 hours'],
    [47 * h, '47 hours'],
    [48 * h, '2 days'],
    [13 * d, '13 days'],
    [14 * d, '2 weeks'],
    [59 * d, '8 weeks'],
    [60 * d, '2 months'],
    [400 * d, '13 months'],
    [800 * d, '2 years'],
  ])('%d ms → %s', (ms, text) => {
    expect(humanDuration(ms)).toBe(text);
  });
});

describe('humanSize (decimal, precision 3)', () => {
  it.each([
    [999, '999B'],
    [1000, '1kB'],
    [52_400_000, '52.4MB'],
    [238_000_000, '238MB'],
    [772_400_000, '772MB'],
    [1_230_000_000, '1.23GB'],
  ])('%d → %s', (bytes, text) => {
    expect(humanSize(bytes)).toBe(text);
  });
});

describe('table helpers', () => {
  it('tabwrite pads with 3 spaces and a minimum width of 10', () => {
    expect(
      tabwrite([
        ['A', 'BB'],
        ['CCCCCCCCCCCC', 'D'],
      ]),
    ).toBe('A              BB\nCCCCCCCCCCCC   D\n');
  });

  it('ellipsis and goQuote, like the COMMAND column', () => {
    expect(ellipsis('node migrate.js --all', 20)).toBe('node migrate.js --a…');
    expect(ellipsis('short', 20)).toBe('short');
    expect(goQuote('say "hi"')).toBe('"say \\"hi\\""');
  });

  it('formatPorts', () => {
    expect(
      formatPorts(
        ['80/tcp'],
        [{ hostIp: '0.0.0.0', hostPort: 80, containerPort: 80, protocol: 'tcp' }],
      ),
    ).toBe('0.0.0.0:80->80/tcp, [::]:80->80/tcp');
    expect(formatPorts(['3000/tcp'], [])).toBe('3000/tcp');
    expect(formatPorts([], [])).toBe('');
  });

  it('hexId is 64 lowercase hex characters and deterministic', () => {
    expect(hexId('x')).toMatch(/^[0-9a-f]{64}$/);
    expect(hexId('x')).toBe(hexId('x'));
    expect(hexId('x')).not.toBe(hexId('y'));
  });

  it('rfc3339Nano has 9 fractional digits and Z', () => {
    expect(rfc3339Nano(Date.UTC(2025, 11, 5, 18, 20, 11, 402), 1)).toMatch(
      /^2025-12-05T18:20:11\.402\d{6}Z$/,
    );
  });
});

describe('Go templates', () => {
  const dot = {
    Name: 'web',
    State: { Status: 'running' },
    Env: ['A=1', 'B=2'],
    Labels: goMap({ b: '2', a: '1' }),
  };
  const render = (t: string) => compileTemplate(t)(dot);

  it('fields, json, range, if, index, join, upper', () => {
    expect(render('{{.Name}} {{.State.Status}}')).toBe('web running');
    expect(render('{{json .Labels}}')).toBe('{"a":"1","b":"2"}');
    expect(render('{{range .Env}}[{{.}}]{{end}}')).toBe('[A=1][B=2]');
    expect(render('{{if .Name}}yes{{else}}no{{end}}')).toBe('yes');
    expect(render('{{index .Labels "a"}}')).toBe('1');
    expect(render('{{join .Env ","}}')).toBe('A=1,B=2');
    expect(render('{{upper .Name}}')).toBe('WEB');
  });

  it('maps print as map[k:v], structs as {v}', () => {
    expect(render('{{.Labels}}')).toBe('map[a:1 b:2]');
    expect(render('{{.State}}')).toBe('{running}');
  });

  it('a missing map key prints <no value>; a missing field is an error', () => {
    expect(render('{{.Labels.zzz}}')).toBe('<no value>');
    expect(() => render('{{.Nope}}')).toThrow(TemplateError);
  });

  it('range with variables: $k, $v, $v.Field and $ (act7-net-05)', () => {
    expect(render('{{range $k, $v := .Labels}}{{$k}}={{$v}} {{end}}')).toBe('a=1 b=2 ');
    expect(render('{{range $i, $e := .Env}}{{$i}}:{{$e}} {{end}}')).toBe('0:A=1 1:B=2 ');
    expect(render('{{range $e := .Env}}{{$e}}{{$.Name}} {{end}}')).toBe('A=1web B=2web ');
    expect(render('{{range $k, $v := .Labels}}{{.}}{{end}}')).toBe('12');
    expect(() => render('{{$nope}}')).toThrow(TemplateError);
    expect(() => render('{{$x := .Name}}')).toThrow(TemplateError);
  });

  it('a nil slice prints [] and is null in JSON (act7-net-05)', () => {
    const nil = { Aliases: new GoStringer(null, '[]') };
    expect(compileTemplate('{{.Aliases}} {{json .Aliases}}')(nil)).toBe('[] null');
    expect(compileTemplate('{{if .Aliases}}yes{{else}}no{{end}}')(nil)).toBe('no');
  });

  it('trim markers', () => {
    expect(render('a  {{- .Name -}}  b')).toBe('awebb');
  });

  it('goJson escapes like Go', () => {
    expect(goJson({ x: '<a&b>' })).toBe('{"x":"\\u003ca\\u0026b\\u003e"}');
  });
});

describe('parseFlags (Cobra style)', () => {
  const spec = {
    path: 'docker ps',
    flags: [
      { long: 'all', short: 'a' },
      { long: 'quiet', short: 'q' },
      { long: 'format', value: true },
    ],
  };

  it('combined short flags, --flag=value and --flag value', () => {
    const r = parseFlags(['-aq', '--format={{.ID}}'], spec);
    expect(r.ok).toBe(true);
    const r2 = parseFlags(['--format', '{{.ID}}'], spec);
    expect(r2.ok).toBe(true);
  });

  it('an unknown flag fails', () => {
    expect(parseFlags(['--bogus'], spec).ok).toBe(false);
  });
});
