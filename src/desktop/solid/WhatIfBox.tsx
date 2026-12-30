/** «¿Y si…?»: the same change on two versions of the code, with what the store says then. */
import type { WhatIf } from '../../chapters/solid';
import { inline } from '../apps/markdownText';
import { highlightLines } from '../project/highlight';
import './solid.css';

export function WhatIfBox({ whatIf: { question, about, columns } }: { whatIf: WhatIf }) {
  return (
    <section className="what-if" aria-label={question}>
      <header>
        <span className="solid-strip__brand">Primer Día</span>
        <h2>{question}</h2>
      </header>
      <p>{about}</p>
      <div className="what-if__columns">
        {columns.map(({ title, edits, says, note, isRight }) => (
          <article key={title} data-right={isRight}>
            <h3>{inline(title)}</h3>
            {edits.map(({ file, line, before, after }) => (
              <div key={`${file}:${line}`}>
                <p className="what-if__place">
                  {file}:{line}
                </p>
                <pre>
                  {before && <Line sign="-" code={before} />}
                  <Line sign="+" code={after} />
                </pre>
              </div>
            ))}
            <dl>
              {says.map(({ label, value }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="what-if__note">
              <i aria-hidden="true">{isRight ? '✓' : '✕'}</i>
              {note}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Line({ sign, code }: { sign: '-' | '+'; code: string }) {
  return (
    <span data-sign={sign}>
      <i>{sign}</i>
      {(highlightLines(code)[0] ?? []).map(({ text, className }, i) => (
        <span key={i} className={className}>
          {text}
        </span>
      ))}
      {'\n'}
    </span>
  );
}
