// Extractores por portal (CV-504). Se usan solo cuando el JSON-LD no existe o le falta algo:
// completan puesto, empresa, descripción, ubicación, modalidad y salario con los selectores
// que cada portal publica en su HTML. Los selectores salen de páginas reales descargadas
// (fixtures en tests/fixtures, con datos ficticios). Portales sin fixture real no tienen
// extractor propio: los cubren el JSON-LD y la selección.
//
// La modalidad solo se deduce de etiquetas claras o atributos estructurados, nunca del texto
// libre de la oferta.

import { allEls, closestAny, firstEl, unionEls, type Resolver } from './selectors';
import { elementToText, inlineText } from './text';
import type { OfferFields, PortalKey, WorkMode } from './types';

// Cada selector CSS pasa por un hueco con nombre (`slot('title')`, CV-646, D-282): la lista de huecos
// y sus selectores empaquetados está en selectors.ts, y la web puede añadir otros que se prueban antes.
// Aquí queda la lógica (expresiones regulares, recorridos del DOM, profundidades), que no es configurable.
export type PortalExtractor = (doc: Document, slot: Resolver) => Partial<OfferFields>;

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
  if (is('jobs.ashbyhq.com')) return 'ashby';
  if (is('factorialhr.com') || is('factorialhr.es') || /(^|\.)factorial\.(com|co)$/.test(host)) return 'factorial';
  return 'other';
}

/** Texto del primer elemento que exista con texto no vacío, probando los selectores en orden. */
function textOf(root: ParentNode, selectors: string[]): string {
  for (const selector of selectors) {
    const text = inlineText(firstEl(root, [selector])?.textContent);
    if (text) return text;
  }
  return '';
}

/** Valor del atributo del primer elemento que exista con ese atributo no vacío. */
function attrOf(root: ParentNode, selectors: string[], attribute: string): string {
  for (const selector of selectors) {
    const value = inlineText(firstEl(root, [selector])?.getAttribute(attribute));
    if (value) return value;
  }
  return '';
}

/** Texto (con su estructura) del primer elemento que exista, o vacío. */
function bodyOf(root: ParentNode, selectors: string[]): string {
  const el = firstEl(root, selectors);
  return el ? elementToText(el) : '';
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

const greenhouse: PortalExtractor = (doc, slot) => {
  const titleTag = textOf(doc, slot('pageTitle'));
  const atCompany = /^Job Application for .+ at (.+)$/.exec(titleTag)?.[1] ?? '';
  const logo = attrOf(doc, slot('logo'), 'alt').replace(/ Logo$/, '');
  return {
    title: textOf(doc, slot('title')),
    company: logo || inlineText(atCompany),
    location: textOf(doc, slot('location')),
    description: bodyOf(doc, slot('description')),
  };
};

const lever: PortalExtractor = (doc, slot) => {
  const logo = attrOf(doc, slot('logo'), 'alt').replace(/ logo$/i, '');
  const sections = allEls(doc, slot('sections')).filter(
    (el) => !el.classList.contains('posting-header') && !el.classList.contains('last-section-apply'),
  );
  return {
    title: textOf(doc, slot('title')),
    company: logo,
    location: textOf(doc, slot('location')),
    workMode: workModeFromLabel(textOf(doc, slot('workMode'))),
    description: blocksText(sections),
  };
};

const smartrecruiters: PortalExtractor = (doc, slot) => {
  // Un hueco por parte de la dirección (CV-646): los selectores se construían con una plantilla.
  const parts = ['addressLocality', 'addressRegion', 'addressCountry'].map((part) => attrOf(doc, slot(part), 'content')).filter(Boolean);
  return {
    title: textOf(doc, slot('title')),
    company: attrOf(doc, slot('company'), 'content'),
    location: [...new Set(parts)].join(', '),
    workMode: workModeFromLabel(attrOf(doc, slot('workMode'), 'workplacetype')),
    description: bodyOf(doc, slot('description')),
  };
};

const teamtailor: PortalExtractor = (doc, slot) => ({
  title: textOf(doc, slot('title')),
  company: attrOf(doc, slot('company'), 'content'),
  description: bodyOf(doc, slot('description')),
});

const personio: PortalExtractor = (doc, slot) => {
  const items = allEls(doc, slot('item')).map((item) => {
    const heading = textOf(item, slot('itemTitle'));
    return [heading, bodyOf(item, slot('itemBody'))].filter(Boolean).join('\n\n');
  });
  return {
    title: textOf(doc, slot('title')),
    company: attrOf(doc, slot('logo'), 'alt') || attrOf(doc, slot('logoLink'), 'aria-label'),
    location: textOf(doc, slot('location')),
    description: items.filter(Boolean).join('\n\n'),
  };
};

const factorial: PortalExtractor = (doc, slot) => ({
  title: textOf(doc, slot('title')),
  company: attrOf(doc, slot('logo'), 'alt').replace(/ logo$/i, ''),
  description: bodyOf(doc, slot('description')),
});

/** Valor de un `li.list-item` de Tecnoempleo a partir de su etiqueta ("Ubicación", "Salario"). */
function tecnoempleoItem(doc: Document, slot: Resolver, label: string): string {
  for (const li of allEls(doc, slot('listItem'))) {
    const spans = Array.from(li.querySelectorAll(':scope > span'));
    const last = spans[spans.length - 1];
    if (last && inlineText(last.textContent) === label) return inlineText(spans[0]?.textContent);
  }
  return '';
}

const tecnoempleo: PortalExtractor = (doc, slot) => {
  const heading = firstEl(doc, slot('title'));
  const clone = heading?.cloneNode(true) as Element | undefined;
  if (clone) {
    for (const badge of unionEls(clone, slot('titleBadge'))) badge.remove();
  }
  return {
    title: inlineText(clone?.textContent),
    company: textOf(doc, slot('company')),
    location: tecnoempleoItem(doc, slot, 'Ubicación'),
    salary: tecnoempleoItem(doc, slot, 'Salario'),
    description: bodyOf(doc, slot('description')),
  };
};

const infoempleo: PortalExtractor = (doc, slot) => {
  const location = textOf(doc, slot('location'));
  let title = textOf(doc, slot('title'));
  // El h1 de Infoempleo termina en " en <ubicación>".
  if (location && title.endsWith(` en ${location}`)) title = title.slice(0, -` en ${location}`.length);
  const offer = firstEl(doc, slot('offer'))?.cloneNode(true) as Element | undefined;
  if (offer) {
    for (const heading of unionEls(offer, slot('offerExclude'))) heading.remove();
  }
  let salary = '';
  for (const li of allEls(doc, slot('excerptItem'))) {
    if (textOf(li, slot('excerptLabel')) === 'Salario') salary = textOf(li, slot('excerptValue'));
  }
  return {
    title,
    company: textOf(doc, slot('company')),
    location,
    salary: /\d/.test(salary) ? salary : '',
    description: offer ? elementToText(offer) : '',
  };
};

// Página de invitado de LinkedIn (/jobs/view/<id> sin sesión).
const linkedinGuest: PortalExtractor = (doc, slot) => ({
  title: textOf(doc, slot('guestTitle')),
  company: textOf(doc, slot('guestCompany')),
  location: textOf(doc, slot('guestLocation')),
  description: bodyOf(doc, slot('guestDescription')),
});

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
function linkedinAboutTheJob(doc: Document, slot: Resolver): { about: Element; box: Element | null } | null {
  const named = firstEl(doc, slot('aboutTheJob'));
  if (named) return { about: named, box: firstEl(named, slot('descriptionBox')) };
  const exclude = slot('descriptionBoxExclude');
  const box = allEls(doc, slot('descriptionBox')).find((el) => !closestAny(el, exclude));
  return box ? { about: box, box } : null;
}

// LinkedIn con sesión iniciada (interfaz de 2026): las clases están ofuscadas y no hay JSON-LD.
// La descripción va en el bloque "About the job" (`linkedinAboutTheJob`), y la tarjeta de arriba
// es la del último enlace a una empresa antes de ese bloque (en la búsqueda, la lista de la
// izquierda tiene otros antes). En la tarjeta, el primer párrafo después de la empresa es el puesto
// y el siguiente empieza por la ubicación ("Ciudad, Región, País · hace 1 semana · ..."); las
// etiquetas son enlaces con la modalidad, la jornada y, si lo publica, el salario.
const linkedinSignedIn: PortalExtractor = (doc, slot) => {
  const found = linkedinAboutTheJob(doc, slot);
  if (!found) return {};
  const { about } = found;
  // La descripción, sin el botón "… more" que la despliega (va dentro de la caja).
  const box = found.box?.cloneNode(true) as Element | undefined;
  if (box) {
    for (const el of unionEls(box, slot('descriptionButton'))) el.remove();
  }
  const fields: Partial<OfferFields> = { description: box ? elementToText(box) : '' };

  const companyLink = allEls(doc, slot('companyLink'))
    .filter((a) => (about.compareDocumentPosition(a) & PRECEDING) !== 0 && inlineText(a.textContent) !== '')
    .at(-1);
  if (!companyLink) return fields;
  fields.company = inlineText(companyLink.textContent);

  // Se sube desde la empresa hasta el bloque que tiene, detrás de ella, el puesto y la ubicación.
  let card: Element | null = companyLink.parentElement;
  for (let depth = 0; card && depth < 8; depth++, card = card.parentElement) {
    const after = allEls(card, slot('cardText')).filter(
      (p) => (companyLink.compareDocumentPosition(p) & PRECEDING) === 0 && !companyLink.contains(p) && inlineText(p.textContent) !== '',
    );
    const [titleP, metaP] = after;
    if (!titleP || !metaP) continue;
    fields.title = inlineText(titleP.textContent);
    fields.location = inlineText(firstEl(metaP, slot('cardLocation'))?.textContent ?? metaP.textContent).split(' · ')[0] ?? '';
    break;
  }

  // Las etiquetas van en un bloque aparte, entre la tarjeta y "About the job".
  const between = (el: Element): boolean =>
    (companyLink.compareDocumentPosition(el) & PRECEDING) === 0 && (about.compareDocumentPosition(el) & PRECEDING) !== 0;
  const labels = allEls(doc, slot('labels'))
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
const infojobs: PortalExtractor = (doc, slot) => {
  const items = allEls(doc, slot('detailsItem')).map((item) => inlineText(item.textContent));
  let workMode: WorkMode | null = null;
  let salary = '';
  for (const item of items) {
    workMode ??= workModeFromLabel(item);
    if (!salary && SALARY_TEXT.test(item)) salary = item;
  }
  const articleTitle = (article: Element): string => textOf(article, slot('articleTitle'));
  const articles = allEls(doc, slot('article'))
    .filter((article) => ['Descripción', 'Requisitos'].includes(articleTitle(article)))
    .map((article) => {
      // Los conocimientos son etiquetas seguidas, sin separador: se pasan a "PHP, Python".
      const clone = article.cloneNode(true) as Element;
      for (const skills of unionEls(clone, slot('skills'))) {
        skills.textContent = allEls(skills, slot('skillLabel'))
          .map((label) => inlineText(label.textContent))
          .filter(Boolean)
          .join(', ');
      }
      return clone;
    });
  // La descripción primero, como la lee la persona; los requisitos después.
  articles.sort((a, b) => Number(articleTitle(b) === 'Descripción') - Number(articleTitle(a) === 'Descripción'));
  const first = items[0] ?? '';
  return {
    title: textOf(doc, slot('title')),
    company: textOf(doc, slot('company')) || attrOf(doc, slot('logo'), 'alt').replace(/ - Ofertas de trabajo$/, ''),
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
const indeed: PortalExtractor = (doc, slot) => {
  const meta = firstEl(doc, slot('companyInfo'));
  const company = textOf(doc, slot('company')) || (meta ? textOf(meta, slot('companyLink')) : '');
  const location =
    leafTexts(meta).find((text) => text !== company && text !== '·' && !/^\d(?:[.,]\d)?$/.test(text) && !SALARY_TEXT.test(text)) ?? '';
  const summary = leafTexts(firstEl(doc, slot('summary')));
  return {
    title: textOf(doc, slot('title')),
    company,
    location,
    workMode: summary.map(workModeFromLabel).find(Boolean) ?? null,
    salary: summary.find((text) => SALARY_TEXT.test(text)) ?? '',
    description: bodyOf(doc, slot('description')),
  };
};

// Glassdoor (CV-522, capturas de nov. 2026). La oferta suelta (`/job-listing/`) trae JSON-LD
// completo; la lista con la oferta abierta a la derecha, no. Las clases son de CSS Modules
// (`JobDetails_jobDescription__<hash>`): se buscan por el prefijo. La cabecera de la oferta
// abierta es `data-test="job-details-header"`; las tarjetas de la lista tienen sus propios
// `job-title` y `emp-location`, que no cuentan.
const glassdoor: PortalExtractor = (doc, slot) => {
  const header = firstEl(doc, slot('header'));
  if (!header) return {};
  return {
    title: textOf(header, slot('title')),
    company: textOf(header, slot('company')),
    location: textOf(header, slot('location')),
    salary: textOf(header, slot('salary')).replace(/\s*\(.*\)$/, ''),
    description: bodyOf(doc, slot('description')),
  };
};

// LinkedIn: la página de invitado y, si no está, la de con sesión.
const linkedin: PortalExtractor = (doc, slot) => {
  const guest = linkedinGuest(doc, slot);
  return guest.title || guest.description ? guest : linkedinSignedIn(doc, slot);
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
