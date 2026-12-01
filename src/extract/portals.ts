// Extractores por portal (CV-504). Se usan solo cuando el JSON-LD no existe o le falta algo:
// completan puesto, empresa, descripción, ubicación, modalidad y salario con los selectores
// que cada portal publica en su HTML. Los selectores salen de páginas reales descargadas
// (fixtures en tests/fixtures, con datos ficticios). Portales sin fixture real no tienen
// extractor propio: los cubren el JSON-LD y la selección.
//
// La modalidad solo se deduce de etiquetas claras o atributos estructurados, nunca del texto
// libre de la oferta.

import { elementToText, inlineText } from './text';
import type { OfferFields, PortalKey, WorkMode } from './types';

export type PortalExtractor = (doc: Document) => Partial<OfferFields>;

/** Clave del portal por el hostname de la pestaña. */
export function portalFromHost(hostname: string): PortalKey {
  const host = hostname.toLowerCase();
  const is = (domain: string): boolean => host === domain || host.endsWith(`.${domain}`);
  if (is('linkedin.com')) return 'linkedin';
  if (is('infojobs.net')) return 'infojobs';
  if (is('indeed.com')) return 'indeed';
  if (is('infoempleo.com')) return 'infoempleo';
  if (is('tecnoempleo.com')) return 'tecnoempleo';
  if (/(^|\.)glassdoor\.[a-z.]+$/.test(host)) return 'glassdoor';
  if (is('myworkdayjobs.com')) return 'workday';
  if (is('greenhouse.io')) return 'greenhouse';
  if (is('lever.co')) return 'lever';
  if (is('smartrecruiters.com')) return 'smartrecruiters';
  if (is('workable.com')) return 'workable';
  if (is('teamtailor.com')) return 'teamtailor';
  if (is('personio.de') || is('personio.com')) return 'personio';
  if (is('factorialhr.com') || is('factorialhr.es') || /(^|\.)factorial\.(com|co)$/.test(host)) return 'factorial';
  return 'other';
}

function textOf(doc: ParentNode, selector: string): string {
  const el = doc.querySelector(selector);
  return el ? inlineText(el.textContent) : '';
}

function attrOf(doc: ParentNode, selector: string, attribute: string): string {
  return inlineText(doc.querySelector(selector)?.getAttribute(attribute));
}

/** Descripción de varios bloques, uno tras otro. */
function blocksText(blocks: Element[]): string {
  return blocks.map((block) => elementToText(block)).filter(Boolean).join('\n\n');
}

/** Modalidad a partir de una etiqueta clara del portal (o un valor de atributo estructurado). */
export function workModeFromLabel(label: string): WorkMode | null {
  const value = label.toLowerCase().replace(/[\s_-]+/g, '');
  if (['onsite', 'presencial', 'enoficina'].includes(value)) return 'presencial';
  if (['hybrid', 'hibrido', 'híbrido'].includes(value)) return 'hibrido';
  if (['remote', 'remoto', 'enremoto', 'teletrabajo'].includes(value)) return 'remoto';
  return null;
}

const greenhouse: PortalExtractor = (doc) => {
  const titleTag = textOf(doc, 'title');
  const atCompany = /^Job Application for .+ at (.+)$/.exec(titleTag)?.[1] ?? '';
  const logo = attrOf(doc, 'img[alt$=" Logo"]', 'alt').replace(/ Logo$/, '');
  const description = doc.querySelector('.job__description');
  return {
    title: textOf(doc, '.job__title h1'),
    company: logo || inlineText(atCompany),
    location: textOf(doc, '.job__location div'),
    description: description ? elementToText(description) : '',
  };
};

const lever: PortalExtractor = (doc) => {
  const logo = attrOf(doc, '.main-header-logo img', 'alt').replace(/ logo$/i, '');
  const sections = Array.from(doc.querySelectorAll('.posting-page .section.page-centered')).filter(
    (el) => !el.classList.contains('posting-header') && !el.classList.contains('last-section-apply'),
  );
  return {
    title: textOf(doc, '.posting-headline h2'),
    company: logo,
    location: textOf(doc, '.posting-categories .location'),
    workMode: workModeFromLabel(textOf(doc, '.posting-categories .workplaceTypes')),
    description: blocksText(sections),
  };
};

const smartrecruiters: PortalExtractor = (doc) => {
  const parts = ['addressLocality', 'addressRegion', 'addressCountry']
    .map((prop) => attrOf(doc, `[itemprop="${prop}"]`, 'content'))
    .filter(Boolean);
  const description = doc.querySelector('[itemprop="description"]');
  return {
    title: textOf(doc, '[itemprop="title"]'),
    company: attrOf(doc, '[itemprop="hiringOrganization"] [itemprop="name"]', 'content'),
    location: [...new Set(parts)].join(', '),
    workMode: workModeFromLabel(attrOf(doc, 'spl-job-location', 'workplacetype')),
    description: description ? elementToText(description) : '',
  };
};

const teamtailor: PortalExtractor = (doc) => {
  const description = doc.querySelector('main .prose');
  return {
    title: textOf(doc, 'main h1'),
    company: attrOf(doc, 'meta[property="og:site_name"]', 'content'),
    description: description ? elementToText(description) : '',
  };
};

const personio: PortalExtractor = (doc) => {
  const items = Array.from(doc.querySelectorAll('.jb-description-item')).map((item) => {
    const heading = textOf(item, '.detail-block-title');
    const body = item.querySelector('.detail-block-description');
    return [heading, body ? elementToText(body) : ''].filter(Boolean).join('\n\n');
  });
  return {
    title: textOf(doc, 'h1.job-position-title'),
    company: attrOf(doc, '.logo-wrapper img', 'alt') || attrOf(doc, 'a.logo-wrapper', 'aria-label'),
    location: textOf(doc, '[class*="TruncatedLocations_locationText"]'),
    description: items.filter(Boolean).join('\n\n'),
  };
};

const factorial: PortalExtractor = (doc) => {
  const description = doc.querySelector('.styledText');
  return {
    title: textOf(doc, 'h1'),
    company: attrOf(doc, 'img.topNav__logo', 'alt').replace(/ logo$/i, ''),
    description: description ? elementToText(description) : '',
  };
};

/** Valor de un `li.list-item` de Tecnoempleo a partir de su etiqueta ("Ubicación", "Salario"). */
function tecnoempleoItem(doc: Document, label: string): string {
  for (const li of Array.from(doc.querySelectorAll('li.list-item'))) {
    const spans = Array.from(li.querySelectorAll(':scope > span'));
    const last = spans[spans.length - 1];
    if (last && inlineText(last.textContent) === label) return inlineText(spans[0]?.textContent);
  }
  return '';
}

const tecnoempleo: PortalExtractor = (doc) => {
  const heading = doc.querySelector('h1[itemprop="title"]');
  const clone = heading?.cloneNode(true) as Element | undefined;
  clone?.querySelectorAll('.badge').forEach((badge) => {
    badge.remove();
  });
  const description = doc.querySelector('[itemprop="description"] > div');
  return {
    title: inlineText(clone?.textContent),
    company: textOf(doc, 'a[href*="/re-"] > [itemprop="name"]'),
    location: tecnoempleoItem(doc, 'Ubicación'),
    salary: tecnoempleoItem(doc, 'Salario'),
    description: description ? elementToText(description) : '',
  };
};

const infoempleo: PortalExtractor = (doc) => {
  const location = textOf(doc, 'ul.details li.block');
  let title = textOf(doc, '.main-title h1');
  // El h1 de Infoempleo termina en " en <ubicación>".
  if (location && title.endsWith(` en ${location}`)) title = title.slice(0, -` en ${location}`.length);
  const offer = doc.querySelector('.offer')?.cloneNode(true) as Element | undefined;
  offer?.querySelectorAll('h3.l1-hide').forEach((heading) => {
    heading.remove();
  });
  let salary = '';
  for (const li of Array.from(doc.querySelectorAll('.offer-excerpt li'))) {
    if (textOf(li, 'h3') === 'Salario') salary = textOf(li, 'p');
  }
  return {
    title,
    company: textOf(doc, '.companyname a'),
    location,
    salary: /\d/.test(salary) ? salary : '',
    description: offer ? elementToText(offer) : '',
  };
};

// Página de invitado de LinkedIn (/jobs/view/<id> sin sesión).
const linkedinGuest: PortalExtractor = (doc) => {
  const description = doc.querySelector('.show-more-less-html__markup');
  return {
    title: textOf(doc, 'h1.top-card-layout__title'),
    company: textOf(doc, '.topcard__org-name-link'),
    location: textOf(doc, '.topcard__flavor--bullet'),
    description: description ? elementToText(description) : '',
  };
};

/** `b` va antes que `a` en el documento (Node.DOCUMENT_POSITION_PRECEDING). */
const PRECEDING = 2;

/** Salario en una etiqueta de la tarjeta: una cifra con moneda. */
const SALARY_LABEL = /(?:[€$£]|\b(?:EUR|USD|GBP)\b)\s*\d|\d[\d.,]*\s*[kK]?\s*(?:[€$£]|\b(?:EUR|USD|GBP)\b)/;

/**
 * El bloque "About the job" de LinkedIn con sesión y la caja con su descripción. Varias estrategias,
 * de la más precisa a la más general, para que un cambio de LinkedIn no deje la lectura en blanco
 * (CV-645):
 *
 * 1. `componentkey="JobDetails_AboutTheJob_<id>"`, el anclaje de nov. 2026.
 * 2. La primera `data-testid="expandable-text-box"` fuera de los bloques con nombre
 *    (`componentkey="JobDetails…"`: "About the company", "Premium Company Insights"…) y de las
 *    listas. Desde dic. 2026 el bloque de la oferta lleva un `componentkey` aleatorio, pero esos
 *    otros bloques, que también tienen cajas así, siguen con nombre.
 *
 * Ninguna depende del texto visible ("About the job", "Acerca del empleo"), que cambia con el idioma.
 */
function linkedinAboutTheJob(doc: Document): { about: Element; box: Element | null } | null {
  const named = doc.querySelector('[componentkey^="JobDetails_AboutTheJob_"]');
  if (named) return { about: named, box: named.querySelector('[data-testid="expandable-text-box"]') };
  const box = Array.from(doc.querySelectorAll('[data-testid="expandable-text-box"]')).find(
    (el) => !el.closest('[componentkey^="JobDetails"], li'),
  );
  return box ? { about: box, box } : null;
}

// LinkedIn con sesión iniciada (interfaz de 2026): las clases están ofuscadas y no hay JSON-LD.
// La descripción va en el bloque "About the job" (`linkedinAboutTheJob`), y la tarjeta de arriba
// es la del último enlace a una empresa antes de ese bloque (en la búsqueda, la lista de la
// izquierda tiene otros antes). En la tarjeta, el primer párrafo después de la empresa es el puesto
// y el siguiente empieza por la ubicación ("Ciudad, Región, País · hace 1 semana · ..."); las
// etiquetas son enlaces con la modalidad, la jornada y, si lo publica, el salario.
const linkedinSignedIn: PortalExtractor = (doc) => {
  const found = linkedinAboutTheJob(doc);
  if (!found) return {};
  const { about } = found;
  // La descripción, sin el botón "… more" que la despliega (va dentro de la caja).
  const box = found.box?.cloneNode(true) as Element | undefined;
  box?.querySelectorAll('[data-testid="expandable-text-button"], button').forEach((el) => {
    el.remove();
  });
  const fields: Partial<OfferFields> = { description: box ? elementToText(box) : '' };

  const companyLink = Array.from(doc.querySelectorAll('a[href*="/company/"]'))
    .filter((a) => (about.compareDocumentPosition(a) & PRECEDING) !== 0 && inlineText(a.textContent) !== '')
    .at(-1);
  if (!companyLink) return fields;
  fields.company = inlineText(companyLink.textContent);

  // Se sube desde la empresa hasta el bloque que tiene, detrás de ella, el puesto y la ubicación.
  let card: Element | null = companyLink.parentElement;
  for (let depth = 0; card && depth < 8; depth++, card = card.parentElement) {
    const after = Array.from(card.querySelectorAll('p')).filter(
      (p) => (companyLink.compareDocumentPosition(p) & PRECEDING) === 0 && !companyLink.contains(p) && inlineText(p.textContent) !== '',
    );
    const [titleP, metaP] = after;
    if (!titleP || !metaP) continue;
    fields.title = inlineText(titleP.textContent);
    fields.location = inlineText(metaP.querySelector('span')?.textContent ?? metaP.textContent).split(' · ')[0] ?? '';
    break;
  }

  // Las etiquetas van en un bloque aparte, entre la tarjeta y "About the job".
  const between = (el: Element): boolean =>
    (companyLink.compareDocumentPosition(el) & PRECEDING) === 0 && (about.compareDocumentPosition(el) & PRECEDING) !== 0;
  const labels = Array.from(doc.querySelectorAll('a span span'))
    .filter(between)
    .map((el) => inlineText(el.textContent))
    .filter((label) => label.length <= 60);
  for (const label of labels) {
    const mode = workModeFromLabel(label);
    if (mode && !fields.workMode) fields.workMode = mode;
    if (!fields.salary && SALARY_LABEL.test(label)) fields.salary = label;
  }
  return fields;
};

/** Salario: una cifra con moneda en cualquier parte de la etiqueta ("De 24.000 € a 50.000 € al año"). */
const SALARY_TEXT = /\d[\d.,]*\s*(?:[kK]\s*)?(?:€|\$|£|\b(?:EUR|USD|GBP)\b)|(?:€|\$|£)\s*\d/;

/** Texto de las hojas (elementos sin hijos con texto) de un bloque, en orden. */
function leafTexts(root: ParentNode | null | undefined): string[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll('*'))
    .filter((el) => el.children.length === 0)
    .map((el) => inlineText(el.textContent))
    .filter(Boolean);
}

// InfoJobs (CV-522, captura de nov. 2026). Cabecera con el puesto, la empresa y una lista de
// datos (ubicación, modalidad, salario, experiencia, contrato) sin etiquetas: se reconoce cada
// uno por su forma. El cuerpo son dos artículos, "Requisitos" y "Descripción"; el tercero
// ("N inscritos...") no es de la oferta.
const infojobs: PortalExtractor = (doc) => {
  const items = Array.from(doc.querySelectorAll('.ij-OfferDetailHeader-detailsList-item')).map((item) => inlineText(item.textContent));
  let workMode: WorkMode | null = null;
  let salary = '';
  for (const item of items) {
    workMode ??= workModeFromLabel(item);
    if (!salary && SALARY_TEXT.test(item)) salary = item;
  }
  const articles = Array.from(doc.querySelectorAll('.ij-OfferDetailPage-mainContent-container > article'))
    .filter((article) => ['Descripción', 'Requisitos'].includes(textOf(article, 'h3')))
    .map((article) => {
      // Los conocimientos son etiquetas seguidas, sin separador: se pasan a "PHP, Python".
      const clone = article.cloneNode(true) as Element;
      clone.querySelectorAll('.ij-OfferDetailRequirements-requiredSkills').forEach((skills) => {
        skills.textContent = Array.from(skills.querySelectorAll('.sui-AtomTag-label'))
          .map((label) => inlineText(label.textContent))
          .filter(Boolean)
          .join(', ');
      });
      return clone;
    });
  // La descripción primero, como la lee la persona; los requisitos después.
  articles.sort((a, b) => Number(textOf(b, 'h3') === 'Descripción') - Number(textOf(a, 'h3') === 'Descripción'));
  const first = items[0] ?? '';
  return {
    title: textOf(doc, '.ij-OfferDetailHeader-title h1'),
    company:
      textOf(doc, '.ij-OfferDetailHeader-companyLogo-companyName') ||
      attrOf(doc, '.ij-OfferDetailHeader-companyLogo img', 'alt').replace(/ - Ofertas de trabajo$/, ''),
    location: first && !workModeFromLabel(first) && !SALARY_TEXT.test(first) ? first : '',
    workMode,
    salary,
    description: blocksText(articles),
  };
};

// Indeed (CV-522, capturas de nov. 2026 de `viewjob?jk=` y de la lista con la oferta abierta a
// la derecha). Las clases son de React Native Web (`css-xxxx`) y cambian; las anclas estables son
// los `data-testid` de la oferta abierta (`vj-*`, `company-info-metadata`,
// `structured-job-summary`), que no llevan las tarjetas de la lista. En la cabecera, la empresa
// es un enlace o `vj-company-name`, y luego vienen la nota ("·", "4.8") y la ubicación.
const indeed: PortalExtractor = (doc) => {
  const meta = doc.querySelector('[data-testid="company-info-metadata"]');
  const company = textOf(doc, '[data-testid="vj-company-name"]') || inlineText(meta?.querySelector('a')?.textContent);
  const location =
    leafTexts(meta).find((text) => text !== company && text !== '·' && !/^\d(?:[.,]\d)?$/.test(text) && !SALARY_TEXT.test(text)) ?? '';
  const summary = leafTexts(doc.querySelector('[data-testid="structured-job-summary"]'));
  const description = doc.querySelector('.simple-job-description-html') ?? doc.querySelector('#jobDescriptionText');
  return {
    title: textOf(doc, '[data-testid="vj-job-title"]'),
    company,
    location,
    workMode: summary.map(workModeFromLabel).find(Boolean) ?? null,
    salary: summary.find((text) => SALARY_TEXT.test(text)) ?? '',
    description: description ? elementToText(description) : '',
  };
};

// Glassdoor (CV-522, capturas de nov. 2026). La oferta suelta (`/job-listing/`) trae JSON-LD
// completo; la lista con la oferta abierta a la derecha, no. Las clases son de CSS Modules
// (`JobDetails_jobDescription__<hash>`): se buscan por el prefijo. La cabecera de la oferta
// abierta es `data-test="job-details-header"`; las tarjetas de la lista tienen sus propios
// `job-title` y `emp-location`, que no cuentan.
const glassdoor: PortalExtractor = (doc) => {
  const header = doc.querySelector('[data-test="job-details-header"]');
  if (!header) return {};
  const description = doc.querySelector('[class*="JobDetails_jobDescription"]');
  return {
    title: textOf(header, 'h1[id^="jd-job-title"]') || textOf(header, 'h1'),
    company: textOf(header, '[class*="EmployerProfile_employerNameHeading"]'),
    location: textOf(header, '[data-test="location"]'),
    salary: textOf(header, '[data-test="detailSalary"]').replace(/\s*\(.*\)$/, ''),
    description: description ? elementToText(description) : '',
  };
};

// LinkedIn: la página de invitado y, si no está, la de con sesión.
const linkedin: PortalExtractor = (doc) => {
  const guest = linkedinGuest(doc);
  return guest.title || guest.description ? guest : linkedinSignedIn(doc);
};

export const EXTRACTORS: Partial<Record<PortalKey, PortalExtractor>> = {
  greenhouse,
  lever,
  smartrecruiters,
  teamtailor,
  personio,
  factorial,
  tecnoempleo,
  infoempleo,
  infojobs,
  indeed,
  glassdoor,
  linkedin,
};
