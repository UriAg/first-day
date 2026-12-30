/**
 * What has to be settled before a course's desktop opens: that no other tab is playing the
 * course, and that the saved state its progress stands on is still there.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useCourseTab } from './courseTab';
import { send } from './metrics/send';
import { SessionNotice } from './SessionNotice';

/** How the desktop opens, after what the user chose. */
export interface SessionStart {
  /** The act starts over as the desktop opens (its saved state was missing). */
  restartOnOpen: boolean;
  /** Taken from another tab, not from the catalog: an act that is complete stays at its closing. */
  fromOtherTab: boolean;
}

/** The progress is saved but the state it stands on is not: how to know, and what to say. */
export interface LostState {
  check: () => boolean;
  title: string;
  text: string;
}

interface Props {
  slug: string;
  lost: LostState;
  /** The Playground is another desktop, and has no act to lose. */
  playground?: boolean;
  onLogout: () => void;
  children: (start: SessionStart) => ReactNode;
}

export function CourseSession({ slug, lost, playground = false, onLogout, children }: Props) {
  const { tab, take } = useCourseTab(slug);
  const [taken, setTaken] = useState(false);
  if (tab === 'asking') return null;
  if (tab !== 'mine') {
    const takeIt = () => {
      setTaken(true);
      take();
    };
    return (
      <SessionNotice
        title="Ya tenés este curso abierto en otra pestaña"
        actions={[
          { label: tab === 'taking' ? 'Pasando…' : 'Seguir en esta', onClick: takeIt },
          { label: 'Volver al catálogo', onClick: onLogout },
        ]}
      >
        Si lo jugás en dos a la vez, una pisa lo que hiciste en la otra. Si seguís acá, retomás
        donde quedaste y la otra se pausa.
      </SessionNotice>
    );
  }
  // The key: entering or leaving the Playground is another desktop.
  return (
    <Checked
      key={playground ? 'playground' : 'acts'}
      slug={slug}
      lost={playground ? undefined : lost}
    >
      {(restartOnOpen) => children({ restartOnOpen, fromOtherTab: taken })}
    </Checked>
  );
}

/** The desktop, unless the act's saved state is missing: then the user decides first. */
function Checked({
  slug,
  lost,
  children,
}: {
  slug: string;
  lost: LostState | undefined;
  children: (restartOnOpen: boolean) => ReactNode;
}) {
  const [choice, setChoice] = useState<'ask' | 'restart' | 'go'>(() =>
    lost?.check() ? 'ask' : 'go',
  );
  const missing = choice === 'ask';
  useEffect(() => {
    if (missing) send(slug, 'server-lost');
  }, [slug, missing]);
  if (lost && missing) {
    return (
      <SessionNotice
        title={lost.title}
        actions={[
          { label: 'Reiniciar el acto', onClick: () => setChoice('restart') },
          { label: 'Seguir igual', onClick: () => setChoice('go') },
        ]}
      >
        {lost.text}
      </SessionNotice>
    );
  }
  return children(choice === 'restart');
}
