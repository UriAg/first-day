// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

// xterm necesita canvas y medidas reales: en jsdom se reemplaza por un stub.
vi.mock('./terminal/Terminal', () => ({
  Terminal: () => <div aria-label="Terminal" />,
}));

beforeAll(() => {
  // jsdom no trae ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Avanza el reloj en pasos chicos, para que React corra los efectos que agendan lo que sigue. */
function wait(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 250) {
    act(() => {
      vi.advanceTimersByTime(250);
    });
  }
}
/** Elige Docker en el catálogo y prende la notebook de Lumen, sin iniciar sesión. */
function openDocker() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Empezar Docker' }));
}
/** Elige Docker e inicia sesión, como hace el usuario al entrar. */
function start() {
  openDocker();
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  wait(500);
}

const taskbar = () => screen.getByRole('toolbar', { name: 'Ventanas abiertas' });
const desktopIcon = (name: string) =>
  within(screen.getByRole('list', { name: 'Escritorio' })).getByRole('button', { name });

describe('catálogo de Primer Día', () => {
  it('muestra los cursos por tema, con su empresa; Docker disponible y el resto próximamente', () => {
    render(<App />);
    const contenedores = screen.getByRole('region', { name: 'Contenedores y orquestación' });
    const docker = within(contenedores).getByRole('article', { name: 'Docker' });
    expect(docker).toHaveTextContent('Lumen · tienda online');
    expect(within(docker).getByRole('button', { name: 'Empezar Docker' })).toBeEnabled();
    const kubernetes = within(contenedores).getByRole('article', { name: /Kubernetes/ });
    expect(kubernetes).toHaveTextContent('Próximamente');
    expect(within(kubernetes).queryByRole('button')).not.toBeInTheDocument();
    const diseno = screen.getByRole('region', { name: 'Diseño de software' });
    expect(
      within(diseno).getByRole('article', { name: /Arquitectura hexagonal/ }),
    ).toHaveTextContent('A definir');
  });

  it('al elegir un curso se prende la notebook de su empresa, sin elegir nada más', () => {
    openDocker();
    const login = screen.getByRole('dialog', { name: 'Inicio de sesión' });
    expect(login).toHaveTextContent('Notebook de Lumen');
    expect(within(login).queryByRole('radio')).not.toBeInTheDocument();
  });

  it('desde el inicio de sesión se puede volver al catálogo', () => {
    openDocker();
    fireEvent.click(screen.getByRole('button', { name: /Volver al catálogo/ }));
    expect(screen.getByRole('button', { name: 'Empezar Docker' })).toBeInTheDocument();
  });

  it('cerrar sesión vuelve al catálogo', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Menú de aplicaciones' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(screen.getByRole('button', { name: 'Empezar Docker' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Escritorio' })).not.toBeInTheDocument();
  });
});

describe('llegada al escritorio (Prólogo)', () => {
  it('primero la pantalla de inicio de sesión; los mensajes no corren hasta entrar', () => {
    openDocker();
    expect(screen.getByRole('dialog', { name: 'Inicio de sesión' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Escritorio' })).not.toBeInTheDocument();
    wait(5000);
    expect(screen.queryByRole('list', { name: 'Notificaciones' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    wait(500);
    expect(screen.queryByRole('dialog', { name: 'Inicio de sesión' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Escritorio' })).toBeInTheDocument();
  });

  it('arranca tranquilo: sin ventanas abiertas y con los íconos en el escritorio', () => {
    start();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(taskbar()).queryAllByRole('button')).toHaveLength(0);
    for (const name of ['Terminal', 'Navegador web', 'Charla', 'Primer Día']) {
      expect(desktopIcon(name)).toBeInTheDocument();
    }
  });

  it('a los segundos llega Lucía: notificación y aviso en el ícono de Charla del panel', () => {
    start();
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();
    wait(3000);
    const notifications = screen.getByRole('list', { name: 'Notificaciones' });
    expect(within(notifications).getByText('Lucía')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir Charla (1 novedad)' })).toBeInTheDocument();
  });

  it('al abrir Charla, Lucía escribe y manda el link a la Wiki, que abre el Navegador', () => {
    start();
    wait(3000);
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Notificaciones' })).getByText('Lucía'),
    );
    const charla = screen.getByRole('dialog', { name: 'Charla' });
    expect(screen.queryByText('Lucía', { selector: '.notificacion strong' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();

    wait(1000);
    expect(within(charla).getByLabelText('Lucía está escribiendo')).toBeInTheDocument();
    wait(10000);
    expect(within(charla).queryByLabelText('Lucía está escribiendo')).toBeNull();
    // El cargo va solo en la cabecera, no en cada mensaje.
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

  it('los mensajes que llegan con Charla en segundo plano quedan sin leer', () => {
    start();
    fireEvent.doubleClick(desktopIcon('Charla'));
    wait(1500);
    fireEvent.doubleClick(desktopIcon('Terminal'));
    wait(10000);
    expect(screen.getByRole('button', { name: 'Abrir Charla (3 novedades)' })).toBeInTheDocument();
    fireEvent.click(within(taskbar()).getByRole('button', { name: 'Charla' }));
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();
  });
});

describe('ventanas', () => {
  it('abre una app con doble clic en su ícono, una sola vez', () => {
    start();
    fireEvent.doubleClick(desktopIcon('Navegador web'));
    fireEvent.doubleClick(desktopIcon('Navegador web'));
    expect(screen.getAllByRole('dialog', { name: 'Navegador web' })).toHaveLength(1);
    expect(within(taskbar()).getByRole('button', { name: 'Navegador web' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('el título de la Terminal muestra la sesión en prod-01', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Terminal' }));
    expect(screen.getByRole('dialog', { name: 'dev@prod-01: ~' })).toBeInTheDocument();
  });

  it('abre apps desde el menú, con búsqueda', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Menú de aplicaciones' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar aplicaciones' }), {
      target: { value: 'prim' },
    });
    const menu = screen.getByRole('dialog', { name: 'Aplicaciones' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Primer Día' }));
    expect(screen.queryByRole('dialog', { name: 'Aplicaciones' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Primer Día' })).toBeInTheDocument();
  });

  it('minimiza, restaura y cierra ventanas', () => {
    start();
    fireEvent.doubleClick(desktopIcon('Charla'));
    const charla = screen.getByRole('dialog', { name: 'Charla' });
    fireEvent.click(within(charla).getByRole('button', { name: 'Minimizar' }));
    expect(charla).not.toBeVisible();
    fireEvent.click(within(taskbar()).getByRole('button', { name: 'Charla' }));
    expect(charla).toBeVisible();
    fireEvent.click(within(charla).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog', { name: 'Charla' })).not.toBeInTheDocument();
  });

  it('el navegador solo conoce los sitios de Lumen', () => {
    start();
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

  it('el reloj del panel abre el calendario del mes', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: /^Calendario/ }));
    const calendar = screen.getByRole('dialog', { name: 'Calendario' });
    expect(within(calendar).getAllByRole('columnheader')).toHaveLength(7);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Calendario' })).not.toBeInTheDocument();
  });

  it('la guía Primer Día cambia entre Mapa y Manual', () => {
    start();
    fireEvent.doubleClick(desktopIcon('Primer Día'));
    fireEvent.click(screen.getByRole('tab', { name: 'Manual' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('manual');
  });
});
