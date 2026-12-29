/** «Proyecto»: the code, the pull request when there is one, and what Primer Día has to say of both. */
import { useEffect, useState, type ReactNode } from 'react';
import {
  ProjectApp,
  PullRequestView,
  type ProjectAppProps,
  type PullRequestViewProps,
} from '../project';
import type { Undo, Workspace, WorkspaceState } from './workspace';
import './solid.css';

const DONE: Record<Undo['what'], string> = {
  'last-good': 'Volviste a la última versión que compilaba, con sus tests bien.',
  mission: 'El código volvió a como estaba al empezar esto.',
  solution: 'Pusimos la versión del equipo.',
  red: 'Pusimos la versión del equipo con el test que falla.',
};

export function ProjectWindow({
  workspace,
  state,
  closed = false,
  teamVersion = false,
  code,
  pull,
  onTab,
}: {
  workspace: Workspace;
  state: Pick<WorkspaceState, 'judge' | 'undo' | 'unsaved'>;
  /** What the last way out was for is over: the story goes on from there, and there is no undo. */
  closed?: boolean;
  /** The act has just begun, from the team's code: the player's own did not come along. */
  teamVersion?: boolean;
  code: ProjectAppProps;
  /** `fresh`: the mission is about it, and it was not opened yet. */
  pull: (PullRequestViewProps & { fresh: boolean; onOpen: () => void }) | null;
  /** What is in view: its results must not be under a notification. */
  onTab?: (tab: 'code' | 'pull') => void;
}) {
  const [toldTeam, setToldTeam] = useState(false);
  const [tab, setTab] = useState<'code' | 'pull'>('code');
  const shown = pull ? tab : 'code';
  const { undo } = state;
  useEffect(() => onTab?.(shown), [onTab, shown]);
  return (
    <div className="solid-window">
      {pull && (
        <div className="solid-tabs" role="tablist" aria-label="Proyecto">
          <button
            type="button"
            role="tab"
            aria-selected={shown === 'code'}
            onClick={() => setTab('code')}
          >
            Código
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={shown === 'pull'}
            onClick={() => {
              setTab('pull');
              pull.onOpen();
            }}
          >
            Pull request de {pull.pullRequest.author.name}
            {pull.fresh && <span className="solid-tabs__dot" role="img" aria-label="nueva" />}
          </button>
        </div>
      )}
      {state.judge === 'loading' && (
        <Strip>Preparando el compilador. Podés ir leyendo el código.</Strip>
      )}
      {state.judge === 'failed' && (
        <Strip bad action={{ label: 'Reintentar', onClick: workspace.load }}>
          No pudimos traer el compilador, así que no podemos probar tu código. Lo que escribiste
          está.
        </Strip>
      )}
      {state.unsaved && (
        <Strip bad>
          El navegador no tiene lugar para guardar tu código: si cerrás esta pestaña, se pierde.
        </Strip>
      )}
      {teamVersion && !toldTeam && !undo && shown === 'code' && (
        <Strip onClose={() => setToldTeam(true)}>
          Este acto empieza con la versión del equipo. Si venís del acto anterior, tu código no
          sigue acá.
        </Strip>
      )}
      {undo && shown === 'code' && (
        <Strip
          {...(closed ? {} : { action: { label: 'Deshacer', onClick: workspace.undo } })}
          onClose={workspace.dismissUndo}
        >
          {DONE[undo.what]}
          {closed && ' La historia sigue desde acá.'}
        </Strip>
      )}
      {/* The editor stays behind the pull request: its cursor and its undo are the player's. */}
      <div className="solid-window__part" hidden={shown !== 'code'}>
        <ProjectApp {...code} />
      </div>
      {pull && shown === 'pull' && (
        <div className="solid-window__part">
          <PullRequestView {...pull} />
        </div>
      )}
    </div>
  );
}

/** Primer Día over a window, outside the story. */
export function Strip({
  children,
  bad = false,
  action,
  onClose,
}: {
  children: ReactNode;
  bad?: boolean;
  action?: { label: string; onClick: () => void };
  onClose?: () => void;
}) {
  return (
    <div className={`solid-strip${bad ? ' solid-strip--bad' : ''}`} role="status">
      <span className="solid-strip__brand">Primer Día</span>
      <span>{children}</span>
      {action && (
        <button type="button" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" className="solid-strip__close" aria-label="Cerrar" onClick={onClose}>
          ×
        </button>
      )}
    </div>
  );
}
