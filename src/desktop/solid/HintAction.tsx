/** What a hint of the course lets the player do: open its places, or put the team's version. */
import { useState } from 'react';
import type { HintPlace } from '../../chapters/solid';
import { hasFile, type Project } from '../../simulators/typescript/project';
import { nameOf } from '../project/text';

export function HintPlaces({
  places,
  files,
  onOpen,
}: {
  places: readonly HintPlace[];
  files: Project;
  onOpen: (place: { file: string; line: number }) => void;
}) {
  // The player may have deleted or renamed a file: there is nothing to open then.
  const there = places.filter(({ file }) => hasFile(files, file));
  if (there.length === 0) return null;
  return (
    <div className="hint-action">
      {there.map(({ file, find }) => {
        const line = find === undefined ? 1 : lineOf(files[file] ?? '', find);
        return (
          <button
            key={`${file} ${find ?? ''}`}
            type="button"
            onClick={() => onOpen({ file, line })}
          >
            Abrir {nameOf(file)}
            {line > 1 && `, línea ${line}`}
          </button>
        );
      })}
    </div>
  );
}

const lineOf = (text: string, find: string) =>
  Math.max(
    0,
    text.split('\n').findIndex((line) => line.includes(find)),
  ) + 1;

/** The way out of the last hint. It asks first: it takes the whole project. */
export function ApplySolution({ red, onApply }: { red: boolean; onApply: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <div className="hint-action">
        <button type="button" onClick={() => setAsking(true)}>
          {red ? 'Aplicar primero el test que falla' : 'Aplicar esta solución'}
        </button>
      </div>
    );
  }
  return (
    <div className="hint-action" role="alert">
      <span>
        {red
          ? 'Reemplaza tu proyecto por el del equipo. Lo podés deshacer.'
          : 'Reemplaza tus archivos por los del equipo, solo en tu máquina. No publica nada: después falta el commit y la PR.'}
      </span>
      <button
        type="button"
        className="hint-action__yes"
        onClick={() => {
          setAsking(false);
          onApply();
        }}
      >
        Sí, reemplazarlo
      </button>
      <button type="button" onClick={() => setAsking(false)}>
        Cancelar
      </button>
    </div>
  );
}
