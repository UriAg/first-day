// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { diffProject } from '../../simulators/typescript/project';
import { costOf } from './diffView';
import { PullRequestView, type PullRequestViewProps } from './PullRequestView';

const before = { 'a.ts': '1\n2\n3\n4\n5\n', 'b.ts': 'x\n', 'c.ts': 'moved\n' };
const wide = diffProject(before, {
  'a.ts': 'one\n2\n3\n4\nfive\n',
  'b.ts': 'y\n',
  'c.ts': 'moved\n',
});
const narrow = diffProject(before, { ...before, 'b.ts': 'y\n' });

const props: PullRequestViewProps = {
  pullRequest: {
    number: 7,
    title: 'Un cambio',
    author: { name: 'Alguien' },
    description: 'Porque sí.',
    diff: narrow,
  },
  question: {
    text: '¿Qué cuesta más?',
    options: [
      { id: 'with', text: 'Con esto' },
      { id: 'without', text: 'Sin esto' },
    ],
  },
  stage: 'predict',
  onPredict: vi.fn(),
  onDecide: vi.fn(),
};

describe('a pull request', () => {
  it('asks for the prediction before it can be merged or closed', () => {
    const onPredict = vi.fn();
    render(<PullRequestView {...props} onPredict={onPredict} />);
    expect(screen.queryByRole('button', { name: 'Mergear' })).toBeNull();
    const send = screen.getByRole('button', { name: 'Es lo que creo' });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Sin esto' }));
    fireEvent.click(send);
    expect(onPredict).toHaveBeenCalledWith('without');
  });

  it('then decides, and the prediction does not change any more', () => {
    const onDecide = vi.fn();
    render(<PullRequestView {...props} stage="decide" prediction="with" onDecide={onDecide} />);
    expect(screen.getByRole('radio', { name: 'Con esto' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Sin esto' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(onDecide).toHaveBeenCalledWith('closed');
  });

  it('shows what the next request cost on both versions', () => {
    const result = {
      request: 'Otro pedido',
      merged: wide,
      closed: narrow,
      outcome: 'Costó más con esto.',
      tests: { merged: { passed: 4, total: 5 }, closed: { passed: 5, total: 5 } },
    };
    render(
      <PullRequestView
        {...props}
        stage="result"
        prediction="without"
        decision="closed"
        result={result}
      />,
    );
    const version = (name: string) => screen.getByRole('region', { name });
    expect(version('Con la pull request')).toHaveTextContent('2 archivos3 lugares6 líneas');
    expect(version('Sin la pull request')).toHaveTextContent('1 archivo1 lugar2 líneas');
    expect(version('Con la pull request')).toHaveTextContent('Pasan 4 de 5 tests');
    expect(version('Sin la pull request')).toHaveTextContent('Pasan los 5 tests');
    expect(within(version('Sin la pull request')).getByText('Tu decisión')).toBeInTheDocument();
    expect(screen.getByText(/Dijiste/)).toHaveTextContent('«Sin esto». Mirá qué pasó.');
    expect(screen.getByText(/Lo que pasó/)).toHaveTextContent('Costó más con esto.');
  });

  it('waits for the result', () => {
    render(<PullRequestView {...props} stage="result" decision="merged" />);
    expect(screen.getByRole('status')).toHaveTextContent('Probando');
  });
});

it('a renamed file is a place to go to, with no lines', () => {
  const diff = diffProject(before, { 'a.ts': before['a.ts'], 'b.ts': 'x\n', 'd.ts': 'moved\n' });
  expect(costOf(diff)).toEqual({ files: 1, places: 1, lines: 0 });
});
