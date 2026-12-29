// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROGRESS_KEY } from '../engine';
import { App } from './App';
import { COURSES } from './courseDesktops';
import { dockerCourse } from './dockerCourse';

// xterm needs a canvas and real measurements: in jsdom it is replaced by a stub.
vi.mock('./terminal/Terminal', () => ({
  Terminal: () => <div aria-label="Terminal" />,
}));

beforeAll(() => {
  // jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  // Each test starts the course from zero (progress is saved in localStorage).
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Advances the clock in small steps, so React runs the effects that schedule what comes next. */
function wait(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 250) {
    act(() => {
      vi.advanceTimersByTime(250);
    });
  }
}
/** In the catalog, opens Docker's panel and presses its main button ("Empezar", "Seguir…"). */
async function goOnDocker(action: RegExp = /^(Empezar|Seguir)/) {
  fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
  const [button] = within(screen.getByRole('region', { name: 'Docker' })).getAllByRole('button', {
    name: action,
  });
  if (!button) throw new Error(`no button ${String(action)}`);
  fireEvent.click(button);
  await loaded();
}
/** The course's chunk has arrived. */
async function loaded() {
  await act(async () => {
    await COURSES['docker']?.load();
  });
}
/** Picks Docker in the catalog and turns on the Lumen notebook, without logging in. */
async function openDocker() {
  render(<App />);
  await goOnDocker(/^Empezar$/);
}
/** Picks Docker and logs in, as the user does on arrival. */
async function start() {
  await openDocker();
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  wait(500);
}

const taskbar = () => screen.getByRole('toolbar', { name: 'Ventanas abiertas' });
const desktopIcon = (name: string) =>
  within(screen.getByRole('list', { name: 'Escritorio' })).getByRole('button', { name });

describe('Primer Día catalog', () => {
  it('shows every course as a card with its topic and company; Docker available, the rest coming soon', () => {
    render(<App />);
    const cards = screen.getByRole('list', { name: 'Simulaciones' });
    const docker = within(cards).getByRole('button', { name: 'Docker' });
    expect(docker).toHaveTextContent('Contenedores y orquestación');
    expect(docker).toHaveTextContent('Lumen · tienda online');
    expect(docker).toHaveAttribute('aria-expanded', 'false');
    const kubernetes = within(cards).getByRole('article', { name: 'Kubernetes, próximamente' });
    expect(kubernetes).toHaveTextContent('Próximamente');
    expect(within(kubernetes).queryByRole('button')).not.toBeInTheDocument();
    expect(
      within(cards).getByRole('article', { name: /Arquitectura hexagonal/ }),
    ).toHaveTextContent('Empresa a definir');
  });

  it('picking a course opens its panel: not started yet, its acts one at a time; ✕ closes it', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    const panel = screen.getByRole('region', { name: 'Docker' });
    expect(panel).toHaveTextContent('Todavía no empezaste');
    expect(
      within(panel).queryByRole('button', { name: 'Abrir playground' }),
    ).not.toBeInTheDocument();
    const syllabus = within(panel).getByRole('region', { name: /Tu semana · 9 actos/ });
    expect(
      within(syllabus).getByRole('button', { name: /Acto 1.*Reconocimiento/ }),
    ).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(within(syllabus).getByRole('button', { name: /Acto 3/ }));
    expect(within(syllabus).getAllByRole('button', { expanded: true })).toHaveLength(1);
    expect(syllabus).toHaveTextContent('Empieza como si hubieras hecho los anteriores.');
    expect(within(syllabus).getByRole('button', { name: 'Empezar en el Acto 3' })).toBeEnabled();
    fireEvent.click(
      within(panel).getByRole('button', { name: 'Cerrar y volver a todas las simulaciones' }),
    );
    expect(screen.queryByRole('region', { name: 'Docker' })).not.toBeInTheDocument();
  });

  it('a started course says where the user is; another act asks before restarting', () => {
    dockerCourse.jump(2);
    render(<App />);
    expect(screen.getByRole('button', { name: 'Docker' })).toHaveAccessibleDescription(
      /Acto 2 de 9/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    const panel = screen.getByRole('region', { name: 'Docker' });
    expect(panel).toHaveTextContent('Estás enActo 2 — Error en el checkout');
    expect(within(panel).getByRole('button', { name: 'Seguir en el Acto 2' })).toBeEnabled();
    const syllabus = within(panel).getByRole('region', { name: /Tu semana/ });
    expect(syllabus).toHaveTextContent('Estás acá');
    fireEvent.click(within(syllabus).getByRole('button', { name: /Acto 4/ }));
    fireEvent.click(within(syllabus).getByRole('button', { name: 'Empezar en el Acto 4' }));
    expect(within(syllabus).getByRole('alert')).toHaveTextContent(
      'Arrancás el Acto 4 como si hubieras hecho los anteriores. Tu progreso actual (Acto 2) se reinicia.',
    );
    fireEvent.click(within(syllabus).getByRole('button', { name: 'Cancelar' }));
    expect(within(syllabus).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('picking a course turns on its company notebook, with nothing else to choose', async () => {
    await openDocker();
    const login = screen.getByRole('dialog', { name: 'Inicio de sesión' });
    expect(login).toHaveTextContent('Notebook de Lumen');
    expect(within(login).queryByRole('radio')).not.toBeInTheDocument();
  });

  it('the login screen can go back to the catalog', async () => {
    await openDocker();
    fireEvent.click(screen.getByRole('button', { name: /Volver al catálogo/ }));
    expect(screen.getByRole('button', { name: 'Docker' })).toBeInTheDocument();
  });

  it('says so when the course cannot be loaded, and goes back to the catalog', async () => {
    const docker = COURSES['docker'];
    if (!docker) throw new Error('no Docker');
    vi.spyOn(docker, 'load').mockRejectedValueOnce(new Error('offline'));
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }));
    expect(screen.getByText('Encendiendo la notebook de Lumen…')).toBeInTheDocument();
    await loaded();
    expect(screen.getByRole('dialog', { name: 'No pudimos abrir el curso' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver al catálogo' }));
    expect(screen.getByRole('button', { name: 'Docker' })).toBeInTheDocument();
  });

  it('jumping to an act from the catalog saves the course there and opens it', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya uso Docker: empezar en el Acto 2' }));
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    wait(500);
    expect(screen.getByRole('list', { name: 'Notificaciones' })).toHaveTextContent(
      /Acto 2 — Error en el checkout\. Este acto asume/,
    );
  });

  it('the Playground opens after Act 3, at its own time', async () => {
    dockerCourse.jump(4);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Abrir playground' }));
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    wait(1500);
    expect(screen.getByRole('list', { name: 'Notificaciones' })).toHaveTextContent(
      'Playground: el mismo prod-01, sin misiones.',
    );
    expect(screen.getByRole('button', { name: /^Calendario: .* 09:30$/ })).toBeInTheDocument();
    fireEvent.doubleClick(desktopIcon('Primer Día'));
    expect(screen.getByRole('button', { name: 'Reiniciar el servidor' })).toBeInTheDocument();
  });

  it('logging out goes back to the catalog', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Menú de aplicaciones' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    // The Prologue already started: the catalog offers to go on with it.
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    expect(screen.getByRole('button', { name: 'Seguir en el Acto 1' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Escritorio' })).not.toBeInTheDocument();
  });
  it('a complete act: the catalog names the next one, and going on starts it (D249)', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Menú de aplicaciones' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    const file = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as {
      chapters: Record<string, { engine: { act: number; actDone: boolean } }>;
    };
    const docker = file.chapters['docker'];
    if (!docker) throw new Error('no saved progress');
    Object.assign(docker.engine, { act: 1, actDone: true });
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(file));
    // The page opens again with that save.
    cleanup();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Docker' }));
    expect(screen.getByText('Acto 1 completo. Sigue')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Empezar el Acto 2' }));
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    wait(1000);
    const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as typeof file;
    expect(saved.chapters['docker']?.engine).toMatchObject({ act: 2, actDone: false });
  });
  it('coming back to a started course, the clock goes on from where it was left', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Menú de aplicaciones' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    // Three simulated hours later, as saved.
    const file = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as {
      chapters: Record<string, { now: number }>;
    };
    const docker = file.chapters['docker'];
    if (!docker) throw new Error('no saved progress');
    docker.now += 3 * 60 * 60 * 1000;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(file));
    await goOnDocker(/^Seguir en el Acto/);
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    expect(screen.getByRole('button', { name: /^Calendario: .* 12:4\d$/ })).toBeInTheDocument();
  });
});

describe('desktop arrival (Prólogo)', () => {
  it('login screen first; messages do not run until logging in', async () => {
    await openDocker();
    expect(screen.getByRole('dialog', { name: 'Inicio de sesión' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Escritorio' })).not.toBeInTheDocument();
    wait(5000);
    expect(screen.queryByRole('list', { name: 'Notificaciones' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    wait(500);
    expect(screen.queryByRole('dialog', { name: 'Inicio de sesión' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Escritorio' })).toBeInTheDocument();
  });

  it('starts calm: no open windows and the icons on the desktop', async () => {
    await start();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(taskbar()).queryAllByRole('button')).toHaveLength(0);
    for (const name of ['Terminal', 'Navegador web', 'Charla', 'Primer Día']) {
      expect(desktopIcon(name)).toBeInTheDocument();
    }
  });

  it('seconds later Lucía arrives: notification and a badge on the panel chat icon', async () => {
    await start();
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();
    wait(4500);
    const notifications = screen.getByRole('list', { name: 'Notificaciones' });
    expect(within(notifications).getByText('Lucía')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir Charla (1 novedad)' })).toBeInTheDocument();
  });

  it('opening the chat, Lucía types and sends the Wiki link, which opens the browser', async () => {
    await start();
    wait(4500);
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Notificaciones' })).getByText('Lucía'),
    );
    const charla = screen.getByRole('dialog', { name: 'Charla' });
    expect(screen.queryByText('Lucía', { selector: '.notification strong' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();

    wait(1000);
    expect(within(charla).getByLabelText('Lucía está escribiendo')).toBeInTheDocument();
    wait(10000);
    expect(within(charla).queryByLabelText('Lucía está escribiendo')).toBeNull();
    // The job title only appears in the header, not in each message.
    expect(within(charla).getAllByText('Tech lead')).toHaveLength(1);

    fireEvent.click(
      within(charla).getByRole('link', {
        name: 'https://wiki.lumen.example/plataforma/onboarding',
      }),
    );
    const browser = screen.getByRole('dialog', { name: 'Navegador web' });
    expect(within(browser).getByRole('textbox', { name: 'Dirección' })).toHaveValue(
      'https://wiki.lumen.example/plataforma/onboarding',
    );
  });

  it('messages arriving with the chat in the background stay unread', async () => {
    await start();
    fireEvent.doubleClick(desktopIcon('Charla'));
    wait(1500);
    fireEvent.doubleClick(desktopIcon('Terminal'));
    wait(15000);
    expect(screen.getByRole('button', { name: 'Abrir Charla (3 novedades)' })).toBeInTheDocument();
    fireEvent.click(within(taskbar()).getByRole('button', { name: 'Charla' }));
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();
  });
});

describe('Charla with two people (Act 2)', () => {
  /** Starts Act 2 from the catalog's jump, logged in. */
  async function startAct2() {
    dockerCourse.jump(2);
    render(<App />);
    await goOnDocker(/^Seguir en el Acto/);
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    wait(500);
  }

  it('Caro writing in «Tickets» while Lucía’s chat is in front notifies; the notification opens Tickets', async () => {
    await startAct2();
    fireEvent.doubleClick(desktopIcon('Charla'));
    const charla = screen.getByRole('dialog', { name: 'Charla' });
    expect(
      within(charla).getByRole('region', { name: 'Conversación con Lucía' }),
    ).toBeInTheDocument();
    // Notifications leave after a while: look as each message arrives.
    const fromCaro = () =>
      within(screen.getByRole('list', { name: 'Notificaciones' })).queryAllByText(
        'Caro · Tickets',
        {
          selector: 'strong',
        },
      );
    for (let i = 0; i < 60 && fromCaro().length === 0; i++) wait(500);
    expect(fromCaro().length).toBeGreaterThan(0);
    fireEvent.click(fromCaro()[0] as HTMLElement);
    expect(
      within(charla).getByRole('region', { name: 'Conversación con Tickets' }),
    ).toBeInTheDocument();
  });

  it('a day separator opens each day’s messages', async () => {
    await startAct2();
    fireEvent.doubleClick(desktopIcon('Charla'));
    wait(30_000);
    const charla = screen.getByRole('dialog', { name: 'Charla' });
    expect(within(charla).getAllByRole('separator', { name: 'Hoy' })).toHaveLength(1);
  });

  it('the Manual groups its entries by act, newest act first', async () => {
    await startAct2();
    fireEvent.doubleClick(desktopIcon('Primer Día'));
    fireEvent.click(screen.getByRole('tab', { name: /^Manual/ }));
    const groups = screen
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
      .filter((t) => t?.startsWith('Acto') || t === 'Prólogo');
    expect(groups).toEqual(['Acto 1 — Reconocimiento', 'Prólogo']);
  });

  it('jumping to an act, the earlier acts’ entries are not new', async () => {
    await startAct2();
    fireEvent.doubleClick(desktopIcon('Primer Día'));
    fireEvent.click(screen.getByRole('tab', { name: /^Manual/ }));
    expect(screen.queryAllByRole('img', { name: 'nueva' })).toHaveLength(0);
  });
});

describe('windows', () => {
  it('opens an app by double-clicking its icon, only once', async () => {
    await start();
    fireEvent.doubleClick(desktopIcon('Navegador web'));
    fireEvent.doubleClick(desktopIcon('Navegador web'));
    expect(screen.getAllByRole('dialog', { name: 'Navegador web' })).toHaveLength(1);
    expect(within(taskbar()).getByRole('button', { name: 'Navegador web' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('the Terminal opens on the notebook, not on the server', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Terminal' }));
    expect(screen.getByRole('dialog', { name: 'dev@lumen-nb: ~' })).toBeInTheDocument();
  });

  it('Ctrl+Alt+T and its alternative Alt+T open another Terminal each', async () => {
    await start();
    fireEvent.keyDown(window, { key: 't', ctrlKey: true, altKey: true });
    fireEvent.keyDown(window, { key: 't', altKey: true });
    expect(screen.getAllByRole('dialog', { name: 'dev@lumen-nb: ~' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Abrir Terminal' })).toHaveAttribute(
      'title',
      'Terminal (Ctrl+Alt+T o Alt+T para otra ventana)',
    );
  });

  it('the fullscreen button enters fullscreen and locks the keyboard', async () => {
    const lock = vi.fn(() => Promise.resolve());
    const requestFullscreen = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'keyboard', {
      value: { lock, unlock: vi.fn() },
      configurable: true,
    });
    document.documentElement.requestFullscreen = requestFullscreen;
    try {
      await start();
      const button = screen.getByRole('button', { name: 'Pantalla completa' });
      expect(button.title).toMatch(/quedan dentro de la compu simulada/);
      await act(async () => {
        fireEvent.click(button);
        await Promise.resolve();
      });
      expect(requestFullscreen).toHaveBeenCalled();
      expect(lock).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator, 'keyboard');
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    }
  });

  it('opens apps from the menu, with search', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Menú de aplicaciones' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar aplicaciones' }), {
      target: { value: 'prim' },
    });
    const menu = screen.getByRole('dialog', { name: 'Aplicaciones' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Primer Día' }));
    expect(screen.queryByRole('dialog', { name: 'Aplicaciones' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Primer Día' })).toBeInTheDocument();
  });

  it('minimizes, restores and closes windows', async () => {
    await start();
    fireEvent.doubleClick(desktopIcon('Charla'));
    const charla = screen.getByRole('dialog', { name: 'Charla' });
    fireEvent.click(within(charla).getByRole('button', { name: 'Minimizar' }));
    expect(charla).not.toBeVisible();
    fireEvent.click(within(taskbar()).getByRole('button', { name: 'Charla' }));
    expect(charla).toBeVisible();
    fireEvent.click(within(charla).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog', { name: 'Charla' })).not.toBeInTheDocument();
  });

  it('the browser only knows the Lumen sites', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Navegador web' }));
    const browser = screen.getByRole('dialog', { name: 'Navegador web' });
    const address = within(browser).getByRole('textbox', { name: 'Dirección' });
    fireEvent.change(address, { target: { value: 'buscador.example' } });
    fireEvent.submit(address);
    expect(within(browser).getByText('Este sitio no existe en la simulación')).toBeInTheDocument();
    fireEvent.click(
      within(within(browser).getByLabelText('Marcadores')).getByRole('button', {
        name: 'Wiki · Onboarding',
      }),
    );
    expect(address).toHaveValue('https://wiki.lumen.example/plataforma/onboarding');
  });

  it('the panel clock opens the month calendar', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: /^Calendario/ }));
    const calendar = screen.getByRole('dialog', { name: 'Calendario' });
    expect(within(calendar).getAllByRole('columnheader')).toHaveLength(7);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Calendario' })).not.toBeInTheDocument();
  });

  it('Primer Día: the Primeros pasos checklist, and the Manual with its first entry', async () => {
    await start();
    wait(1500);
    expect(
      within(screen.getByRole('list', { name: 'Notificaciones' })).getByText('Primer Día'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir Primer Día (0/4)' })).toBeInTheDocument();
    fireEvent.doubleClick(desktopIcon('Primer Día'));
    const steps = within(screen.getByRole('list', { name: 'Pasos' })).getAllByRole('listitem');
    expect(steps).toHaveLength(4);
    fireEvent.click(screen.getByRole('tab', { name: /^Manual/ }));
    // Unlocked in this act and not read yet: marked as new until it is opened.
    fireEvent.click(screen.getByRole('button', { name: '¿Qué es Docker y para qué sirve? nueva' }));
    expect(
      screen.getByRole('article', { name: '¿Qué es Docker y para qué sirve?' }),
    ).toHaveTextContent('daemon');
    fireEvent.click(screen.getByRole('button', { name: '← Volver al índice' }));
    expect(
      screen.getByRole('button', { name: '¿Qué es Docker y para qué sirve?' }),
    ).toBeInTheDocument();
    // Opening the Manual is one of the four steps.
    fireEvent.click(screen.getByRole('tab', { name: 'Misión' }));
    expect(screen.getByRole('button', { name: 'Abrir Primer Día (1/4)' })).toBeInTheDocument();
  });

  it('the store makes real requests to prod-01, and the Wiki page renders from the repo', async () => {
    await start();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Navegador web' }));
    const browser = screen.getByRole('dialog', { name: 'Navegador web' });
    const bookmarks = within(browser).getByLabelText('Marcadores');
    fireEvent.click(within(bookmarks).getByRole('button', { name: 'Lumen · Tienda' }));
    expect(within(browser).getByRole('list', { name: 'Productos' })).toHaveTextContent(
      'Lámpara de escritorio Halo',
    );
    fireEvent.click(within(bookmarks).getByRole('button', { name: 'Wiki · Onboarding' }));
    expect(within(browser).getByRole('article', { name: 'Página de la wiki' })).toHaveTextContent(
      'Lo que todavía no tenemos',
    );
  });
});
