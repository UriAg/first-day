/**
 * A fictional company where one or more courses happen (docs/vision.md, "Cursos y empresas").
 * Data only: the same company is reused across courses.
 */

export interface Person {
  id: string;
  name: string;
  /** Job title, as shown in the company chat. */
  title: string;
  initials: string;
  color: string;
}

export interface Company {
  slug: string;
  name: string;
  /** The business, in a few words (shown in Spanish): "tienda online". */
  business: string;
  /** The notebook the company gives the user, as shown on the login screen. */
  /** Brand color, for the company logo in the catalog. */
  color: string;
  machine: string;
  /** The user that logs into the notebook. */
  user: string;
  people: Record<string, Person>;
  /** Internal and public sites, by short name. */
  sites: Record<string, string>;
}
