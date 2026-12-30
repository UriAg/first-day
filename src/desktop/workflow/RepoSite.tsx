/** `git.lumen.example`: the pull requests of the repo, with their CI, their reviews and the deploy. */
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { diffProject } from '../../simulators/typescript/project';
import {
  canOpenPull,
  short,
  unpushed,
  type Commit,
  type PlacedNote,
  type PullRequest,
  type Release,
  type Review,
  type Run,
  type Step,
} from '../../simulators/workflow';
import { inline } from '../apps/markdownText';
import { formatTime } from '../clock';
import { DiffCount, DiffFiles, type DiffNote } from '../project/DiffFiles';
import { highlightLines } from '../project/highlight';
import { count } from '../project/text';
import { OpenPrForm } from './PublishPanel';
import { milestones, stageOf } from './status';
import './workflow.css';

export type People = Readonly<Record<string, { color: string; initials: string }>>;

export interface RepoSiteProps {
  release: Release;
  /** After the repo: `` , `/pulls`, `/pulls/318`. */
  path: string;
  people: People;
  /** Files with something that is in no commit: the next push would take them. */
  changed: number;
  onGo: (path: string) => void;
  onOpenPr: (about: { title: string; description: string }) => void;
  onAnswer: (option: string) => void;
  onReviewAgain: () => void;
  onMerge: () => void;
  /** What a new pull request says before anybody writes in it. */
  template?: string | undefined;
  /** What to do with a red CI, by the step that failed. */
  whenRed?: Readonly<Record<string, string>>;
  /** Under the approval of that pull request. */
  afterApproval?: (number: number) => ReactNode;
  /** To the editor, to go on with the changes. */
  onChanges: () => void;
}

export function RepoSite(props: RepoSiteProps) {
  const { release, path, onGo } = props;
  const number = Number(/^\/pulls\/(\d+)$/.exec(path)?.[1] ?? NaN);
  const pull = release.pulls.find((one) => one.number === number);
  const open = release.pulls.filter(({ status }) => status === 'open').length;
  return (
    <div className="repo">
      <header className="repo__bar">
        <span className="repo__mark" aria-hidden="true">
          <svg viewBox="0 0 20 20">
            <path d="M6 5v10M6 11c5 0 8-1 8-5" />
            <circle cx="6" cy="4.5" r="1.8" />
            <circle cx="6" cy="15.5" r="1.8" />
            <circle cx="14" cy="4.8" r="1.8" />
          </svg>
        </span>
        <strong>{release.repo.name.replace('/', ' / ')}</strong>
        <nav aria-label="Repositorio">
          <button type="button" aria-current={path === ''} onClick={() => onGo('')}>
            Commits
          </button>
          <button type="button" aria-current={path !== ''} onClick={() => onGo('/pulls')}>
            Pull requests {open > 0 && <b>{open}</b>}
          </button>
        </nav>
      </header>
      {pull ? (
        <PullPage key={pull.number} {...props} pull={pull} />
      ) : path === '/pulls/nueva' && canOpenPull(release) ? (
        <div className="repo__page repo__narrow">
          <h1>Nueva pull request</h1>
          <p className="repo__meta">
            <code>{release.branch?.name}</code> → <code>main</code>
          </p>
          <OpenPrForm
            title={release.branch?.commits[0]?.message ?? ''}
            description={props.template}
            onOpen={props.onOpenPr}
          />
        </div>
      ) : path === '' ? (
        <Commits {...props} />
      ) : (
        <Pulls {...props} missing={!Number.isNaN(number) || path === '/pulls/nueva'} />
      )}
    </div>
  );
}

function Commits({ release: { log, production } }: RepoSiteProps) {
  return (
    <div className="repo__page">
      <h1>main</h1>
      <p className="repo__meta">Lo que entra acá se deploya solo.</p>
      <ul className="repo-list">
        {log.map(({ sha, message, author, at }) => (
          <li key={sha}>
            <span>
              <strong>{message}</strong>
              <small>
                {author} · {dayAndTime(at)}
              </small>
            </span>
            {sha === production.sha && <span className="stage stage--done">En producción</span>}
            <code>{short(sha)}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Pulls({ release, onGo, missing }: RepoSiteProps & { missing: boolean }) {
  const pulls = [...release.pulls].reverse();
  return (
    <div className="repo__page">
      <h1>Pull requests</h1>
      {missing && <p className="repo__note">Esa pull request no existe.</p>}
      {pulls.length === 0 ? (
        <p className="repo__empty">
          Todavía no abriste ninguna. Se abre desde «Cambios», en el Editor, después del primer
          push.
        </p>
      ) : (
        <ul className="repo-list">
          {pulls.map((pull) => (
            <li key={pull.number}>
              <button type="button" onClick={() => onGo(`/pulls/${pull.number}`)}>
                <strong>{pull.title}</strong>
                <small>
                  #{pull.number} · {pull.author} · {dayAndTime(pull.openedAt)}
                </small>
              </button>
              <span className={`stage stage--${stageOf(pull).tone}`}>{stageOf(pull).text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// --- One pull request ---

const STATUS = { open: 'Abierta', merged: 'Mergeada', closed: 'Cerrada' };

function PullPage({ pull, ...props }: RepoSiteProps & { pull: PullRequest }) {
  const { people } = props;
  const [tab, setTab] = useState<'talk' | 'files'>('talk');
  const { number, title, author, branch, commits, status, base, head, reviews, runs } = pull;
  const diff = useMemo(() => diffProject(base, head), [base, head]);
  const lastSha = runs.at(-1)?.sha;
  // The notes of older versions stay in the conversation: their lines may not be there any more.
  const notes: DiffNote[] = reviews
    .filter(({ sha }) => sha === lastSha)
    .flatMap((review) =>
      review.notes.map((note) => ({
        file: note.file,
        line: note.line,
        content: <NoteText note={note} by={pull.reviewer} people={people} />,
      })),
    );
  const stage = stageOf(pull);
  const last = useRef<HTMLLIElement>(null);
  // Something new was said, or it is being deployed: whoever is on the page sees it come.
  const news = `${reviews.length} ${pull.deploy ? 'deploy' : ''}`;
  const seen = useRef(news);
  useEffect(() => {
    if (seen.current === news) return;
    seen.current = news;
    last.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [news]);
  return (
    <div className="repo__page">
      <div className="pr__title">
        <h1>
          {inline(title)} <span>#{number}</span>
        </h1>
        <span className={`pr__status pr__status--${status}`}>{STATUS[status]}</span>
      </div>
      <p className="repo__meta">
        <strong>{author}</strong> {status === 'merged' ? 'metió' : 'quiere meter'}{' '}
        {count(commits.length, 'commit', 'commits')} de <code>{branch}</code> en <code>main</code>
      </p>
      <div className="pr__way">
        <ol aria-label="Camino a producción">
          {milestones(pull).map(({ id, label, state }) => (
            <li key={id} data-state={state}>
              <i aria-hidden="true">{state === 'done' ? '✓' : state === 'failed' ? '✕' : ''}</i>
              {label}
              <span className="visually-hidden">: {SPOKEN[state]}</span>
            </li>
          ))}
        </ol>
        <p>
          <span className={`stage stage--${stage.tone}`} role="status">
            {stage.text}
          </span>
          {tab === 'talk' && (
            <button
              type="button"
              onClick={() => last.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
            >
              Ir a lo último
            </button>
          )}
        </p>
      </div>
      <div className="pr__tabs" role="tablist" aria-label="Pull request">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'talk'}
          onClick={() => setTab('talk')}
        >
          Conversación
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'files'}
          onClick={() => setTab('files')}
        >
          Archivos <b>{diff.files.length}</b>
        </button>
        <DiffCount added={diff.added} removed={diff.removed} />
      </div>
      {tab === 'files' ? (
        <div className="pr__files">
          <DiffFiles diff={diff} notes={notes} />
        </div>
      ) : (
        <Talk {...props} pull={pull} last={last} />
      )}
    </div>
  );
}

const SPOKEN = { done: 'listo', now: 'en curso', failed: 'falló', waiting: 'falta' };

type Item = { at: number; key: string; node: ReactNode };

function Talk({
  pull,
  people,
  release,
  changed,
  last,
  onAnswer,
  onReviewAgain,
  onMerge,
  onChanges,
  whenRed = {},
  afterApproval,
}: RepoSiteProps & { pull: PullRequest; last: React.RefObject<HTMLLIElement | null> }) {
  const { author, reviewer, description, commits, runs, reviews, deploy } = pull;
  const pushes = groupBy(commits, ({ pushedAt }) => pushedAt ?? 0);
  const items: Item[] = [
    ...pushes.map(([at, made], i) => ({
      at: i === 0 ? pull.openedAt - 1 : at,
      key: `push-${at}`,
      node: <Pushed commits={made} author={author} />,
    })),
    {
      at: pull.openedAt,
      key: 'opened',
      node: (
        <Said by={author} at={pull.openedAt} people={people} what="abrió la pull request">
          {description ? <Paragraphs text={description} /> : <p>Sin descripción.</p>}
        </Said>
      ),
    },
    ...runs.map((run, i) => ({
      at: run.startedAt,
      key: `ci-${i}`,
      node: <RunBox title="CI" run={run} isLast={i === runs.length - 1 && !deploy} />,
    })),
    ...reviews.map((review, i) => ({
      at: review.at,
      key: `review-${i}`,
      node: (
        <>
          <ReviewBox
            review={review}
            by={reviewer}
            people={people}
            onAnswer={i === reviews.length - 1 && pull.status === 'open' ? onAnswer : undefined}
          />
          {review.kind === 'approved' && afterApproval?.(pull.number)}
        </>
      ),
    })),
    ...(pull.status === 'merged' && pull.endedAt !== null
      ? [
          {
            at: pull.endedAt,
            key: 'merged',
            node: (
              <p className="pr-line pr-line--merged">
                <strong>{pull.mergedBy}</strong> la mergeó en <code>main</code> como{' '}
                <code>{short(pull.mergedAs ?? '')}</code> · {formatTime(new Date(pull.endedAt))}
              </p>
            ),
          },
        ]
      : []),
    ...(pull.status === 'closed' && pull.endedAt !== null
      ? [
          {
            at: pull.endedAt,
            key: 'closed',
            node: <p className="pr-line">Se cerró sin mergear.</p>,
          },
        ]
      : []),
    ...(deploy
      ? [
          {
            at: deploy.startedAt + 1,
            key: 'deploy',
            node: <RunBox title="Deploy a producción" run={deploy} isLast />,
          },
          ...(deploy.result === 'passed'
            ? [
                {
                  at: deploy.startedAt + 2,
                  key: 'deployed',
                  node: (
                    <p className="pr-line pr-line--merged">
                      Deploy listo:{' '}
                      <code>
                        lumen-{release.repo.service}:{short(deploy.sha)}
                      </code>{' '}
                      está en producción.
                    </p>
                  ),
                },
              ]
            : []),
        ]
      : []),
  ].sort((a, b) => a.at - b.at);

  // The last word on the change: what comes after it is in view with it.
  const lastWord = items.findLastIndex(({ key }) => /^(review-|ci-|deploy$)/.test(key));
  const isReading =
    pull.status === 'open' && pull.next?.at != null && runs.at(-1)?.result === 'passed';
  return (
    <ol className="pr-talk">
      {items.map(({ key, node }, i) => (
        <li key={key} ref={i === lastWord ? last : undefined}>
          {node}
        </li>
      ))}
      {isReading && (
        <li>
          <p className="pr-line pr-line--reading">
            <Face name={reviewer} people={people} />
            {reviewer} está leyendo tu código<span aria-hidden="true">…</span>
          </p>
        </li>
      )}
      {pull.canMerge && (
        <li className="pr-next pr-next--merge">
          <p>Está aprobada. Cuando la mergees, el CI la lleva a producción.</p>
          <button type="button" className="pr-next__go" onClick={onMerge}>
            Mergear en main
          </button>
        </li>
      )}
      <WhatNext
        pull={pull}
        release={release}
        changed={changed}
        whenRed={whenRed}
        onChanges={onChanges}
        onReviewAgain={onReviewAgain}
      />
    </ol>
  );
}

/** What the player can do now, when it is their turn. */
function WhatNext({
  pull,
  release,
  changed,
  whenRed = {},
  onChanges,
  onReviewAgain,
}: Pick<RepoSiteProps, 'release' | 'changed' | 'whenRed' | 'onChanges' | 'onReviewAgain'> & {
  pull: PullRequest;
}) {
  const run = pull.runs.at(-1);
  const isFailed = run?.result === 'failed';
  const isRejected = pull.reviews.at(-1)?.kind === 'changes' && !pull.next;
  if (pull.status !== 'open' || run?.result === 'running' || !(isFailed || isRejected)) return null;
  const hasWork = changed > 0 || unpushed(release).length > 0;
  return (
    <li className="pr-next">
      <p>
        {hasWork
          ? 'Tenés cambios sin subir. Con otro push a la misma rama, esta PR se actualiza y se revisa de nuevo.'
          : isFailed
            ? `${whenRed[run.steps[run.current]?.id ?? ''] ?? ''} Cuando subas otro commit a la misma rama, corre de nuevo.`
            : 'Cambialo en el Editor, probalo en local y subí otro commit a la misma rama: esta PR se actualiza sola.'}
      </p>
      <button type="button" className="pr-next__go" onClick={onChanges}>
        {hasWork ? 'Ir a Cambios' : 'Ir al Editor'}
      </button>
      {isRejected && !isFailed && !hasWork && (
        <button type="button" onClick={onReviewAgain}>
          Pedir otra revisión
        </button>
      )}
    </li>
  );
}

function groupBy<T>(items: readonly T[], key: (item: T) => number): [number, T[]][] {
  const groups = new Map<number, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups];
}

function Pushed({ commits, author }: { commits: readonly Commit[]; author: string }) {
  return (
    <div className="pr-line">
      <strong>{author}</strong> subió {count(commits.length, 'commit', 'commits')}
      <ul>
        {commits.map(({ sha, message }) => (
          <li key={sha}>
            <code>{short(sha)}</code> {message.split('\n')[0]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Face({ name, people }: { name: string; people: People }) {
  const { color = '#2f7d6d', initials = name.charAt(0).toUpperCase() } = people[name] ?? {};
  return (
    <span className="pr-face" style={{ background: color }} aria-hidden="true">
      {initials}
    </span>
  );
}

function Said({
  by,
  at,
  people,
  what,
  tone,
  children,
}: {
  by: string;
  at: number;
  people: People;
  what: string;
  tone?: 'good' | 'bad' | 'ask';
  children: ReactNode;
}) {
  return (
    <section className={`pr-said${tone ? ` pr-said--${tone}` : ''}`} aria-label={`${by} ${what}`}>
      <header>
        <Face name={by} people={people} />
        <strong>{by}</strong> <span>{what}</span>
        <time>{formatTime(new Date(at))}</time>
      </header>
      <div>{children}</div>
    </section>
  );
}

const Paragraphs = ({ text }: { text: string }) =>
  text.split(/\n{2,}/).map((part, i) => <p key={i}>{inline(part)}</p>);

function ReviewBox({
  review: { kind, at, summary, notes, question, sha },
  by,
  people,
  onAnswer,
}: {
  review: Review;
  by: string;
  people: People;
  onAnswer: ((option: string) => void) | undefined;
}) {
  const [what, tone] = {
    changes: ['pidió cambios', 'bad'] as const,
    approved: ['aprobó los cambios', 'good'] as const,
    question: ['tiene una pregunta', 'ask'] as const,
  }[kind];
  return (
    <Said by={by} at={at} people={people} what={what} tone={tone}>
      <Paragraphs text={summary} />
      {notes.map((note, i) => (
        <figure key={i} className="pr-note">
          <figcaption>
            <code>
              {note.file}:{note.line}
            </code>
            <small>en {short(sha)}</small>
          </figcaption>
          <Snippet note={note} />
          <blockquote>
            <Paragraphs text={note.text} />
          </blockquote>
        </figure>
      ))}
      {question &&
        (question.options ? (
          <Question question={question} by={by} onAnswer={onAnswer} />
        ) : (
          !question.answered && <p className="pr-ask__chat">Te la dejó en la Charla.</p>
        ))}
    </Said>
  );
}

function Question({
  question: { options = [], tried, answered },
  by,
  onAnswer,
}: {
  question: NonNullable<Review['question']>;
  by: string;
  onAnswer: ((option: string) => void) | undefined;
}) {
  const said = tried.flatMap((id) => options.find((one) => one.id === id) ?? []);
  return (
    <div className="pr-ask">
      {said.map(({ id, text, reply }) => (
        <Fragment key={id}>
          <p className="pr-ask__mine">
            <strong>Vos:</strong> {inline(text)}
          </p>
          {reply && (
            <p>
              <strong>{by}:</strong> {inline(reply)}
            </p>
          )}
        </Fragment>
      ))}
      {!answered && onAnswer && (
        <div role="group" aria-label="Respuestas">
          {options
            .filter(({ id }) => !tried.includes(id))
            .map(({ id, text }) => (
              <button key={id} type="button" onClick={() => onAnswer(id)}>
                {inline(text)}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function Snippet({ note: { lines, line } }: { note: PlacedNote }) {
  const code = highlightLines(lines.map(({ text }) => text).join('\n'));
  return (
    <pre className="pr-code">
      {lines.map(({ number }, i) => (
        <span key={number} data-here={number === line}>
          <i>{number}</i>
          {(code[i] ?? []).map((token, at) => (
            <span key={at} className={token.className}>
              {token.text}
            </span>
          ))}
          {'\n'}
        </span>
      ))}
    </pre>
  );
}

function NoteText({ note, by, people }: { note: PlacedNote; by: string; people: People }) {
  return (
    <div className="pr-inline">
      <Face name={by} people={people} />
      <div>
        <strong>{by}</strong>
        <Paragraphs text={note.text} />
      </div>
    </div>
  );
}

// --- The CI and the deploy ---

function stateOf({ current, result }: Run, i: number): 'done' | 'now' | 'failed' | 'waiting' {
  if (i < current) return 'done';
  if (i > current) return 'waiting';
  return result === 'failed' ? 'failed' : result === 'running' ? 'now' : 'waiting';
}

function RunBox({ title, run, isLast }: { title: string; run: Run; isLast: boolean }) {
  const { sha, steps, result } = run;
  const failed = steps[run.current]?.id;
  const [open, setOpen] = useState(result === 'failed' && isLast ? (failed ?? null) : null);
  // The log of what failed opens by itself.
  const [seen, setSeen] = useState(result);
  if (seen !== result) {
    setSeen(result);
    if (result === 'failed' && failed) setOpen(failed);
  }
  const words = {
    running: 'corriendo',
    passed: 'en verde',
    failed: 'en rojo',
    cancelled: 'cancelado: hubo otro push',
  }[result];
  return (
    <section className={`pr-run pr-run--${result}`} aria-label={`${title} de ${short(sha)}`}>
      <header>
        <strong>{title}</strong> <span>{words}</span>
        <code>{short(sha)}</code>
      </header>
      {result !== 'cancelled' && (
        <ul>
          {steps.map((step, i) => (
            <StepLine
              key={step.id}
              step={step}
              state={stateOf(run, i)}
              isOpen={open === step.id}
              onToggle={() => setOpen(open === step.id ? null : step.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function StepLine({
  step: { label, ms, log },
  state,
  isOpen,
  onToggle,
}: {
  step: Step;
  state: ReturnType<typeof stateOf>;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const hasLog = state === 'done' || state === 'failed';
  return (
    <li data-state={state}>
      <button type="button" disabled={!hasLog} aria-expanded={hasLog && isOpen} onClick={onToggle}>
        <i aria-hidden="true">{state === 'done' ? '✓' : state === 'failed' ? '✕' : ''}</i>
        {label}
        <span className="visually-hidden">: {SPOKEN[state]}</span>
        <small>
          {hasLog
            ? `${(ms / 1000).toLocaleString('es-AR')} s · ${isOpen ? 'cerrar' : 'ver'} log`
            : state === 'now'
              ? 'corriendo…'
              : ''}
        </small>
      </button>
      {hasLog && isOpen && <pre tabIndex={0}>{log.trim()}</pre>}
    </li>
  );
}

const dayAndTime = (at: number) => {
  const date = new Date(at);
  const day = new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
  return `${day}, ${formatTime(date)}`;
};
