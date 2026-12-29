// @vitest-environment jsdom
/**
 * A second desktop, as small as it can be: a course with no terminal and no Docker, whose world
 * is one number and whose only app of its own is a button.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useCallback, useEffect, useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Company } from '../companies';
import type { Act, Chapter, Mission } from '../engine';
import { Chat } from './apps/Chat';
import { Guide } from './apps/Guide';
import { Desktop } from './Desktop';
import { TerminalIcon } from './icons';
import { jumpToAct } from './jumpToAct';
import { storage } from './storage';
import type { AppDefinition } from './types';
import { CHAT_APP, GUIDE_APP, useCourseStory, type StoryEvent } from './useCourseStory';
import { useMissions } from './useMissions';

interface World {
  now: number;
  count: number;
}
type ToyEvent = { type: 'edited' } | StoryEvent;
type ToyMission = Mission<World, ToyEvent>;

const START = Date.UTC(2026, 0, 5, 9);
const look = { initials: 'XX', color: '#000' };
const COMPANY: Company = {
  slug: 'toy',
  name: 'Toy',
  business: 'juguetes',
  color: '#000',
  machine: 'Notebook de Toy',
  user: 'dev',
  people: { ana: { id: 'ana', name: 'Ana', title: 'Tech lead', ...look } },
  channels: { team: { id: 'devs', name: 'Devs', subtitle: 'Todos', ...look } },
  sites: {},
};
const ana = (text: string, to?: string) => ({ from: 'ana', text, ...(to ? { to } : {}) });
const mission = (id: string, goal: number, manual: string): ToyMission => ({
  id,
  title: `Llegar a ${goal}`,
  type: 'repair',
  trigger: [ana(`Llevalo a ${goal}.`)],
  goal: `Que sea ${goal}`,
  complete: ({ world }) => world.count >= goal,
  hints: ['Probá', 'El botón', 'Apretalo'],
  closing: [ana('Listo.', 'devs')],
  manual: [manual],
});
const toyAct = (n: number, more: Partial<Act<World, ToyEvent>> = {}): Act<World, ToyEvent> => ({
  id: `act${n}`,
  title: `Acto ${n} — Parte ${n}`,
  initialState: () => ({ now: START, count: 0 }),
  transition: [],
  missions: [mission(`M${n}.1`, n, `entry${n}`)],
  closing: [],
  estimatedMinutes: 5,
  ...more,
});
const CHAPTER: Chapter<World, ToyEvent> = {
  slug: 'toy',
  title: 'Juguete',
  clock: (w) => w.now,
  acts: [
    toyAct(1, { manual: ['entry0'] }),
    toyAct(2, { intro: 'Al día siguiente', assumes: 'Asume `sumar`.', recap: [ana('Hola.')] }),
  ],
};
const END = { line: 'Terminaste.', catalog: 'Volver al catálogo', playground: 'Playground' };
const NO_STEPS = {};
const manualEntry = (id: string) => ({
  id,
  title: `Entrada ${id}`,
  body: 'Texto.',
  act: id === 'entry2' ? 1 : 0,
});

function ToyDesktop({ onLogout }: { onLogout: () => void }) {
  const [count, setCount] = useState(0);
  const world = { now: START, count };
  const missions = useMissions(CHAPTER, {
    world: () => world,
    now: () => START,
    storage: storage(),
  });
  // Reported once the new world is the one `world` returns.
  const { report } = missions;
  useEffect(() => report([{ type: 'edited' }]), [report, count]);
  const resetWorld = useCallback(
    (to: Act<World, ToyEvent>) => setCount(to.initialState().count),
    [],
  );
  const story = useCourseStory({
    chapter: CHAPTER,
    missions,
    company: COMPANY,
    lead: 'ana',
    world,
    resetWorld,
    manualEntry,
    stepApps: NO_STEPS,
    welcome: 'Bienvenida.',
    end: END,
    onLogout,
    restartOnOpen: false,
    fromOtherTab: false,
  });
  const apps: AppDefinition[] = [
    {
      id: 'editor',
      name: 'Editor',
      icon: TerminalIcon,
      defaultSize: { width: 300, height: 200 },
      onDesktop: true,
      render: () => (
        <button type="button" onClick={() => setCount((c) => c + 1)}>
          Sumar a {count}
        </button>
      ),
    },
    {
      ...CHAT_APP,
      render: () => (
        <Chat {...story.chat} placeholder="Seguí en el Editor" waitingText="Miralo primero." />
      ),
    },
    {
      ...GUIDE_APP,
      render: () => (
        <Guide
          {...story.guide}
          hintLevels={['Pista', 'Archivo', 'Solución']}
          restartConfirm="¿Volver? El código vuelve a como estaba."
        />
      ),
    },
  ];
  return <Desktop {...story.desktop} apps={apps} />;
}

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

function wait(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 250) act(() => vi.advanceTimersByTime(250));
}
const open = (name: string) =>
  fireEvent.doubleClick(
    within(screen.getByRole('list', { name: 'Escritorio' })).getByRole('button', { name }),
  );
const add = () => fireEvent.click(screen.getByRole('button', { name: /^Sumar/ }));
const notices = () => screen.getByRole('list', { name: 'Notificaciones' });

describe('a course with its own apps and world', () => {
  it('plays its first act: notices, chat, hints in its words, the Manual and the card', () => {
    render(<ToyDesktop onLogout={() => {}} />);
    wait(4500);
    expect(notices()).toHaveTextContent('Bienvenida.');
    expect(screen.getByRole('button', { name: 'Abrir Charla (1 novedad)' })).toBeInTheDocument();
    open('Charla');
    expect(screen.getByRole('button', { name: 'Abrir Charla' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Seguí en el Editor')).toBeInTheDocument();
    open('Primer Día');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ayuda' }));
    expect(screen.getByRole('list', { name: 'Ayuda' })).toHaveTextContent('Archivo');

    open('Editor');
    add();
    wait(5000);
    expect(notices()).toHaveTextContent('Nueva entrada en el Manual: Entrada entry1');
    expect(notices()).toHaveTextContent('Ana · Devs');
    expect(screen.getByRole('heading', { name: 'Acto 1 completo · Parte 1' })).toBeInTheDocument();
  });

  it('the next act starts with its own world, and restarting goes back to it', () => {
    render(<ToyDesktop onLogout={() => {}} />);
    open('Editor');
    add();
    wait(500);
    open('Primer Día');
    fireEvent.click(screen.getByRole('button', { name: /^Seguir: Acto 2/ }));
    expect(notices()).toHaveTextContent('Al día siguiente · Acto 2 — Parte 2');
    expect(screen.getByRole('button', { name: 'Sumar a 0' })).toBeInTheDocument();
    add();
    expect(screen.getByRole('button', { name: 'Sumar a 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar acto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, reiniciar' }));
    expect(screen.getByRole('button', { name: 'Sumar a 0' })).toBeInTheDocument();
  });

  it('coming back to a complete act starts the next one', () => {
    render(<ToyDesktop onLogout={() => {}} />);
    open('Editor');
    add();
    wait(500);
    cleanup();
    render(<ToyDesktop onLogout={() => {}} />);
    open('Primer Día');
    expect(screen.getByRole('heading', { name: 'Llegar a 2' })).toBeInTheDocument();
  });

  it('jumping to an act says what it assumes; the last one ends in the catalog', () => {
    const forgetWorld = vi.fn();
    jumpToAct(CHAPTER, 1, forgetWorld);
    expect(forgetWorld).toHaveBeenCalledOnce();
    const onLogout = vi.fn();
    render(<ToyDesktop onLogout={onLogout} />);
    expect(notices()).toHaveTextContent('Acto 2 — Parte 2. Asume sumar.');
    open('Editor');
    add();
    add();
    wait(500);
    open('Primer Día');
    expect(screen.getByText('Terminaste.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver al catálogo' }));
    expect(onLogout).toHaveBeenCalled();
  });
});
