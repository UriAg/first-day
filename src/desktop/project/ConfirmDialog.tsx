import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A question over the app. It takes the focus, and gives it back when it closes. */
export function ConfirmDialog({
  title,
  children,
  confirm,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    cancel.current?.focus();
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') onCancel();
    if (e.key !== 'Tab') return;
    // Two buttons: Tab goes from one to the other, in both directions.
    e.preventDefault();
    const buttons = [...e.currentTarget.querySelectorAll('button')];
    buttons.find((button) => button !== document.activeElement)?.focus();
  };

  return (
    <div className="project-dialog" onKeyDown={onKeyDown}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-describedby={`${id}-text`}
      >
        <h2 id={id}>{title}</h2>
        <div id={`${id}-text`}>{children}</div>
        <div className="project-dialog__buttons">
          <button ref={cancel} type="button" className="project-button" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="project-button project-button--danger"
            onClick={onConfirm}
          >
            {confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
