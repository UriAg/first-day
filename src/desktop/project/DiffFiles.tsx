import { memo } from 'react';
import type { FileChange, ProjectDiff } from '../../simulators/typescript/project';
import { diffParts, type DiffRow } from './diffView';
import { count } from './text';
import './project.css';

const STATUS: Record<FileChange['status'], string> = {
  added: 'nuevo',
  removed: 'borrado',
  changed: 'modificado',
  renamed: 'renombrado',
};

const SIGN = { same: ' ', added: '+', removed: '-' } as const;
const SPOKEN = { same: '', added: 'Agregada: ', removed: 'Sacada: ' } as const;

/** A diff, file by file. `onOpen` makes the names of the files that still exist into buttons. */
export const DiffFiles = memo(function DiffFiles({
  diff,
  onOpen,
}: {
  diff: ProjectDiff;
  onOpen?: (file: string) => void;
}) {
  return (
    <div className="diff">
      {diff.files.map((file) => (
        <section key={file.path} className="diff__file" aria-label={file.path}>
          <header>
            {onOpen && file.status !== 'removed' ? (
              <button type="button" className="diff__path" onClick={() => onOpen(file.path)}>
                {file.path}
              </button>
            ) : (
              <span className="diff__path">{file.path}</span>
            )}
            <span className={`diff__status diff__status--${file.status}`}>
              {STATUS[file.status]}
            </span>
            <DiffCount added={file.added} removed={file.removed} />
          </header>
          {file.from && <p className="diff__note">Antes se llamaba {file.from}</p>}
          {file.lines.length > 0 && (
            // Long lines scroll sideways, so the keyboard has to reach it.
            <div className="diff__code" tabIndex={0} role="region" aria-label="Líneas">
              <table>
                <tbody>
                  {diffParts(file).map((part, i) =>
                    'rows' in part ? (
                      part.rows.map((row) => (
                        <Row key={`${row.before ?? ''}/${row.after ?? ''}`} row={row} />
                      ))
                    ) : (
                      <tr key={`skipped-${i}`} className="diff__skipped">
                        <td colSpan={4}>{count(part.skipped, 'línea igual', 'líneas iguales')}</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  );
});

function Row({ row }: { row: DiffRow }) {
  return (
    <tr className={`diff__row diff__row--${row.kind}`}>
      <td className="diff__number">{row.before}</td>
      <td className="diff__number">{row.after}</td>
      <td className="diff__sign">
        <span aria-hidden="true">{SIGN[row.kind]}</span>
        <span className="visually-hidden">{SPOKEN[row.kind]}</span>
      </td>
      <td className="diff__text">
        {row.tokens.map((token, i) => (
          <span key={i} className={token.className}>
            {token.text}
          </span>
        ))}
      </td>
    </tr>
  );
}

export function DiffCount({ added, removed }: { added: number; removed: number }) {
  return (
    <span className="diff__count">
      <span className="diff__added" title="Líneas agregadas">
        +{added}
      </span>
      <span className="diff__removed" title="Líneas sacadas">
        −{removed}
      </span>
    </span>
  );
}
