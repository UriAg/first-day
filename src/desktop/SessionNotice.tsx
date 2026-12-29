import type { ReactNode } from 'react';
import './screenGate.css';

export interface NoticeAction {
  label: string;
  onClick: () => void;
}

/** Primer Día, outside the story: something to settle before the desktop opens. */
export function SessionNotice({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  /** The first one is the recommended one. */
  actions: NoticeAction[];
}) {
  return (
    <div
      className="screen-gate screen-gate--narrow"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-notice-title"
    >
      <span className="screen-gate__brand">
        <span className="screen-gate__logo" aria-hidden="true">
          P
        </span>
        Primer Día
      </span>
      <div className="screen-gate__body">
        <h1 id="session-notice-title">{title}</h1>
        <p>{children}</p>
        <div className="screen-gate__choices">
          {actions.map((action, i) => (
            <button key={action.label} type="button" autoFocus={i === 0} onClick={action.onClick}>
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
