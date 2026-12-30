/**
 * What has to be settled before the Docker desktop opens: that no other tab is playing the
 * course, and that the server the saved progress stands on is still there.
 */
import { useEffect, useState } from 'react';
import { DockerDesktop } from './DockerDesktop';
import { useCourseTab } from './courseTab';
import { send } from './metrics/send';
import { serverLost } from './serverLost';
import { SessionNotice } from './SessionNotice';
import { dockerChapter } from '../chapters/docker';

interface Props {
  onLogout: () => void;
  playground: boolean;
  onPlayground: () => void;
}

export function DockerSession(props: Props) {
  const { tab, take } = useCourseTab(dockerChapter.slug);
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
          { label: 'Volver al catálogo', onClick: props.onLogout },
        ]}
      >
        Si lo jugás en dos a la vez, una pisa lo que hiciste en la otra. Si seguís acá, retomás
        donde quedaste y la otra se pausa.
      </SessionNotice>
    );
  }
  // The key: entering or leaving the Playground is another desktop.
  return <Checked key={props.playground ? 'playground' : 'acts'} {...props} taken={taken} />;
}

/** The desktop, unless the act's server is missing: then the user decides first. */
function Checked({ onLogout, playground, onPlayground, taken }: Props & { taken: boolean }) {
  const [choice, setChoice] = useState<'ask' | 'restart' | 'go'>(() =>
    !playground && serverLost() ? 'ask' : 'go',
  );
  const lost = choice === 'ask';
  useEffect(() => {
    if (lost) send(dockerChapter.slug, 'server-lost');
  }, [lost]);
  if (lost) {
    return (
      <SessionNotice
        title="No encontramos tus cambios en el servidor"
        actions={[
          { label: 'Reiniciar el acto', onClick: () => setChoice('restart') },
          { label: 'Seguir igual', onClick: () => setChoice('go') },
        ]}
      >
        Tu progreso está, pero el navegador no guardó lo que habías hecho en el servidor durante
        este acto. Lo más seguro es reiniciar el acto. Si seguís, el servidor va a estar como al
        principio del acto y puede que tengas que repetir pasos.
      </SessionNotice>
    );
  }
  return (
    <DockerDesktop
      onLogout={onLogout}
      playground={playground}
      onPlayground={onPlayground}
      restartOnOpen={choice === 'restart'}
      fromOtherTab={taken}
    />
  );
}
