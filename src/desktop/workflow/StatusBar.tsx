/** The foot of the project: what is only in this notebook, and what is already published. */
import { branchOf, lastPull, short, unpushed, type Release } from '../../simulators/workflow';
import { Icon } from '../project/icons';
import { count } from '../project/text';
import { stageOf } from './status';
import './workflow.css';

export interface StatusBarProps {
  release: Release;
  changed: number;
  isLocalUp: boolean;
  onChanges: () => void;
  onTerminal: () => void;
  onLocal: () => void;
  onPr: (number: number) => void;
  onProduction: () => void;
}

export function StatusBar({
  release,
  changed,
  isLocalUp,
  onChanges,
  onTerminal,
  onLocal,
  onPr,
  onProduction,
}: StatusBarProps) {
  const waiting = unpushed(release).length;
  const pull = lastPull(release);
  const stage = pull && stageOf(pull);
  // One that is over says nothing once there is something new.
  const isOld = pull?.status !== 'open' && (changed > 0 || release.branch !== null);
  const left = [
    ...(changed > 0 ? [`${count(changed, 'archivo', 'archivos')} sin subir`] : []),
    ...(waiting > 0 ? [`${count(waiting, 'commit', 'commits')} sin subir`] : []),
  ];
  return (
    <div className="work-status" role="group" aria-label="Estado de tu trabajo">
      <button type="button" title="Tu rama y lo que cambiaste" onClick={onChanges}>
        <Icon name="branch" />
        <span className="work-status__branch">{branchOf(release)}</span>
        <span className={left.length > 0 ? 'work-status__left' : undefined}>
          {left.length > 0 ? left.join(', ') : 'al día'}
        </span>
      </button>
      {pull && stage && !isOld && (
        <button type="button" title="Abrir la pull request" onClick={() => onPr(pull.number)}>
          PR #{pull.number}
          <span className={`stage stage--${stage.tone}`} role="status">
            {stage.text}
          </span>
        </button>
      )}
      <span className="work-status__gap" />
      <button
        type="button"
        title={
          isLocalUp
            ? 'La tienda corre en tu máquina, con lo que guardaste'
            : 'Se levanta con npm run dev, en la Terminal'
        }
        onClick={isLocalUp ? onLocal : onTerminal}
      >
        <i className={isLocalUp ? 'work-status__on' : undefined} aria-hidden="true" />
        {isLocalUp ? 'Local' : 'Local apagado'}
        {isLocalUp && <span className="work-status__more">localhost:3000</span>}
      </button>
      <button type="button" title="La versión que ven los clientes" onClick={onProduction}>
        Producción <code>{short(release.production.sha)}</code>
      </button>
    </div>
  );
}
