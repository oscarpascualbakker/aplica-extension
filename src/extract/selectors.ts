// Huecos de selectores de los extractores y selectores remotos (CV-646, D-282).
//
// Cada extractor de portal pide sus selectores CSS por "hueco" con nombre (`title`, `description`...).
// `SLOTS` es la lista de huecos de cada portal con los selectores empaquetados, que son el respaldo.
// La web publica en `GET /api/ext/v1/selectors` selectores adicionales para esos mismos huecos: se
// prueban antes que los empaquetados, de modo que un portal que cambia su HTML se arregla sin
// publicar versión en las tiendas.
//
// SOLO DATOS (D-282): cadenas de selectores CSS para huecos que fija cada extractor. Nada de código,
// reglas, pasos ni portales nuevos (política MV3 de la Chrome Web Store: sin código remoto ni
// intérpretes de comandos remotos). Lo que no es un selector (expresiones regulares, recorridos del
// DOM, profundidades) sigue en portals.ts y no se puede configurar. Este módulo no usa red ni APIs de
// la extensión: se empaqueta también en extract.js.

import { PORTAL_KEYS, type PortalKey } from './types';

/** Portales con extractor propio (los únicos que aceptan selectores remotos). */
export const EXTRACTOR_PORTALS = [
  'greenhouse',
  'lever',
  'smartrecruiters',
  'teamtailor',
  'personio',
  'factorial',
  'tecnoempleo',
  'infoempleo',
  'infojobs',
  'indeed',
  'glassdoor',
  'linkedin',
] as const satisfies readonly PortalKey[];

export type ExtractorPortal = (typeof EXTRACTOR_PORTALS)[number];

/** Selectores remotos ya validados: portal, hueco y lista de selectores. */
export type RemoteSelectors = Partial<Record<ExtractorPortal, Record<string, string[]>>>;

/** Devuelve los selectores de un hueco: primero los remotos y después los empaquetados. */
export type Resolver = (slot: string) => string[];

/**
 * Huecos de cada portal con los selectores empaquetados (CV-504, CV-522, CV-645). Los que van en
 * lista se prueban en orden. Los comentarios dicen qué hace el extractor con cada uno.
 */
export const SLOTS: Record<ExtractorPortal, Record<string, string[]>> = {
  greenhouse: {
    pageTitle: ['title'], // "Job Application for <puesto> at <empresa>"
    logo: ['img[alt$=" Logo"]'],
    title: ['.job__title h1'],
    location: ['.job__location div'],
    description: ['.job__description'],
  },
  lever: {
    logo: ['.main-header-logo img'],
    title: ['.posting-headline h2'],
    location: ['.posting-categories .location'],
    workMode: ['.posting-categories .workplaceTypes'],
    sections: ['.posting-page .section.page-centered'],
  },
  smartrecruiters: {
    title: ['[itemprop="title"]'],
    company: ['[itemprop="hiringOrganization"] [itemprop="name"]'],
    addressLocality: ['[itemprop="addressLocality"]'],
    addressRegion: ['[itemprop="addressRegion"]'],
    addressCountry: ['[itemprop="addressCountry"]'],
    workMode: ['spl-job-location'],
    description: ['[itemprop="description"]'],
  },
  teamtailor: {
    title: ['main h1'],
    company: ['meta[property="og:site_name"]'],
    description: ['main .prose'],
  },
  personio: {
    title: ['h1.job-position-title'],
    logo: ['.logo-wrapper img'],
    logoLink: ['a.logo-wrapper'],
    location: ['[class*="TruncatedLocations_locationText"]'],
    item: ['.jb-description-item'],
    itemTitle: ['.detail-block-title'],
    itemBody: ['.detail-block-description'],
  },
  factorial: {
    title: ['h1'],
    logo: ['img.topNav__logo'],
    description: ['.styledText'],
  },
  tecnoempleo: {
    title: ['h1[itemprop="title"]'],
    titleBadge: ['.badge'], // se quita del título
    company: ['a[href*="/re-"] > [itemprop="name"]'],
    listItem: ['li.list-item'], // ubicación y salario, por su etiqueta
    description: ['[itemprop="description"] > div'],
  },
  infoempleo: {
    title: ['.main-title h1'],
    company: ['.companyname a'],
    location: ['ul.details li.block'],
    offer: ['.offer'],
    offerExclude: ['h3.l1-hide'], // se quita de la descripción
    excerptItem: ['.offer-excerpt li'],
    excerptLabel: ['h3'],
    excerptValue: ['p'],
  },
  infojobs: {
    title: ['.ij-OfferDetailHeader-title h1'],
    company: ['.ij-OfferDetailHeader-companyLogo-companyName'],
    logo: ['.ij-OfferDetailHeader-companyLogo img'],
    detailsItem: ['.ij-OfferDetailHeader-detailsList-item'],
    article: ['.ij-OfferDetailPage-mainContent-container > article'],
    articleTitle: ['h3'],
    skills: ['.ij-OfferDetailRequirements-requiredSkills'],
    skillLabel: ['.sui-AtomTag-label'],
  },
  indeed: {
    title: ['[data-testid="vj-job-title"]'],
    company: ['[data-testid="vj-company-name"]'],
    companyInfo: ['[data-testid="company-info-metadata"]'],
    companyLink: ['a'],
    summary: ['[data-testid="structured-job-summary"]'],
    description: ['.simple-job-description-html', '#jobDescriptionText'],
  },
  glassdoor: {
    header: ['[data-test="job-details-header"]'],
    title: ['h1[id^="jd-job-title"]', 'h1'],
    company: ['[class*="EmployerProfile_employerNameHeading"]'],
    location: ['[data-test="location"]'],
    salary: ['[data-test="detailSalary"]'],
    description: ['[class*="JobDetails_jobDescription"]'],
  },
  linkedin: {
    // Página de invitado.
    guestTitle: ['h1.top-card-layout__title'],
    guestCompany: ['.topcard__org-name-link'],
    guestLocation: ['.topcard__flavor--bullet'],
    guestDescription: ['.show-more-less-html__markup'],
    // Con sesión iniciada (CV-645).
    aboutTheJob: ['[componentkey^="JobDetails_AboutTheJob_"]'],
    descriptionBox: ['[data-testid="expandable-text-box"]'],
    descriptionBoxExclude: ['[componentkey^="JobDetails"]', 'li'], // bloques con nombre y listas
    descriptionButton: ['[data-testid="expandable-text-button"]', 'button'], // se quitan de la caja
    companyLink: ['a[href*="/company/"]'],
    cardText: ['p'],
    cardLocation: ['span'],
    labels: ['a span span'],
  },
};

/** Límites del contrato (D-282). */
export const MAX_SLOTS_PER_PORTAL = 20;
export const MAX_SELECTORS_PER_SLOT = 5;
export const MAX_SELECTOR_LENGTH = 300;
const SLOT_NAME = /^[a-z][A-Za-z0-9]{0,39}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isExtractorPortal(key: string): key is ExtractorPortal {
  return Object.hasOwn(SLOTS, key) && (PORTAL_KEYS as readonly string[]).includes(key);
}

/**
 * Valida lo que sirve la web (CV-646, D-282): versión 1, solo portales con extractor y solo huecos
 * que ese extractor conoce. Lo que no cumple se descarta entrada por entrada, sin tirar el resto.
 * Se vuelve a llamar en la página, sin fiarse de lo que llegó (inject.ts). Función pura.
 */
export function parseRemoteSelectors(value: unknown): RemoteSelectors {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.portals)) return {};
  const result: RemoteSelectors = {};
  for (const [portal, slots] of Object.entries(value.portals)) {
    if (!isExtractorPortal(portal) || !isRecord(slots)) continue;
    const known = SLOTS[portal];
    const accepted: Record<string, string[]> = {};
    for (const [slot, list] of Object.entries(slots)) {
      if (Object.keys(accepted).length >= MAX_SLOTS_PER_PORTAL) break;
      if (!SLOT_NAME.test(slot) || !Object.hasOwn(known, slot) || !Array.isArray(list)) continue;
      const selectors = list
        .filter((s): s is string => typeof s === 'string' && s.trim() !== '' && s.length <= MAX_SELECTOR_LENGTH)
        .slice(0, MAX_SELECTORS_PER_SLOT);
      if (selectors.length > 0) accepted[slot] = selectors;
    }
    if (Object.keys(accepted).length > 0) result[portal] = accepted;
  }
  return result;
}

/** Resolutor de huecos de un portal: remotos primero, empaquetados después (D-282). */
export function createResolver(portal: ExtractorPortal, remote: RemoteSelectors = {}): Resolver {
  const bundled = SLOTS[portal];
  const extra = remote[portal] ?? {};
  return (slot) => [...(Object.hasOwn(extra, slot) ? (extra[slot] ?? []) : []), ...(Object.hasOwn(bundled, slot) ? (bundled[slot] ?? []) : [])];
}

export function hasExtractor(portal: PortalKey): portal is ExtractorPortal {
  return (EXTRACTOR_PORTALS as readonly string[]).includes(portal);
}

// ---------- Consultas seguras: un selector inválido se salta (CV-646) ----------

/** Primer elemento que exista, probando los selectores en orden. */
export function firstEl(root: ParentNode, selectors: string[]): Element | null {
  for (const selector of selectors) {
    try {
      const el = root.querySelector(selector);
      if (el) return el;
    } catch {
      // Selector inválido: se salta.
    }
  }
  return null;
}

/** Los elementos del primer selector que encuentre alguno. */
export function allEls(root: ParentNode, selectors: string[]): Element[] {
  for (const selector of selectors) {
    try {
      const found = Array.from(root.querySelectorAll(selector));
      if (found.length > 0) return found;
    } catch {
      // Selector inválido: se salta.
    }
  }
  return [];
}

/** Los elementos que cumplen cualquiera de los selectores (para quitar o excluir), sin repetir. */
export function unionEls(root: ParentNode, selectors: string[]): Element[] {
  const found = new Set<Element>();
  for (const selector of selectors) {
    try {
      for (const el of Array.from(root.querySelectorAll(selector))) found.add(el);
    } catch {
      // Selector inválido: se salta.
    }
  }
  return [...found];
}

/** El ancestro más cercano (o el propio elemento) que cumple cualquiera de los selectores. */
export function closestAny(el: Element, selectors: string[]): Element | null {
  for (const selector of selectors) {
    try {
      const found = el.closest(selector);
      if (found) return found;
    } catch {
      // Selector inválido: se salta.
    }
  }
  return null;
}
