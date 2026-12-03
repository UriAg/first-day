/**
 * Una empresa ficticia donde pasan uno o más cursos (docs/vision.md, "Cursos y empresas").
 * Son solo datos: la misma empresa se reutiliza en cursos distintos.
 */

export interface Person {
  id: string;
  name: string;
  /** El puesto, como se ve en el chat de la empresa. */
  title: string;
  initials: string;
  color: string;
}

export interface Company {
  slug: string;
  name: string;
  /** El negocio, en pocas palabras: "tienda online". */
  business: string;
  /** La notebook que la empresa le da al usuario, como se ve en el inicio de sesión. */
  machine: string;
  /** El usuario con el que se entra a la notebook. */
  user: string;
  people: Record<string, Person>;
  /** Sitios internos y públicos, por nombre corto. */
  sites: Record<string, string>;
}
