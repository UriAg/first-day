import type { RunError } from '../../simulators/typescript/runtime/protocol';
import { hasFailed } from './testResults';
import { nameOf } from './text';
import type { Place, Problem, SaveStatus, TestFileResult } from './types';

type OpenPlace = (place: { file: string; line?: number; column?: number }) => void;

export function ProblemList({
  problems,
  onOpen,
}: {
  problems: readonly Problem[];
  onOpen: OpenPlace;
}) {
  if (problems.length === 0) {
    return <p className="project-results__empty">El compilador no encontró problemas.</p>;
  }
  return (
    <ul className="problem-list">
      {problems.map((problem, i) => {
        const { file, line, column } = problem;
        const text = (
          <>
            <span className="problem-list__place">
              {file ? `${file}:${line}:${column}` : 'Todo el proyecto'}
              <span className="problem-list__code">TS{problem.code}</span>
            </span>
            <span className="problem-list__message" lang="en">
              {problem.message}
            </span>
            {problem.explanation && (
              <span className="problem-list__explanation">{problem.explanation}</span>
            )}
          </>
        );
        return (
          <li key={i}>
            {file ? (
              <button type="button" onClick={() => onOpen({ file, line, column })}>
                {text}
              </button>
            ) : (
              <div>{text}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface TestListProps {
  tests: readonly TestFileResult[];
  status: SaveStatus;
  onOpen: OpenPlace;
}

export function TestList({ tests, status, onOpen }: TestListProps) {
  return (
    <div className="test-list">
      {status.kind === 'endless' && <EndlessNote at={status.at} onOpen={onOpen} />}
      {status.kind === 'unsaved' && tests.length > 0 && (
        <p className="project-results__note">
          Son los resultados de la última vez que guardaste. Guardá para probar lo nuevo.
        </p>
      )}
      {tests.length === 0 && status.kind !== 'endless' && (
        <p className="project-results__empty">
          {status.kind === 'running'
            ? 'Probando…'
            : 'Todavía no hay resultados. Tocá «Guardar y probar» para correr los tests.'}
        </p>
      )}
      {failedFirst(tests, hasFailed).map(({ file, tests: results, errors }) => {
        const passed = results.filter((test) => test.status === 'passed').length;
        const failed = hasFailed({ file, tests: results, errors });
        return (
          <section key={file} aria-label={file}>
            <button
              type="button"
              className={`test-list__file${failed ? ' test-list__file--failed' : ''}`}
              onClick={() => onOpen({ file })}
            >
              <Mark ok={!failed} />
              <span>{file}</span>
              <span className="test-list__count">
                {results.length === 0 ? 'no se pudo probar' : `${passed} de ${results.length}`}
              </span>
            </button>
            <ul>
              {errors.map((error, i) => (
                <li key={`error-${i}`}>
                  <Failure error={error} file={file} onOpen={onOpen} />
                </li>
              ))}
              {failedFirst(results, (test) => test.status === 'failed').map((test, i) => (
                <li key={i} className={`test-list__test test-list__test--${test.status}`}>
                  <span className="test-list__name">
                    <Mark ok={test.status === 'passed'} />
                    {test.name.join(' › ')}
                  </span>
                  {test.error && <Failure error={test.error} file={file} onOpen={onOpen} />}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** The panel is short: what has to be read goes on top. */
function failedFirst<T>(items: readonly T[], failed: (item: T) => boolean): T[] {
  return [...items.filter(failed), ...items.filter((item) => !failed(item))];
}

function EndlessNote({ at, onOpen }: { at: Place | undefined; onOpen: OpenPlace }) {
  return (
    <div className="project-results__note project-results__note--error">
      <strong>El código no terminaba, así que lo frenamos.</strong> Fijate si hay un bucle que nunca
      corta o una función que se llama a sí misma sin parar.
      {at && (
        <button type="button" className="test-list__link" onClick={() => onOpen(at)}>
          Ir a {nameOf(at.file)}:{at.line}
        </button>
      )}
    </div>
  );
}

function Failure({ error, file, onOpen }: { error: RunError; file: string; onOpen: OpenPlace }) {
  const place = error.at ?? { file };
  return (
    <button type="button" className="test-list__failure" onClick={() => onOpen(place)}>
      <span lang="en">
        {error.name}: {error.message}
      </span>
      {error.diff && (
        <span className="test-list__diff">
          {error.diff
            .split('\n')
            .filter((line) => line.trim() !== '')
            .map((line, i) => (
              <span key={i} className={diffClass(line)}>
                {`${line}\n`}
              </span>
            ))}
        </span>
      )}
      {error.at && (
        <span className="test-list__place">
          {error.at.file}:{error.at.line}
        </span>
      )}
    </button>
  );
}

const diffClass = (line: string) =>
  /^\s*-/.test(line) ? 'test-list__expected' : /^\s*\+/.test(line) ? 'test-list__received' : '';

function Mark({ ok }: { ok: boolean }) {
  return (
    <span className={`test-mark test-mark--${ok ? 'ok' : 'failed'}`}>
      <span aria-hidden="true">{ok ? '✓' : '✗'}</span>
      <span className="visually-hidden">{ok ? 'Pasó: ' : 'Falló: '}</span>
    </span>
  );
}
