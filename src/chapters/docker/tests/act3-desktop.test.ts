/**
 * The Act 3 pieces the desktop shows: the Wiki edits of the MVP close, the Browser on prod-01's
 * addresses (M3.5) and the Playground. Source: chapters/docker/script.md, "World details for Act
 * 3", "MVP close" and "Playground".
 */
import { describe, expect, it } from 'vitest';
import { lumenBehaviors } from '../apps/lumen';
import { BROWSER_ERRORS, browseServer, isServerUrl, parseUrl } from '../browser';
import { MANUAL, manualEntry } from '../manual';
import { PLAYGROUND_IDEAS, PLAYGROUND_INTRO, dockerPlayground } from '../playground';
import { editedAgo, wikiEditLine, wikiSource, WIKI_EDITS, MVP_WIKI_EFFECTS } from '../wiki';
import { act3World } from '../world/act3';
import { playAll, startAct3 } from './harness';

describe('Wiki edits (MVP close)', () => {
  it('W1–W4 change the onboarding page, and «Última edición» counts from the last one', () => {
    const page = wikiSource(
      MVP_WIKI_EFFECTS.map((effect, i) => ({ effect, at: 1_000 * i })),
      3_000 + 5 * 60_000,
    );
    for (const effect of MVP_WIKI_EFFECTS) expect(page).toContain(wikiEditLine(effect));
    expect(page).not.toContain('`9c1d2e0`');
    expect(page).not.toContain('_TODO: completar_');
    expect(page).toContain('Última edición: hace 5 minutos');
    // The runbook rows go after their anchors; the slow-service row stays.
    const rows = page.split('\n');
    const slow = rows.findIndex((l) => l.startsWith('| Un servicio se cuelga'));
    expect(rows[slow + 1]).toBe(WIKI_EDITS['wiki.w3']?.line);
  });

  it('without edits the page is the original; applying one twice changes nothing', () => {
    expect(wikiSource([], 0)).toBe(wikiSource([{ effect: 'other', at: 0 }], 0));
    const once = wikiSource([{ effect: 'wiki.w3', at: 0 }], 0);
    const twice = wikiSource(
      [
        { effect: 'wiki.w3', at: 0 },
        { effect: 'wiki.w3', at: 0 },
      ],
      0,
    );
    expect(twice).toBe(once);
  });

  it('says how long ago', () => {
    expect(editedAgo(10_000)).toBe('hace unos segundos');
    expect(editedAgo(60_000)).toBe('hace 1 minuto');
    expect(editedAgo(3 * 60_000)).toBe('hace 3 minutos');
  });
});

describe('Browser on prod-01 (M3.5)', () => {
  it('reads the address bar', () => {
    expect(parseUrl('http://prod-01.lumen.example:8080')).toMatchObject({
      scheme: 'http',
      host: 'prod-01.lumen.example',
      port: 8080,
      path: '/',
    });
    expect(parseUrl('https://prod-01.lumen.example')?.port).toBe(443);
    expect(isServerUrl('http://localhost:8080')).toBe(true);
    expect(isServerUrl('https://tienda.lumen.example')).toBe(false);
  });

  it('port 80 is the store: the request reaches lumen-web', () => {
    const result = browseServer(act3World(), 'http://prod-01.lumen.example', lumenBehaviors);
    expect(result?.page.outcome).toBe('page');
    expect(result?.page.served?.name).toBe('lumen-web');
    expect(result?.page.served?.standalone).toBe(false);
    expect(result?.visit).toMatchObject({ type: 'browser.visit', outcome: 'page', status: 200 });
  });

  it('nothing published, the ssh alias and the notebook: the error pages', () => {
    const world = act3World();
    const refused = browseServer(world, 'http://prod-01.lumen.example:8080');
    expect(refused?.page).toEqual({
      outcome: 'refused',
      error: BROWSER_ERRORS.refused('prod-01.lumen.example'),
    });
    expect(refused?.page.error).toBe(
      'No se puede acceder a este sitio · prod-01.lumen.example rechazó la conexión.',
    );
    // The short name resolves too: the notebook's DNS search domain completes it.
    expect(browseServer(world, 'http://prod-01:8080')?.page.error).toBe(
      'No se puede acceder a este sitio · prod-01 rechazó la conexión.',
    );
    expect(browseServer(world, 'http://localhost')?.page.outcome).toBe('refused');
  });

  it('a standalone nginx on 8080: «Welcome to nginx!», and the request in its log', () => {
    const ran = playAll(startAct3(), [
      'ssh prod-01',
      'docker run -d --name status -p 8080:80 nginx',
    ]).ws.remote;
    const result = browseServer(ran.world, 'http://prod-01.lumen.example:8080');
    expect(result?.page.outcome).toBe('page');
    expect(result?.page.body).toContain('Welcome to nginx!');
    expect(result?.page.served).toMatchObject({ name: 'status', standalone: true });
    expect(browseServer(ran.world, 'http://prod-01:8080')?.page.body).toContain(
      'Welcome to nginx!',
    );
    const status = result?.world.containers.find((c) => c.name === 'status');
    expect(status?.logs.some((l) => l.text.includes('"GET / HTTP/1.1" 200 896'))).toBe(true);
    expect(browseServer(ran.world, 'https://prod-01.lumen.example:8080')?.page.outcome).toBe('tls');
  });
});

describe('Manual', () => {
  it('`compose-up` names the editor from M3.4 on', () => {
    const nano = 'En el server podés editar un archivo con `nano';
    expect(manualEntry('compose-up', ['compose-up'])?.body).not.toContain(nano);
    expect(manualEntry('compose-up', ['compose-up'])?.body).toMatch(/con `up -d` alcanza\.$/);
    expect(manualEntry('compose-up', ['compose-up', 'docker-update'])?.body).toContain(nano);
    expect(manualEntry('compose-up')?.body).toContain(nano);
  });
});

describe('Playground', () => {
  it('starts from the canonical end of Act 3: the worker with 512 MiB, no test container', () => {
    const world = dockerPlayground.initialState();
    const w = world.containers.find((c) => c.name === 'lumen-worker');
    expect(w?.state.status).toBe('running');
    expect(w?.config.memoryLimit).toBe(536_870_912);
    expect(w?.state.restartCount).toBe(0);
    expect(world.containers.some((c) => c.name === 'status')).toBe(false);
  });

  it('has every Manual entry up to Act 3, the whole Map, the Wiki updated and its strips', () => {
    expect(dockerPlayground.manual).toEqual(MANUAL.filter((e) => e.act <= 3).map((e) => e.id));
    expect(dockerPlayground.mapLayers).toContain('resources');
    expect(dockerPlayground.effects).toEqual(MVP_WIKI_EFFECTS);
    expect(dockerPlayground.notices).toEqual([PLAYGROUND_INTRO, PLAYGROUND_IDEAS]);
  });
});
