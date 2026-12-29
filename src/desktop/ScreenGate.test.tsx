// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreenGate } from './ScreenGate';
import { screenKind } from './screenKind';

/** A window whose media queries answer as a device would. */
function fakeWindow(width: number, coarse: boolean, fine: boolean): Window {
  const answers: Record<string, boolean> = {
    '(pointer: coarse)': coarse,
    '(any-pointer: fine)': fine,
  };
  return {
    innerWidth: width,
    matchMedia: (query: string) => ({ matches: answers[query] ?? false }),
  } as unknown as Window;
}

describe('screenKind', () => {
  it('a touch screen without a mouse is a phone, whatever its width; a narrow computer window is narrow', () => {
    expect(screenKind(fakeWindow(390, true, false))).toBe('phone');
    expect(screenKind(fakeWindow(1180, true, false))).toBe('phone');
    expect(screenKind(fakeWindow(900, false, true))).toBe('narrow');
    expect(screenKind(fakeWindow(900, true, true))).toBe('narrow');
    expect(screenKind(fakeWindow(1280, false, true))).toBe('ok');
    expect(screenKind(undefined)).toBe('ok');
  });
});

const workspace = { tools: 'un editor', main: 'el Editor' };

describe('ScreenGate', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('on a phone it covers the app, which stays mounted and inert; the link can be copied', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    render(
      <ScreenGate workspace={workspace}>
        <button type="button">Detrás</button>
      </ScreenGate>,
    );
    const notice = screen.getByRole('dialog', { name: 'Tu primer día arranca en una computadora' });
    expect(notice).toHaveTextContent(window.location.host);
    expect(notice).toHaveTextContent('te pone frente a un editor, con tu equipo');
    expect(screen.getByText('Detrás').closest('[inert]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(screen.getByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
  });

  it('a wide computer window shows the app alone', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    render(
      <ScreenGate workspace={workspace}>
        <button type="button">Detrás</button>
      </ScreenGate>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Detrás').closest('[inert]')).toBeNull();
  });
});
