// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CourseSession, type LostState } from './CourseSession';

// jsdom has no Web Locks: the course opens with no check of other tabs (e2e covers them).
const lost = (check: () => boolean): LostState => ({
  check,
  title: 'No encontramos tu código',
  text: 'El navegador no lo guardó.',
});
const desktop = vi.fn(({ restartOnOpen }: { restartOnOpen: boolean }) => (
  <p>{restartOnOpen ? 'De nuevo' : 'Escritorio'}</p>
));
const session = (state: LostState, playground = false) => (
  <CourseSession slug="toy" lost={state} playground={playground} onLogout={() => {}}>
    {desktop}
  </CourseSession>
);

describe('a course’s session', () => {
  it('opens the desktop when nothing is missing', () => {
    render(session(lost(() => false)));
    expect(screen.getByText('Escritorio')).toBeInTheDocument();
    expect(desktop).toHaveBeenLastCalledWith({ restartOnOpen: false, fromOtherTab: false });
  });

  it.each([
    ['Reiniciar el acto', 'De nuevo'],
    ['Seguir igual', 'Escritorio'],
  ])('with the state missing, the course says what is, and «%s» opens it', (button, shown) => {
    render(session(lost(() => true)));
    const notice = screen.getByRole('dialog', { name: 'No encontramos tu código' });
    expect(notice).toHaveTextContent('El navegador no lo guardó.');
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.getByText(shown)).toBeInTheDocument();
  });

  it('the Playground does not depend on an act: nothing is asked', () => {
    render(
      session(
        lost(() => true),
        true,
      ),
    );
    expect(screen.getByText('Escritorio')).toBeInTheDocument();
  });
});
