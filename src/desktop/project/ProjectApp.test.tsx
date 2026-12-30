// @vitest-environment jsdom
import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ProjectApp, type ProjectAppProps } from './ProjectApp';
import type { Problem, TestFileResult } from './types';

beforeAll(() => {
  // jsdom does not lay out text; CodeMirror asks for its rectangles.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

const start = {
  'src/cart/total.ts': 'export const cap = 5000;\nexport const total = 1;\n',
  'src/cart/view.ts': "import { cap } from './total';\nconsole.log(cap);\n",
  'src/money.ts': 'export const pesos = 1;\n',
};

/** The app with a parent that keeps the files, as a course does. */
function Harness({
  onFiles,
  ...props
}: Partial<ProjectAppProps> & { onFiles?: (f: object) => void }) {
  const [files, setFiles] = useState(props.files ?? start);
  return (
    <ProjectApp
      baseline={start}
      status={{ kind: 'unsaved' }}
      problems={[]}
      tests={[]}
      onSave={() => undefined}
      {...props}
      files={files}
      onChange={(next) => {
        setFiles(next);
        onFiles?.(next);
      }}
    />
  );
}

const openFile = (name: string) =>
  fireEvent.click(
    screen.getByRole('treeitem', { name: new RegExp(`^${name}`) }).firstChild as Element,
  );
const moneyOpen = (onChange: ProjectAppProps['onChange']): Omit<ProjectAppProps, 'files'> => ({
  baseline: start,
  status: { kind: 'unsaved' },
  problems: [],
  tests: [],
  onChange,
  onSave: () => undefined,
  initialTabs: { tabs: ['src/money.ts'], active: 'src/money.ts' },
});
const editor = () => {
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement);
  if (!view) throw new Error('No editor');
  return view;
};
const typeAtStart = (text: string) =>
  act(() => editor().dispatch({ changes: { from: 0, insert: text }, userEvent: 'input' }));
const code = () => editor().state.doc.toString();

describe('editing', () => {
  it('tells every change, and keeps the undo of each file when switching tabs', () => {
    const onFiles = vi.fn();
    render(<Harness onFiles={onFiles} />);
    openFile('total.ts');
    typeAtStart('a');
    typeAtStart('b');
    expect(onFiles).toHaveBeenCalledTimes(2);
    expect(onFiles.mock.lastCall?.[0]).toMatchObject({
      'src/cart/total.ts': `ba${start['src/cart/total.ts']}`,
      'src/money.ts': start['src/money.ts'],
    });

    openFile('money.ts');
    expect(code()).toBe(start['src/money.ts']);
    act(() => void undo(editor()));
    expect(code()).toBe(start['src/money.ts']);

    fireEvent.click(screen.getByRole('button', { name: /^total\.ts/ }));
    act(() => void (undo(editor()) && undo(editor())));
    expect(code()).toBe(start['src/cart/total.ts']);
  });

  it('does not lose what is typed while an older edit comes back', () => {
    const onChange = vi.fn();
    const props = moneyOpen(onChange);
    const { rerender } = render(<ProjectApp {...props} files={start} />);
    typeAtStart('a');
    typeAtStart('b');
    rerender(<ProjectApp {...props} files={onChange.mock.calls[0]?.[0]} />);
    expect(code()).toMatch(/^ba/);
    rerender(<ProjectApp {...props} files={onChange.mock.calls[1]?.[0]} />);
    expect(code()).toMatch(/^ba/);
  });

  it('shows a change made outside, without telling it back', () => {
    const onChange = vi.fn();
    const props = moneyOpen(onChange);
    const { rerender } = render(<ProjectApp {...props} files={start} />);
    rerender(<ProjectApp {...props} files={{ ...start, 'src/money.ts': 'solved' }} />);
    expect(code()).toBe('solved');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('saves with Ctrl+S, but not while it is running', () => {
    const onSave = vi.fn();
    const { rerender } = render(<Harness onSave={onSave} />);
    fireEvent.keyDown(screen.getByRole('tree'), { key: 's', ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
    rerender(<Harness onSave={onSave} status={{ kind: 'running' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('opens a file at a line when asked, and again with a new seq', () => {
    const request = { file: 'src/cart/total.ts', line: 2, seq: 1 };
    const { rerender } = render(<Harness openRequest={request} />);
    const line = () => editor().state.doc.lineAt(editor().state.selection.main.head).number;
    expect(line()).toBe(2);
    openFile('money.ts');
    rerender(<Harness openRequest={request} />);
    expect(code()).toBe(start['src/money.ts']);
    rerender(<Harness openRequest={{ ...request, seq: 2 }} />);
    expect(code()).toBe(start['src/cart/total.ts']);
    expect(line()).toBe(2);
  });
});

describe('files', () => {
  it('creates one in the folder of the open one, and adds the extension', () => {
    const onFiles = vi.fn();
    render(<Harness onFiles={onFiles} />);
    openFile('total.ts');
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo archivo' }));
    const input = screen.getByRole('textbox', { name: /Nuevo archivo/ });
    expect(input).toHaveValue('src/cart/');
    fireEvent.change(input, { target: { value: 'src/money.ts' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ya hay un archivo');
    expect(onFiles).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'src/cart/cap' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear' }));
    expect(onFiles.mock.lastCall?.[0]).toHaveProperty(['src/cart/cap.ts'], '');
    expect(screen.getByRole('treeitem', { name: 'cap.ts, nuevo' })).toBeInTheDocument();
  });

  it('renames one with its tab and its undo', () => {
    const onFiles = vi.fn();
    render(<Harness onFiles={onFiles} />);
    openFile('money.ts');
    typeAtStart('x');
    fireEvent.click(screen.getByRole('button', { name: 'Renombrar money.ts' }));
    const input = screen.getByRole('textbox', { name: /Nuevo nombre/ });
    fireEvent.change(input, { target: { value: 'src/pesos.ts' } });
    fireEvent.submit(input);
    expect(Object.keys(onFiles.mock.lastCall?.[0] as object)).toContain('src/pesos.ts');
    act(() => void undo(editor()));
    expect(onFiles.mock.lastCall?.[0]).toHaveProperty(['src/pesos.ts'], start['src/money.ts']);
  });

  it('asks before deleting, undoing all or going back', () => {
    const onFiles = vi.fn();
    const working = { ...start, 'src/money.ts': 'worked' };
    render(<Harness onFiles={onFiles} lastWorking={working} />);
    openFile('money.ts');
    fireEvent.click(screen.getByRole('button', { name: 'Borrar money.ts' }));
    const cancel = within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Cancelar',
    });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(onFiles).not.toHaveBeenCalled();

    const choose = (option: RegExp, confirm: string) => {
      fireEvent.click(screen.getByRole('button', { name: 'Volver atrás' }));
      fireEvent.click(screen.getByRole('button', { name: option }));
      fireEvent.click(screen.getByRole('button', { name: confirm }));
    };
    typeAtStart('x');
    choose(/^Volver a la última versión/, 'Volver a esa versión');
    expect(onFiles.mock.lastCall?.[0]).toEqual(working);
    expect(code()).toBe('worked');
    choose(/^Deshacer todo/, 'Deshacer todo');
    expect(onFiles.mock.lastCall?.[0]).toEqual(start);
  });

  it('walks the tree with the arrows', () => {
    render(<Harness />);
    const item = (name: string) => screen.getByRole('treeitem', { name });
    item('src').focus();
    fireEvent.keyDown(item('src'), { key: 'ArrowDown' });
    expect(item('cart')).toHaveFocus();
    fireEvent.keyDown(item('cart'), { key: 'ArrowLeft' });
    expect(screen.queryByRole('treeitem', { name: 'total.ts' })).toBeNull();
    fireEvent.keyDown(item('cart'), { key: 'ArrowDown' });
    fireEvent.keyDown(item('money.ts'), { key: 'Enter' });
    expect(code()).toBe(start['src/money.ts']);
  });
});

describe('search and changes', () => {
  it('searches the project and opens the match selected', () => {
    render(<Harness />);
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'F', ctrlKey: true, shiftKey: true });
    const box = screen.getByRole('searchbox');
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: 'cap' } });
    expect(screen.getByText('3 resultados en 2 archivos')).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('region', { name: 'src/cart/view.ts' })).getAllByRole(
        'button',
      )[1] as Element,
    );
    const { state } = editor();
    expect(state.sliceDoc(state.selection.main.from, state.selection.main.to)).toBe('cap');
    expect(state.doc.lineAt(state.selection.main.from).number).toBe(2);
  });

  it('shows what is in no commit yet, one file at a time', () => {
    render(<Harness files={{ ...start, 'src/money.ts': 'export const pesos = 2;\n' }} />);
    fireEvent.click(screen.getByRole('button', { name: /^Cambios/ }));
    fireEvent.click(screen.getByRole('button', { name: /^M.*money\.ts/ }));
    const file = screen.getByRole('region', { name: 'src/money.ts' });
    expect(file).toHaveTextContent('Sacada: export const pesos = 1;');
    expect(file).toHaveTextContent('Agregada: export const pesos = 2;');
  });
});

it('what is of another team is read, and neither edited nor deleted', () => {
  const why = 'La lleva otro equipo.';
  render(
    <Harness files={start} others={{ files: { 'web/main.js': 'boot();\n' }, why: () => why }} />,
  );
  fireEvent.click(
    screen.getByRole('treeitem', { name: 'web, solo lectura' }).firstChild as Element,
  );
  fireEvent.click(screen.getByRole('treeitem', { name: /^main\.js/ }).firstChild as Element);
  expect(screen.getByText(why)).toBeInTheDocument();
  expect(editor().state.readOnly).toBe(true);
  expect(screen.getByRole('button', { name: 'Borrar main.js' })).toBeDisabled();
});

describe('results', () => {
  const problem: Problem = {
    file: 'src/cart/total.ts',
    line: 2,
    column: 14,
    endLine: 2,
    endColumn: 19,
    code: 2322,
    message: "Type 'string' is not assignable to type 'number'.",
    explanation: 'Le das un texto a algo que espera un número.',
  };
  const tests: TestFileResult[] = [
    {
      file: 'src/cart/total.test.ts',
      errors: [],
      tests: [
        { name: ['total', 'adds'], status: 'passed' },
        {
          name: ['total', 'caps'],
          status: 'failed',
          error: {
            name: 'AssertionError',
            message: 'expected 1 to be 2',
            stack: [],
            at: { file: 'src/cart/view.ts', line: 2, column: 1 },
          },
        },
      ],
    },
  ];

  it('explains a compiler error, marks its file and goes to its line', async () => {
    render(<Harness problems={[problem]} status={{ kind: 'problems', count: 1 }} />);
    expect(screen.getByRole('treeitem', { name: 'total.ts, 1 problema' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /TS2322.*Le das un texto/ }));
    const { state } = editor();
    expect(state.doc.lineAt(state.selection.main.head).number).toBe(2);
    await waitFor(() =>
      expect(document.querySelector('.cm-lintRange-error')).toHaveTextContent('total'),
    );
  });

  it('shows the failed tests when a run ends badly, and goes to the place', () => {
    const { rerender } = render(<Harness status={{ kind: 'running' }} />);
    rerender(<Harness status={{ kind: 'problems', count: 1 }} tests={tests} />);
    expect(screen.getByText('1 de 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /expected 1 to be 2/ }));
    expect(code()).toBe(start['src/cart/view.ts']);
  });

  it('says that the code did not end', () => {
    render(
      <Harness
        status={{ kind: 'endless' }}
        tests={[{ file: 'src/a.test.ts', tests: [], errors: [] }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'El código no terminaba' }));
    expect(screen.getByText(/así que lo frenamos/)).toBeInTheDocument();
    // The file it was in has no failures, and it did not pass either.
    expect(
      screen.getByRole('button', { name: /Falló.*a\.test\.ts.*no se pudo probar/ }),
    ).toBeVisible();
  });
});
