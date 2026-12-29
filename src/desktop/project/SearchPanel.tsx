import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { searchProject, type Project, type SearchMatch } from '../../simulators/typescript/project';
import { count, folderOf, nameOf } from './text';

const MAX_SHOWN = 300;

export interface SearchQuery {
  text: string;
  caseSensitive: boolean;
  /** Changes when the search is asked for again: the box takes the focus. */
  seq: number;
}

interface SearchPanelProps {
  files: Project;
  query: SearchQuery;
  onQuery: (query: SearchQuery) => void;
  onOpen: (match: SearchMatch, length: number) => void;
}

export function SearchPanel({ files, query, onQuery, onOpen }: SearchPanelProps) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [query.seq]);

  const { text, caseSensitive } = query;
  const matches = useMemo(
    () => searchProject(files, text, { caseSensitive }),
    [files, text, caseSensitive],
  );
  const shown = matches.slice(0, MAX_SHOWN);
  const shownFiles = [...new Set(shown.map((match) => match.file))];
  const fileCount = new Set(matches.map((match) => match.file)).size;

  /** The arrows go from the box to the results and between them. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const stops = [
      ...e.currentTarget.querySelectorAll<HTMLElement>('input[type="search"], li > button'),
    ];
    const next = stops[stops.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  return (
    <div className="project-search" onKeyDown={onKeyDown}>
      <div className="project-search__box">
        <input
          ref={input}
          type="search"
          value={text}
          placeholder="Buscar en todo el proyecto"
          aria-label="Buscar en todo el proyecto"
          spellCheck={false}
          onChange={(e) => onQuery({ ...query, text: e.target.value })}
        />
        <button
          type="button"
          aria-pressed={caseSensitive}
          aria-label="Distinguir mayúsculas"
          title="Distinguir mayúsculas"
          onClick={() => onQuery({ ...query, caseSensitive: !caseSensitive })}
        >
          Aa
        </button>
      </div>
      <p className="project-search__count" role="status">
        {text === ''
          ? 'Buscá un nombre, un número o un texto.'
          : matches.length === 0
            ? 'No aparece en ningún archivo.'
            : `${count(matches.length, 'resultado', 'resultados')} en ${count(fileCount, 'archivo', 'archivos')}${matches.length > MAX_SHOWN ? `. Van los primeros ${MAX_SHOWN}.` : ''}`}
      </p>
      <div className="project-search__results">
        {shownFiles.map((file) => (
          <section key={file} aria-label={file}>
            <h3 title={file}>
              {nameOf(file)} <span>{folderOf(file)}</span>
            </h3>
            <ul>
              {shown
                .filter((match) => match.file === file)
                .map((match) => (
                  <li key={`${match.line}:${match.column}`}>
                    <button
                      type="button"
                      title={match.text.trim()}
                      onClick={() => onOpen(match, text.length)}
                    >
                      <span className="project-search__line">{match.line}</span>
                      <MatchedText match={match} length={text.length} />
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** How much of the line goes before the match: the panel is narrow, and the match must be seen. */
const LEAD = 6;

function MatchedText({ match, length }: { match: SearchMatch; length: number }) {
  const at = match.column - 1;
  const before = match.text.slice(0, at).trimStart();
  return (
    <code>
      {before.length > LEAD ? `…${before.slice(-LEAD)}` : before}
      <mark>{match.text.slice(at, at + length)}</mark>
      {match.text.slice(at + length)}
    </code>
  );
}
