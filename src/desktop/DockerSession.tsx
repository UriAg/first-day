import { dockerChapter } from '../chapters/docker';
import { CourseSession, type LostState } from './CourseSession';
import { DockerDesktop } from './DockerDesktop';
import { serverLost } from './serverLost';

interface Props {
  onLogout: () => void;
  playground: boolean;
  onPlayground: () => void;
}

const LOST: LostState = {
  check: serverLost,
  title: 'No encontramos tus cambios en el servidor',
  text: 'Tu progreso está, pero el navegador no guardó lo que habías hecho en el servidor durante este acto. Lo más seguro es reiniciar el acto. Si seguís, el servidor va a estar como al principio del acto y puede que tengas que repetir pasos.',
};

/** The Docker desktop, once its session is settled (`CourseSession`). */
export function DockerSession(props: Props) {
  return (
    <CourseSession
      slug={dockerChapter.slug}
      lost={LOST}
      playground={props.playground}
      onLogout={props.onLogout}
    >
      {(start) => <DockerDesktop {...props} {...start} />}
    </CourseSession>
  );
}
