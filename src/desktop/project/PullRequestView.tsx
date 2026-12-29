import { useId, useRef, useState } from 'react';
import type { ProjectDiff } from '../../simulators/typescript/project';
import { Markdown } from '../apps/Markdown';
import { DiffCount, DiffFiles } from './DiffFiles';
import { costOf, type ChangeCost } from './diffView';
import { count } from './text';
import './project.css';

export type PullRequestDecision = 'merged' | 'closed';

export interface PullRequest {
  number: number;
  title: string;
  author: { name: string; color?: string };
  /** Markdown. */
  description: string;
  diff: ProjectDiff;
}

export interface TestCount {
  passed: number;
  total: number;
}
export type PullRequestTests = { merged?: TestCount; closed?: TestCount };

export interface PullRequestResult {
  /** The request that arrived, in one sentence. */
  request: string;
  /** What that request took on each version. */
  merged: ProjectDiff;
  closed: ProjectDiff;
  /** Instead of counting the lines of the diffs. */
  cost?: { merged: ChangeCost; closed: ChangeCost };
  /** The tests of each version, with the request in it. */
  tests?: PullRequestTests;
  /** What came of the prediction: "Menos archivos en la que no la tiene: 2 contra 3." */
  outcome?: string;
  /** What to take from it. Markdown. */
  conclusion?: string;
}

export interface PullRequestViewProps {
  pullRequest: PullRequest;
  question: { text: string; options: readonly { id: string; text: string }[] };
  /** `predict`: only the question. `decide`: the buttons too. `result`: what it cost. */
  stage: 'predict' | 'decide' | 'result';
  prediction?: string;
  decision?: PullRequestDecision;
  /** Without it in the last stage, the request is still being tried on both versions. */
  result?: PullRequestResult;
  onPredict: (option: string) => void;
  onDecide: (decision: PullRequestDecision) => void;
}

/** A change someone proposes: read it, predict, decide, and see what the next request costs. */
export function PullRequestView(props: PullRequestViewProps) {
  const { pullRequest, stage, decision, result } = props;
  const { number, title, author, description, diff } = pullRequest;
  const decided = stage === 'result';
  const state = decided ? (decision ?? 'open') : 'open';
  const page = useRef<HTMLDivElement>(null);
  const decide = useRef<HTMLDivElement>(null);
  // Only this page: `scrollIntoView` would also scroll the window, and its title would be gone.
  const goDecide = () => {
    if (!page.current || !decide.current) return;
    const { top } = decide.current.getBoundingClientRect();
    page.current.scrollTop += top - page.current.getBoundingClientRect().top - 12;
  };
  return (
    <div className="pull" ref={page}>
      <header className="pull__header">
        <h2>
          {title} <span className="pull__number">#{number}</span>
        </h2>
        <p>
          <span className={`pull__state pull__state--${state}`}>
            {{ open: 'Abierta', merged: 'Mergeada', closed: 'Cerrada' }[state]}
          </span>
          <span
            className="pull__avatar"
            aria-hidden="true"
            style={{ background: author.color ?? '#4f5bd5' }}
          >
            {author.name.charAt(0)}
          </span>
          <span>
            <strong>{author.name}</strong> propone cambiar{' '}
            {count(diff.files.length, 'archivo', 'archivos')}
          </span>
          <DiffCount added={diff.added} removed={diff.removed} />
          {!decided && (
            // Only where the question is under the whole change (project.css).
            <button type="button" className="pull__jump" onClick={goDecide}>
              Ir a decidir ↓
            </button>
          )}
        </p>
      </header>

      {decided ? (
        <>
          <Result {...props} {...(result ? { result } : {})} />
          <details className="pull__original">
            <summary>Ver la pull request</summary>
            <div className="pull__description">
              <Markdown source={description} />
            </div>
            <DiffFiles diff={diff} />
          </details>
        </>
      ) : (
        <div className="pull__columns">
          <div className="pull__change">
            <div className="pull__description">
              <Markdown source={description} />
            </div>
            <DiffFiles diff={diff} />
          </div>
          <div className="pull__aside" ref={decide}>
            <Decision {...props} />
          </div>
        </div>
      )}
    </div>
  );
}

function Decision({
  question,
  stage,
  prediction,
  onPredict,
  onDecide,
}: Pick<PullRequestViewProps, 'question' | 'stage' | 'prediction' | 'onPredict' | 'onDecide'>) {
  const name = useId();
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const asking = stage === 'predict';
  const chosen = asking ? (picked ?? prediction) : prediction;
  return (
    <div className="pull__decision">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (chosen) onPredict(chosen);
        }}
      >
        <fieldset disabled={!asking}>
          <legend>
            <span className="pull__step">1. Tu predicción</span>
            {question.text}
          </legend>
          {question.options.map((option) => (
            <label key={option.id} data-chosen={option.id === chosen}>
              <input
                type="radio"
                name={name}
                checked={option.id === chosen}
                onChange={() => setPicked(option.id)}
              />
              {option.text}
            </label>
          ))}
        </fieldset>
        {asking && (
          <button type="submit" className="pull__button" disabled={!chosen}>
            Es lo que creo
          </button>
        )}
      </form>
      {!asking && (
        <div className="pull__choice">
          <p>
            <span className="pull__step">2. Decidí</span>
            ¿Qué hacés con esta pull request?
          </p>
          <button
            type="button"
            className="pull__button pull__button--merge"
            onClick={() => onDecide('merged')}
          >
            Mergear
          </button>
          <button type="button" className="pull__button" onClick={() => onDecide('closed')}>
            Cerrar
          </button>
        </div>
      )}
    </div>
  );
}

function Result({ question, prediction, decision, result }: PullRequestViewProps) {
  if (!result) {
    return (
      <p className="pull__waiting" role="status">
        Probando el próximo pedido en las dos versiones…
      </p>
    );
  }
  const predicted = question.options.find((option) => option.id === prediction);
  return (
    <section className="pull__result" aria-label="Lo que costó el próximo pedido">
      <p className="pull__request">
        <span className="pull__step">Llegó el próximo pedido</span>
        {result.request}
      </p>
      {predicted && (
        <p className="pull__prediction">
          <span>
            Dijiste: <strong>«{predicted.text}»</strong>. Mirá qué pasó.
          </span>
          {result.outcome && (
            <span>
              Lo que pasó: <strong>{result.outcome}</strong>
            </span>
          )}
        </p>
      )}
      <div className="pull__versions">
        <Version
          title="Con la pull request"
          cost={result.cost?.merged ?? costOf(result.merged)}
          mine={decision === 'merged'}
          {...(result.tests?.merged ? { tests: result.tests.merged } : {})}
        />
        <Version
          title="Sin la pull request"
          cost={result.cost?.closed ?? costOf(result.closed)}
          mine={decision === 'closed'}
          {...(result.tests?.closed ? { tests: result.tests.closed } : {})}
        />
      </div>
      <p className="pull__note">Un lugar es un grupo de líneas seguidas que cambian.</p>
      {result.conclusion && (
        <div className="pull__conclusion">
          <Markdown source={result.conclusion} />
        </div>
      )}
      <div className="pull__versions">
        <VersionDiff title="Con la pull request" diff={result.merged} />
        <VersionDiff title="Sin la pull request" diff={result.closed} />
      </div>
    </section>
  );
}

const COSTS: [keyof ChangeCost, string, string][] = [
  ['files', 'archivo', 'archivos'],
  ['places', 'lugar', 'lugares'],
  ['lines', 'línea', 'líneas'],
];

function Version({
  title,
  cost,
  mine,
  tests,
}: {
  title: string;
  cost: ChangeCost;
  mine: boolean;
  tests?: TestCount;
}) {
  return (
    <section className="pull__version" data-mine={mine} aria-label={title}>
      <h3>
        {title}
        {mine && <span className="pull__mine">Tu decisión</span>}
      </h3>
      <ul>
        {COSTS.map(([key, one, many]) => (
          <li key={key}>
            <strong>{cost[key]}</strong> {cost[key] === 1 ? one : many}
          </li>
        ))}
      </ul>
      {tests && (
        <p className="pull__tests" data-ok={tests.passed === tests.total}>
          {tests.passed === tests.total
            ? `✓ Pasan los ${tests.total} tests`
            : `✗ Pasan ${tests.passed} de ${tests.total} tests`}
        </p>
      )}
    </section>
  );
}

function VersionDiff({ title, diff }: { title: string; diff: ProjectDiff }) {
  return (
    <section className="pull__version-diff" aria-label={`Cambios: ${title}`}>
      <h3>{title}</h3>
      {diff.files.length === 0 ? <p>No hubo que cambiar nada.</p> : <DiffFiles diff={diff} />}
    </section>
  );
}
