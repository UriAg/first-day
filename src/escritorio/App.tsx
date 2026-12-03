import type { ReactNode } from 'react';
import { courses } from '../capitulos/catalogo';
import { EscritorioDocker } from './EscritorioDocker';
import { Sesion } from './Sesion';

/** El escritorio de cada curso disponible. Cada curso arma el suyo, con sus propias apps. */
const DESKTOPS: Record<string, (logout: () => void) => ReactNode> = {
  docker: (logout) => <EscritorioDocker onLogout={logout} />,
};

export function App() {
  return (
    <Sesion
      user="dev"
      machine="Notebook de Lumen"
      options={courses}
      renderSession={(slug, logout) => DESKTOPS[slug]?.(logout) ?? null}
    />
  );
}
