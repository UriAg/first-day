import { solidChapter } from '../chapters/solid';
import { CourseSession, type LostState } from './CourseSession';
import { solidLost } from './solid/solidLost';
import { SolidDesktop } from './SolidDesktop';

interface Props {
  onLogout: () => void;
  playground: boolean;
  onPlayground: () => void;
}

const LOST: LostState = {
  check: solidLost,
  title: 'No encontramos tu código',
  text: 'Tu progreso está, pero el navegador no guardó los cambios que habías hecho en el proyecto durante este acto. Lo más seguro es reiniciar el acto. Si seguís, el proyecto va a estar como al principio del acto y puede que tengas que repetir pasos.',
};

/** The SOLID desktop, once its session is settled (`CourseSession`). */
export function SolidSession(props: Props) {
  return (
    <CourseSession
      slug={solidChapter.slug}
      lost={LOST}
      playground={props.playground}
      onLogout={props.onLogout}
    >
      {(start) => <SolidDesktop {...props} {...start} />}
    </CourseSession>
  );
}
