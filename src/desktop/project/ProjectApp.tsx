import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  createFile,
  deleteFile,
  diffProject,
  hasFile,
  isValidPath,
  renameFile,
  type Project,
} from '../../simulators/typescript/project';
import { CodeEditor } from './CodeEditor';
import { ConfirmDialog } from './ConfirmDialog';
import { DiffFiles } from './DiffFiles';
import { EditorSession, type Range } from './editorSession';
import { FileTree, type FileMark } from './FileTree';
import { Icon } from './icons';
import { ProblemList, TestList } from './ResultsPanel';
import { SearchPanel, type SearchQuery } from './SearchPanel';
import { hasFailed } from './testResults';
import { count, folderOf, nameOf } from './text';
import type {
  OpenRequest,
  Place,
  Problem,
  RequestedCheck,
  SaveStatus,
  TestFileResult,
  TypeEscapeNote,
} from './types';
import './project.css';

export interface OpenTabs {
  tabs: string[];
  active: string | null;
}

export interface ProjectAppProps {
  files: Project;
  /** Where the player started: what "Ver cambios" and the marks compare with. */
  baseline: Project;
  /** The last save, for the dot of the files not saved yet. */
  saved?: Project;
  /** The last version that passed everything, if there is one. */
  lastWorking?: Project;
  status: SaveStatus;
  problems: readonly Problem[];
  tests: readonly TestFileResult[];
  /** What the course asks of the code, over the tests. */
  checks?: readonly RequestedCheck[];
  /** `file > describe > test`: the tests the player saw failing for the right reason. */
  seenFailing?: readonly string[];
  /** Of those, the ones that have to fail for now: they are not a mistake of the player's. */
  expectedToFail?: readonly string[];
  escapes?: readonly TypeEscapeNote[];
  /** The compiler has looked at the code at least once (default: yes). */
  checked?: boolean;
  /** The last run in a sentence, over its details. */
  summary?: string | undefined;
  /** Opens a file, at a line if it has one (a hint). */
  openRequest?: OpenRequest;
  /** The files open at the start, for example the ones from before a reload. */
  initialTabs?: OpenTabs;
  /** Every change: each keystroke, and each file created, renamed, deleted or undone. */
  onChange: (files: Project) => void;
  onSave: () => void;
  /** Going back, when the course has more to do than changing the files. */
  onRestore?: (to: 'start' | 'last-working') => void;
  /** What is searched in the whole project, once the player stops typing. */
  onSearch?: (text: string) => void;
  onTabsChange?: (tabs: OpenTabs) => void;
}

type FileForm = { kind: 'new' | 'rename'; from: string; path: string; error?: string };
type Question = { kind: 'delete'; path: string } | { kind: 'undo-all' } | { kind: 'last-working' };

const NO_PROBLEMS: readonly Problem[] = [];
const SEARCH_MS = 600;
const PANEL = { min: 72, max: 480, step: 24, start: 176 };

/** A small code editor for a TypeScript project: files, search, changes, problems and tests. */
export function ProjectApp({
  files,
  baseline,
  saved = files,
  lastWorking,
  status,
  problems,
  tests,
  checks,
  seenFailing,
  expectedToFail = [],
  escapes,
  checked = true,
  summary,
  openRequest,
  initialTabs,
  onChange,
  onSave,
  onRestore,
  onSearch,
  onTabsChange,
}: ProjectAppProps) {
  const [open, setOpen] = useState<OpenTabs>(() => initialTabs ?? { tabs: [], active: null });
  const [range, setRange] = useState<Range | null>(null);
  const [showChanges, setShowChanges] = useState(false);
  const [side, setSide] = useState<'files' | 'search'>('files');
  const [query, setQuery] = useState<SearchQuery>({ text: '', caseSensitive: false, seq: 0 });
  const [form, setForm] = useState<FileForm | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [backOpen, setBackOpen] = useState(false);
  const [panel, setPanel] = useState<'problems' | 'tests'>(
    // After a reload: where the last run told what happened.
    status.kind === 'endless' ||
      status.kind === 'missing' ||
      (status.kind === 'problems' && problems.length === 0)
      ? 'tests'
      : 'problems',
  );
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelHeight, setPanelHeight] = useState(PANEL.start);
  const [session] = useState(() => new EditorSession());
  const root = useRef<HTMLDivElement>(null);

  // --- What the props ask for ---

  const [seenRequest, setSeenRequest] = useState<number | undefined>(undefined);
  if (openRequest && openRequest.seq !== seenRequest) {
    setSeenRequest(openRequest.seq);
    if (hasFile(files, openRequest.file)) {
      setOpen(withTab(open, openRequest.file));
      setShowChanges(false);
      setRange(openRequest.line === undefined ? null : { ...openRequest, line: openRequest.line });
    }
  }

  // When a run ends badly, the panel shows why.
  const [seenStatus, setSeenStatus] = useState(status.kind);
  if (status.kind !== seenStatus) {
    setSeenStatus(status.kind);
    if (status.kind === 'problems' || status.kind === 'missing' || status.kind === 'endless') {
      setPanel(status.kind === 'problems' && problems.length > 0 ? 'problems' : 'tests');
      setPanelOpen(true);
    } else if (status.kind === 'ok') setPanel('tests');
  }

  // --- Editing ---

  // Two edits can arrive before React draws the first one: each starts from the one before.
  const latest = useRef(files);
  useLayoutEffect(() => {
    latest.current = files;
  }, [files]);
  const change = (next: Project) => {
    latest.current = next;
    onChange(next);
  };
  useLayoutEffect(() => {
    session.listen((path, text) => {
      latest.current = { ...latest.current, [path]: text };
      onChange(latest.current);
    });
  }, [session, onChange]);

  // Files can go away from outside (an undo, the next mission): their tabs go with them.
  const tabs = open.tabs.filter((path) => hasFile(files, path));
  const active = open.active && tabs.includes(open.active) ? open.active : (tabs.at(-1) ?? null);
  const tabsKey = JSON.stringify({ tabs, active });
  const tellTabs = useRef(onTabsChange);
  useEffect(() => {
    tellTabs.current = onTabsChange;
  }, [onTabsChange]);
  useEffect(() => {
    tellTabs.current?.(JSON.parse(tabsKey) as OpenTabs);
  }, [tabsKey]);

  const tellSearch = useRef(onSearch);
  useEffect(() => {
    tellSearch.current = onSearch;
  }, [onSearch]);
  useEffect(() => {
    const text = query.text.trim();
    if (text === '') return;
    const timer = setTimeout(() => tellSearch.current?.(text), SEARCH_MS);
    return () => clearTimeout(timer);
  }, [query.text]);

  const openFile = (path: string, at: Range | null = null) => {
    if (!hasFile(files, path)) return;
    setOpen(withTab({ tabs, active }, path));
    setShowChanges(false);
    setRange(at);
  };
  const openPlace = ({ file, line, column }: { file: string } & Partial<Place>) => {
    openFile(file, line === undefined ? null : { line, ...(column ? { column } : {}) });
  };
  const closeTab = (path: string) => {
    const at = tabs.indexOf(path);
    const left = tabs.filter((tab) => tab !== path);
    setOpen({ tabs: left, active: path === active ? (left[at] ?? left.at(-1) ?? null) : active });
  };

  const submitForm = () => {
    if (!form) return;
    const typed = form.path.trim();
    const path = /\.[a-z]+$/i.test(typed) ? typed : `${typed}.ts`;
    const same = form.kind === 'rename' && path === form.from;
    if (same) return setForm(null);
    if (nameOf(typed) === '' || !isValidPath(path)) {
      return setForm({ ...form, error: 'Ese nombre no sirve. Probá con algo como src/precio.ts.' });
    }
    if (hasFile(files, path)) {
      return setForm({ ...form, error: 'Ya hay un archivo con ese nombre.' });
    }
    if (form.kind === 'new') {
      session.forget(path);
      change(createFile(latest.current, path));
      setOpen(withTab({ tabs, active }, path));
      setRange({ line: 1 });
    } else {
      session.rename(form.from, path);
      change(renameFile(latest.current, form.from, path));
      const moved = (tab: string) => (tab === form.from ? path : tab);
      setOpen({ tabs: tabs.map(moved), active: active && moved(active) });
    }
    setShowChanges(false);
    setForm(null);
  };

  const answer = (asked: Question) => {
    if (asked.kind === 'delete') {
      session.forget(asked.path);
      closeTab(asked.path);
      change(deleteFile(latest.current, asked.path));
    } else if (onRestore) onRestore(asked.kind === 'undo-all' ? 'start' : 'last-working');
    else if (asked.kind === 'undo-all') change(baseline);
    else if (lastWorking) change(lastWorking);
    setQuestion(null);
  };

  const askSearch = () => {
    const selected = session.selectedText();
    setQuery({ ...query, seq: query.seq + 1, ...(selected ? { text: selected } : {}) });
    setSide('search');
  };

  const save = () => {
    if (status.kind !== 'running') onSave();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && backOpen) setBackOpen(false);
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 's' && !e.shiftKey) save();
    else if (key === 'f' && e.shiftKey) askSearch();
    else if (key === 'f' && active && !showChanges) session.find();
    else return;
    e.preventDefault();
  };

  // --- What is shown ---

  const diff = useMemo(() => diffProject(baseline, files), [baseline, files]);
  const marks = useMemo(() => {
    const result = new Map<string, FileMark>();
    for (const { path, status: kind } of diff.files) {
      if (kind !== 'removed') result.set(path, { change: kind === 'changed' ? 'changed' : 'new' });
    }
    for (const { file } of problems) {
      if (!file) continue;
      const mark = result.get(file) ?? {};
      result.set(file, { ...mark, problems: (mark.problems ?? 0) + 1 });
    }
    return result;
  }, [diff, problems]);
  const activeProblems = useMemo(() => {
    const own = problems.filter((problem) => problem.file === active);
    return own.length > 0 ? own : NO_PROBLEMS;
  }, [problems, active]);
  const failedTests =
    tests.flatMap(({ file, tests: ran }) =>
      ran.filter(
        ({ status: ended, name }) =>
          ended === 'failed' && !expectedToFail.includes([file, ...name].join(' > ')),
      ),
    ).length +
    tests.filter((file) => file.errors.length > 0).length +
    (checks ?? []).filter((check) => check.broken).length;
  const missing = (checks ?? []).filter((check) => check.passed === false && !check.broken).length;
  const ran = tests.length > 0 || (checks ?? []).some((check) => check.passed);
  const allPassed =
    ran &&
    problems.length === 0 &&
    missing === 0 &&
    status.kind !== 'endless' &&
    !tests.some(hasFailed);
  const paths = useMemo(() => Object.keys(files), [files]);
  const canGoBack = lastWorking !== undefined && diffProject(lastWorking, files).files.length > 0;

  return (
    <div className="project" ref={root} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="project__main" inert={question !== null}>
        <div className="project__toolbar" role="toolbar" aria-label="Proyecto">
          <button
            type="button"
            className="project-button project-button--primary"
            title="Guardar y probar (Ctrl+S)"
            aria-disabled={status.kind === 'running'}
            onClick={save}
          >
            <Icon name="save" />
            Guardar y probar
          </button>
          <StatusChip
            status={status}
            onOpen={() => {
              setPanel(problems.length > 0 && status.kind === 'problems' ? 'problems' : 'tests');
              setPanelOpen(true);
            }}
          />
          <span className="project__gap" />
          <button
            type="button"
            className="project-button"
            aria-pressed={showChanges}
            title="Comparar con el código del principio"
            onClick={() => setShowChanges(!showChanges)}
          >
            <Icon name="changes" />
            <span className="project__label">Ver cambios</span>
            {diff.files.length > 0 && <b className="project-badge">{diff.files.length}</b>}
          </button>
          <div
            className="project__back"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setBackOpen(false);
            }}
          >
            <button
              type="button"
              className="project-button"
              aria-expanded={backOpen}
              title="Volver atrás"
              onClick={() => setBackOpen(!backOpen)}
            >
              <Icon name="back" />
              <span className="project__label">Volver atrás</span>
              <Icon name="down" />
            </button>
            {backOpen && (
              <div className="project__back-options">
                <button
                  type="button"
                  disabled={!canGoBack}
                  onClick={() => {
                    setBackOpen(false);
                    setQuestion({ kind: 'last-working' });
                  }}
                >
                  <strong>Volver a la última versión que compilaba</strong>
                  <span>
                    {lastWorking
                      ? canGoBack
                        ? 'La última que guardaste y que compilaba, con sus tests bien.'
                        : 'Ya estás en esa versión.'
                      : 'Todavía no guardaste ninguna que compile, con sus tests bien.'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={diff.files.length === 0}
                  onClick={() => {
                    setBackOpen(false);
                    setQuestion({ kind: 'undo-all' });
                  }}
                >
                  <strong>Deshacer todo</strong>
                  <span>
                    {diff.files.length > 0
                      ? 'El código como estaba al principio.'
                      : 'No cambiaste nada todavía.'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="project__body">
          <div className="project__side">
            <div className="project__side-tabs">
              <button
                type="button"
                aria-pressed={side === 'files'}
                onClick={() => setSide('files')}
              >
                Archivos
              </button>
              <button
                type="button"
                aria-pressed={side === 'search'}
                title="Buscar en todo el proyecto (Ctrl+Shift+F)"
                onClick={askSearch}
              >
                Buscar
              </button>
              {side === 'files' && (
                <span className="project__file-actions">
                  <button
                    type="button"
                    aria-label="Nuevo archivo"
                    title="Nuevo archivo"
                    onClick={() => {
                      const folder = active ? folderOf(active) : folderOf(paths[0] ?? '');
                      setForm({ kind: 'new', from: '', path: folder ? `${folder}/` : '' });
                    }}
                  >
                    <Icon name="add" />
                  </button>
                  <button
                    type="button"
                    aria-label={active ? `Renombrar ${nameOf(active)}` : 'Renombrar'}
                    title={active ? `Renombrar ${nameOf(active)} (F2)` : 'Renombrar'}
                    disabled={!active}
                    onClick={() => {
                      if (active) setForm({ kind: 'rename', from: active, path: active });
                    }}
                  >
                    <Icon name="rename" />
                  </button>
                  <button
                    type="button"
                    aria-label={active ? `Borrar ${nameOf(active)}` : 'Borrar'}
                    title={active ? `Borrar ${nameOf(active)} (Supr)` : 'Borrar'}
                    disabled={!active}
                    onClick={() => {
                      if (active) setQuestion({ kind: 'delete', path: active });
                    }}
                  >
                    <Icon name="remove" />
                  </button>
                </span>
              )}
            </div>
            {side === 'search' ? (
              <SearchPanel
                files={files}
                query={query}
                onQuery={setQuery}
                onOpen={(match, length) =>
                  openFile(match.file, {
                    line: match.line,
                    column: match.column,
                    endColumn: match.column + length,
                  })
                }
              />
            ) : (
              <>
                {form && (
                  <FileNameForm
                    key={`${form.kind}:${form.from}`}
                    form={form}
                    onType={(path) => setForm({ kind: form.kind, from: form.from, path })}
                    onSubmit={submitForm}
                    onCancel={() => setForm(null)}
                  />
                )}
                <FileTree
                  paths={paths}
                  marks={marks}
                  active={active}
                  onOpen={(path) => openFile(path)}
                  onRename={(path) => setForm({ kind: 'rename', from: path, path })}
                  onDelete={(path) => setQuestion({ kind: 'delete', path })}
                />
              </>
            )}
          </div>

          <div className="project__center">
            <FileTabs
              tabs={tabs}
              active={showChanges ? null : active}
              marks={marks}
              unsaved={tabs.filter((path) => files[path] !== saved[path])}
              onSelect={(path) => openFile(path)}
              onClose={closeTab}
              changes={
                showChanges
                  ? { files: diff.files.length, onClose: () => setShowChanges(false) }
                  : null
              }
            />
            {active !== null && (
              <CodeEditor
                session={session}
                path={active}
                text={files[active] ?? ''}
                problems={activeProblems}
                range={range}
                hidden={showChanges}
              />
            )}
            {showChanges ? (
              <div className="project__changes">
                {diff.files.length === 0 ? (
                  <p className="project__empty">
                    No cambiaste nada todavía: el código está como al principio.
                  </p>
                ) : (
                  <>
                    <p className="project__changes-total">
                      Cambiaste {count(diff.files.length, 'archivo', 'archivos')} desde el
                      principio.
                    </p>
                    <DiffFiles diff={diff} onOpen={(path) => openFile(path)} />
                  </>
                )}
              </div>
            ) : (
              active === null && (
                <div className="project__empty">
                  <p>Elegí un archivo de la lista para ver su código.</p>
                  <p>
                    <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>F</kbd> busca en todo el proyecto.
                  </p>
                </div>
              )
            )}

            <PanelResizer
              open={panelOpen}
              height={panelHeight}
              onResize={(height) => {
                // Never so tall that the code goes away.
                const room = (root.current?.clientHeight ?? 0) * 0.6 || PANEL.max;
                setPanelHeight(Math.min(Math.max(height, PANEL.min), Math.min(room, PANEL.max)));
              }}
            />
            <div
              className="project-results"
              style={{ '--panel-height': `${panelHeight}px` } as CSSProperties}
              data-open={panelOpen}
            >
              <div className="project-results__tabs">
                <button
                  type="button"
                  aria-expanded={panelOpen && panel === 'problems'}
                  onClick={() => {
                    setPanel('problems');
                    setPanelOpen(true);
                  }}
                >
                  Problemas
                  {problems.length > 0 && (
                    <b className="project-badge project-badge--error">{problems.length}</b>
                  )}
                </button>
                <button
                  type="button"
                  aria-expanded={panelOpen && panel === 'tests'}
                  onClick={() => {
                    setPanel('tests');
                    setPanelOpen(true);
                  }}
                >
                  Tests
                  {failedTests > 0 ? (
                    <b className="project-badge project-badge--error">{failedTests}</b>
                  ) : missing > 0 ? (
                    <b className="project-badge project-badge--missing">{missing}</b>
                  ) : (
                    allPassed && <b className="project-badge project-badge--ok">✓</b>
                  )}
                </button>
                <button
                  type="button"
                  className="project-results__toggle"
                  aria-label={panelOpen ? 'Achicar el panel' : 'Abrir el panel'}
                  title={panelOpen ? 'Achicar el panel' : 'Abrir el panel'}
                  onClick={() => setPanelOpen(!panelOpen)}
                >
                  <Icon name={panelOpen ? 'down' : 'up'} />
                </button>
              </div>
              {panelOpen && (
                <div className="project-results__content">
                  {summary && (
                    <p
                      className={`project-results__summary project-results__summary--${status.kind}`}
                    >
                      {summary}
                    </p>
                  )}
                  {panel === 'problems' ? (
                    <ProblemList
                      problems={problems}
                      checked={checked}
                      onOpen={openPlace}
                      {...(escapes ? { escapes } : {})}
                    />
                  ) : (
                    <TestList
                      tests={tests}
                      status={status}
                      hasTests={paths.some((path) => path.endsWith('.test.ts'))}
                      onOpen={openPlace}
                      {...(checks ? { checks } : {})}
                      {...(seenFailing ? { seenFailing } : {})}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {question && (
        <QuestionDialog
          question={question}
          files={files}
          target={question.kind === 'undo-all' ? baseline : (lastWorking ?? files)}
          onConfirm={() => answer(question)}
          onCancel={() => setQuestion(null)}
        />
      )}
    </div>
  );
}

function withTab({ tabs }: OpenTabs, path: string): OpenTabs {
  return { tabs: tabs.includes(path) ? tabs : [...tabs, path], active: path };
}

function StatusChip({ status, onOpen }: { status: SaveStatus; onOpen: () => void }) {
  const text = {
    idle: '',
    unsaved: 'Sin guardar',
    running: 'Probando…',
    ok: 'Todo bien',
    problems: status.kind === 'problems' ? count(status.count, 'problema', 'problemas') : '',
    missing:
      status.kind === 'missing' ? (status.count === 1 ? 'Falta 1' : `Faltan ${status.count}`) : '',
    endless: 'El código no terminaba',
  }[status.kind];
  const className = `project-status project-status--${status.kind}`;
  return (
    <span role="status">
      {status.kind === 'problems' || status.kind === 'missing' || status.kind === 'endless' ? (
        <button
          type="button"
          className={className}
          title={status.kind === 'missing' ? 'Ver qué falta' : 'Ver qué pasó'}
          onClick={onOpen}
        >
          {text}
        </button>
      ) : (
        text && <span className={className}>{text}</span>
      )}
    </span>
  );
}

function FileNameForm({
  form,
  onType,
  onSubmit,
  onCancel,
}: {
  form: FileForm;
  onType: (path: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Ready to type the name: the folder and the extension stay.
    const { value } = input.current ?? { value: '' };
    const start = value.lastIndexOf('/') + 1;
    const dot = value.indexOf('.', start);
    input.current?.focus();
    input.current?.setSelectionRange(start, dot < 0 ? value.length : dot);
  }, []);
  return (
    <form
      className="project-file-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
    >
      <label>
        {form.kind === 'new' ? 'Nuevo archivo' : `Nuevo nombre de ${nameOf(form.from)}`}
        <input
          ref={input}
          value={form.path}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={form.error !== undefined}
          onChange={(e) => onType(e.target.value)}
        />
      </label>
      {form.error && <p role="alert">{form.error}</p>}
      {form.kind === 'rename' && !form.error && (
        <p>Los imports que lo nombran no cambian solos: los vas a ver en Problemas.</p>
      )}
      <div>
        <button type="submit" className="project-button project-button--primary">
          {form.kind === 'new' ? 'Crear' : 'Renombrar'}
        </button>
        <button type="button" className="project-button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FileTabs({
  tabs,
  active,
  marks,
  unsaved,
  changes,
  onSelect,
  onClose,
}: {
  tabs: readonly string[];
  active: string | null;
  marks: ReadonlyMap<string, FileMark>;
  unsaved: readonly string[];
  changes: { files: number; onClose: () => void } | null;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const open = changes ? 'changes' : active;
  useEffect(() => {
    strip.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);
  if (tabs.length === 0 && !changes) return null;
  return (
    <div className="project-tabs" ref={strip} role="group" aria-label="Archivos abiertos">
      {tabs.map((path) => {
        const repeated = tabs.some((tab) => tab !== path && nameOf(tab) === nameOf(path));
        const broken = Boolean(marks.get(path)?.problems);
        return (
          <div
            key={path}
            className={`project-tab${broken ? ' project-tab--broken' : ''}`}
            data-active={path === active}
            title={path}
            onAuxClick={(e) => {
              if (e.button === 1) onClose(path);
            }}
          >
            <button
              type="button"
              aria-current={path === active}
              onClick={() => onSelect(path)}
              onKeyDown={(e) => {
                if (e.key === 'Delete') onClose(path);
              }}
            >
              {nameOf(path)}
              {repeated && <span className="project-tab__folder">{nameOf(folderOf(path))}</span>}
              {unsaved.includes(path) && (
                <span className="project-tab__unsaved" title="Sin guardar">
                  <span className="visually-hidden">, sin guardar</span>
                </span>
              )}
            </button>
            <button
              type="button"
              className="project-tab__close"
              aria-label={`Cerrar ${nameOf(path)}`}
              onClick={() => onClose(path)}
            >
              <Icon name="close" />
            </button>
          </div>
        );
      })}
      {changes && (
        <div className="project-tab" data-active="true">
          <button type="button" aria-current="true">
            Cambios
          </button>
          <button
            type="button"
            className="project-tab__close"
            aria-label="Cerrar los cambios"
            onClick={changes.onClose}
          >
            <Icon name="close" />
          </button>
        </div>
      )}
    </div>
  );
}

/** The line over the results: dragged, or moved with the arrows. */
function PanelResizer({
  open,
  height,
  onResize,
}: {
  open: boolean;
  height: number;
  onResize: (height: number) => void;
}) {
  const drag = useRef<{ y: number; height: number } | null>(null);
  if (!open) return null;
  return (
    <div
      className="project-resizer"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Alto del panel de resultados"
      aria-valuenow={Math.round(height)}
      aria-valuemin={PANEL.min}
      aria-valuemax={PANEL.max}
      tabIndex={0}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, height };
      }}
      onPointerMove={(e) => {
        if (drag.current) onResize(drag.current.height + drag.current.y - e.clientY);
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        onResize(height + (e.key === 'ArrowUp' ? PANEL.step : -PANEL.step));
      }}
    />
  );
}

function QuestionDialog({
  question,
  files,
  target,
  onConfirm,
  onCancel,
}: {
  question: Question;
  files: Project;
  target: Project;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (question.kind === 'delete') {
    return (
      <ConfirmDialog
        title={`¿Borrar ${nameOf(question.path)}?`}
        confirm="Borrar"
        onConfirm={onConfirm}
        onCancel={onCancel}
      >
        <p>Los archivos que lo importan van a dejar de andar.</p>
      </ConfirmDialog>
    );
  }
  const lost = diffProject(target, files).files;
  return (
    <ConfirmDialog
      title={
        question.kind === 'undo-all'
          ? '¿Deshacer todos tus cambios?'
          : '¿Volver a la última versión que compilaba?'
      }
      confirm={question.kind === 'undo-all' ? 'Deshacer todo' : 'Volver a esa versión'}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <p>
        {question.kind === 'undo-all'
          ? 'El código queda como estaba al principio. '
          : 'Perdés lo que cambiaste después. '}
        {lost.length === 1 ? 'Cambia' : 'Cambian'} {count(lost.length, 'archivo', 'archivos')}:
      </p>
      <ul>
        {lost.map((file) => (
          <li key={file.path}>{file.path}</li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}
