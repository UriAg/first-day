import type { RunError } from '../../simulators/typescript/runtime/protocol';
import { inline } from '../apps/markdownText';
import { hasFailed } from './testResults';
import { count, nameOf } from './text';
import type {
  Place,
  Problem,
  RequestedCheck,
  SaveStatus,
  TestFileResult,
  TypeEscapeNote,
} from './types';

type OpenPlace = (place: { file: string; line?: number; column?: number }) => void;

export function ProblemList({
  problems,
  escapes = [],
  checked,
  onOpen,
}: {
  problems: readonly Problem[];
  escapes?: readonly TypeEscapeNote[];
  /** The compiler has looked at the code at least once. */
  checked: boolean;
  onOpen: OpenPlace;
}) {
  return (
    <>
      {problems.length > 0 ? (
        <Problems problems={problems} onOpen={onOpen} />
      ) : (
        <p className="project-results__empty">
          {checked
            ? 'El compilador no encontró problemas.'
            : 'Acá vas a ver lo que diga el compilador cuando toques «Guardar y probar».'}
        </p>
      )}
      {escapes.length > 0 && <Escapes escapes={escapes} onOpen={onOpen} />}
    </>
  );
}

function Escapes({ escapes, onOpen }: { escapes: readonly TypeEscapeNote[]; onOpen: OpenPlace }) {
  return (
    <div className="project-results__note">
      Le pediste al compilador que no mire {count(escapes.length, 'línea', 'líneas')}. No es un
      error.
      <ul className="escape-list">
        {escapes.map((escape) => (
          <li key={`${escape.file}:${escape.line}:${escape.column}`}>
            <button type="button" className="test-list__link" onClick={() => onOpen(escape)}>
              {nameOf(escape.file)}:{escape.line}
            </button>{' '}
            <code>{escape.text}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Problems({ problems, onOpen }: { problems: readonly Problem[]; onOpen: OpenPlace }) {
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
              <span className="problem-list__explanation">{inline(problem.explanation)}</span>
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
  checks?: readonly RequestedCheck[];
  /** `file > describe > test`: the ones the player saw failing for the right reason. */
  seenFailing?: readonly string[];
  /** The project has test files. */
  hasTests?: boolean;
  status: SaveStatus;
  onOpen: OpenPlace;
}

const REQUESTED = 'Lo que pidieron';

export function TestList({
  tests,
  checks = [],
  seenFailing = [],
  hasTests = true,
  status,
  onOpen,
}: TestListProps) {
  const groups = [...new Set(checks.map(({ group = REQUESTED }) => group))];
  return (
    <div className="test-list">
      {status.kind === 'endless' && <EndlessNote at={status.at} onOpen={onOpen} />}
      {status.kind === 'unsaved' && (tests.length > 0 || checks.some((c) => c.passed !== null)) && (
        <p className="project-results__note">
          Son los resultados de la última vez que guardaste. Guardá para probar lo nuevo.
        </p>
      )}
      {groups.map((group) => (
        <section key={group} aria-label={group}>
          <h3 className="test-list__group">{inline(group)}</h3>
          <ul>
            {failedFirst(
              checks.filter((check) => (check.group ?? REQUESTED) === group),
              (check) => check.passed === false,
            ).map((check) => (
              <CheckLine key={check.id} check={check} />
            ))}
          </ul>
        </section>
      ))}
      {tests.length === 0 && status.kind !== 'endless' && (
        <p className="project-results__empty">
          {status.kind === 'running'
            ? 'Probando…'
            : hasTests
              ? 'Todavía no hay resultados. Tocá «Guardar y probar» para correr los tests.'
              : 'Este proyecto todavía no tiene tests.'}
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
                    {seenFailing.includes([file, ...test.name].join(' > ')) && (
                      <span className="test-list__seen">Lo viste fallar</span>
                    )}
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

function CheckLine({ check: { label, passed, broken, detail } }: { check: RequestedCheck }) {
  const state = passed === null ? 'pending' : passed ? 'passed' : broken ? 'failed' : 'missing';
  return (
    <li className={`test-list__test test-list__test--${state}`}>
      <span className="test-list__name">
        {passed === null ? (
          <span className="test-mark">
            <span aria-hidden="true">○</span>
            <span className="visually-hidden">Sin probar: </span>
          </span>
        ) : (
          <Mark ok={passed} missing={state === 'missing'} />
        )}
        <span>
          {inline(label)}
          {detail && <span className="test-list__detail">{inline(detail)}</span>}
        </span>
      </span>
    </li>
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

function Mark({ ok, missing = false }: { ok: boolean; missing?: boolean }) {
  return (
    <span className={`test-mark test-mark--${ok ? 'ok' : missing ? 'missing' : 'failed'}`}>
      <span aria-hidden="true">{ok ? '✓' : '✗'}</span>
      <span className="visually-hidden">{ok ? 'Pasó: ' : missing ? 'Falta: ' : 'Falló: '}</span>
    </span>
  );
}
