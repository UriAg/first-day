/** Over the list of «Cambios»: the commit, its branch and the pull request. */
import { useState } from 'react';
import {
  branchFor,
  canOpenPull,
  isBranchName,
  openPull,
  unpushed,
  type Release,
} from '../../simulators/workflow';
import { count } from '../project/text';
import { stageOf } from './status';
import './workflow.css';

export interface PublishPanelProps {
  release: Release;
  /** Files with something that is in no commit. */
  changed: number;
  /** What a message of this team looks like. */
  example?: string | undefined;
  /** The branch that is suggested. Missing: one made from the message. */
  branch?: string | undefined;
  /** What the description of the pull request says before anybody writes in it. */
  template?: string | undefined;
  /** The compiler or a test complains: it can be pushed all the same. */
  problems?: string | undefined;
  onPublish: (message: string, branch?: string) => void;
  onOpenPr: (about: { title: string; description: string }) => void;
  onShowPr: (number: number) => void;
}

export function PublishPanel({
  release,
  changed,
  example,
  branch: planned,
  template,
  problems,
  onPublish,
  onOpenPr,
  onShowPr,
}: PublishPanelProps) {
  const [message, setMessage] = useState('');
  const [branch, setBranch] = useState<string | null>(null);
  const pull = openPull(release);
  const own = release.branch?.name;
  const suggested =
    planned ?? branchFor(message.trim() === '' ? (example ?? 'api: mi cambio') : message);
  const name = branch ?? suggested;
  const waiting = unpushed(release).length;
  const isReady = message.trim() !== '' && changed > 0 && (own !== undefined || isBranchName(name));
  const first = release.branch?.commits.at(-1)?.message ?? '';

  return (
    <div className="publish">
      {(changed > 0 || !canOpenPull(release)) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!isReady) return;
            onPublish(message.trim(), own === undefined ? name : undefined);
            setMessage('');
            setBranch(null);
          }}
        >
          <label>
            Mensaje del commit
            <textarea
              rows={2}
              value={message}
              placeholder={example ?? 'api: qué cambia, en una línea'}
              spellCheck={false}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          {own === undefined ? (
            <label>
              Rama nueva
              <input
                value={name}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={!isBranchName(name)}
                onChange={(e) => setBranch(e.target.value)}
              />
            </label>
          ) : (
            <p className="publish__branch">
              En la rama <code>{own}</code>
            </p>
          )}
          {problems && changed > 0 && <p className="publish__warn">{problems}</p>}
          <button
            type="submit"
            className="project-button project-button--primary"
            disabled={!isReady}
          >
            {pull ? `Commit y push a la PR #${pull.number}` : 'Commit y push'}
          </button>
          {changed > 0 && message.trim() === '' && (
            <p className="publish__hint">Contá en una línea qué cambia y tocá el botón.</p>
          )}
        </form>
      )}
      {waiting > 0 && (
        <p className="publish__hint">
          Hay {count(waiting, 'commit', 'commits')} sin subir: con <code>git push</code> en la
          Terminal, o con el próximo commit.
        </p>
      )}
      {canOpenPull(release) && (
        <OpenPrForm
          key={release.branch?.name}
          title={first}
          description={template}
          onOpen={onOpenPr}
        />
      )}
      {pull && (
        <button type="button" className="publish__pull" onClick={() => onShowPr(pull.number)}>
          <strong>PR #{pull.number}</strong>
          <span className={`stage stage--${stageOf(pull).tone}`}>{stageOf(pull).text}</span>
          <u>Ver la PR</u>
        </button>
      )}
    </div>
  );
}

/** «Abrir PR»: also a page of the repo. */
export function OpenPrForm({
  title: first,
  description: written = '',
  onOpen,
}: {
  title: string;
  description?: string | undefined;
  onOpen: (about: { title: string; description: string }) => void;
}) {
  const [title, setTitle] = useState(first.split('\n')[0] ?? '');
  const [description, setDescription] = useState(written);
  return (
    <form
      className="open-pr"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim() !== '') onOpen({ title: title.trim(), description: description.trim() });
      }}
    >
      <p className="publish__hint">Tu rama ya está en el repo. Falta pedir que entre en main.</p>
      <label>
        Título de la PR
        <input value={title} spellCheck={false} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Descripción (opcional)
        <textarea
          rows={written === '' ? 3 : 7}
          value={description}
          placeholder="Qué pasaba y cómo lo resolviste"
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <button
        type="submit"
        className="project-button project-button--primary"
        disabled={title.trim() === ''}
      >
        Abrir PR
      </button>
    </form>
  );
}
