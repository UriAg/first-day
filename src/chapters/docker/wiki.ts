/**
 * Lumen's intranet Wiki, as the Browser shows it. Read from chapters/docker/lumen-wiki.md, its
 * source of truth (the HTML comment with design notes is dropped when rendering).
 */
import onboarding from '../../../chapters/docker/lumen-wiki.md?raw';
import { LUMEN } from '../../companies/lumen';

export const WIKI_ONBOARDING_URL = `${LUMEN.sites.wiki}/plataforma/onboarding`;

export const WIKI_PAGES = [
  {
    url: WIKI_ONBOARDING_URL,
    title: 'Wiki · Onboarding',
    trail: ['Plataforma', 'Onboarding'],
    source: onboarding,
  },
];
