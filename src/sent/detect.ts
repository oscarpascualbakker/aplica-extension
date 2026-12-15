// Detección de la página de confirmación de un ATS (CV-508, D-220) y de una oferta de LinkedIn ya enviada
// con Easy Apply (CV-636). Función pura sobre un Document para probarla con fixtures; la carga en la página la
// hace inject.ts.
//
// En los siete ATS del autorrelleno (src/fill/ats.ts) y en la ficha de una oferta de LinkedIn. Cada ATS tiene su regla: la URL de su página de
// confirmación, un elemento propio de esa página o un titular que dice que la candidatura se ha enviado
// ("Gracias por tu candidatura", "Application submitted"). Mientras la página siga teniendo el formulario
// (un campo de email o de archivo), no es la confirmación: así la oferta y el formulario nunca dan positivo.
//
// No envía nada ni toca la página: solo lee. Las reglas de Workday (noviembre de 2026, CV-543) y Greenhouse
// (diciembre de 2026, CV-556) salen de capturas reales de su confirmación. Las de Lever, Workable,
// SmartRecruiters, Teamtailor y Personio siguen siendo las de la estructura conocida de sus páginas: son
// provisionales hasta capturar las reales (CV-556).

import { atsFromDocument, atsFromUrl } from '../fill/ats';
import { ATS_KEYS, type AtsKey } from '../fill/types';
import { MAX_FIELD } from '../extract/types';
import { EXTRACTORS } from '../extract/portals';
import { createResolver } from '../extract/selectors';
import { clip, inlineText } from '../extract/text';

/** Dónde se detecta el envío: los siete ATS y LinkedIn (Easy Apply, CV-636). */
export const SENT_SITES = [...ATS_KEYS, 'linkedin'] as const;
export type SentSite = (typeof SENT_SITES)[number];

export type Confirmation = {
  site: SentSite;
  /** El enlace de la oferta, sacado de la URL de la confirmación. */
  offerUrl: string;
  /** Puesto y empresa si la página los dice; si no, vacíos (la persona los puede escribir en el panel). */
  title: string;
  company: string;
};

type Rule = {
  /** Ruta de la página de confirmación: si coincide, es la confirmación. */
  path?: RegExp;
  /** Un elemento que solo existe en la confirmación de ese ATS. */
  selector?: string;
  /** De la ruta de la confirmación (o del formulario) a la de la oferta. */
  offerPath(path: string): string;
  /** Puesto y empresa de la página, si los dice. */
  names(doc: Document): { title: string; company: string };
};

/**
 * Frases de un titular de confirmación, ya en minúsculas y sin tildes. En español y en inglés, como el resto
 * de la extensión. Solo frases que dicen que la candidatura está enviada: nunca "gracias por tu interés", que
 * sale en las propias ofertas.
 */
export const CONFIRMATION_PHRASES: readonly string[] = [
  'gracias por tu candidatura',
  'gracias por su candidatura',
  'gracias por enviar tu candidatura',
  'gracias por presentar tu candidatura',
  'gracias por tu solicitud',
  'gracias por su solicitud',
  'gracias por postularte',
  'gracias por aplicar',
  'hemos recibido tu candidatura',
  'hemos recibido su candidatura',
  'hemos recibido tu solicitud',
  'hemos recibido su solicitud',
  'candidatura enviada',
  'solicitud enviada',
  'tu candidatura se ha enviado',
  'tu solicitud se ha enviado',
  'thank you for applying',
  'thanks for applying',
  'thank you for your application',
  'thanks for your application',
  'thank you for submitting your application',
  'application submitted',
  'application received',
  'application has been submitted',
  'application has been received',
  'application was submitted',
  'we have received your application',
  "we've received your application",
  'we received your application',
];

/** Dónde se mira el titular: encabezados y avisos, no el cuerpo de la página. */
const HEADLINES = 'h1, h2, h3, [role="heading"], [role="alert"], [role="status"]';
/** Un titular es corto; un bloque largo es texto de la oferta, que puede citar estas frases. */
const MAX_HEADLINE = 200;

function normalize(text: string | null | undefined): string {
  return inlineText(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'")
    .toLowerCase();
}

/** ¿Algún titular de la página dice que la candidatura se ha enviado? */
export function headlineConfirms(doc: Document): boolean {
  for (const node of Array.from(doc.querySelectorAll(HEADLINES))) {
    const text = normalize(node.textContent);
    if (text.length === 0 || text.length > MAX_HEADLINE) continue;
    if (CONFIRMATION_PHRASES.some((phrase) => text.includes(phrase))) return true;
  }
  return false;
}

/** ¿La página sigue teniendo el formulario de la candidatura? Entonces no es la confirmación. */
export function hasApplicationForm(doc: Document): boolean {
  return doc.querySelector('input[type="file"], input[type="email"]') !== null;
}

function text(doc: Document, selector: string): string {
  return inlineText(doc.querySelector(selector)?.textContent);
}

function meta(doc: Document, property: string): string {
  return inlineText(doc.querySelector(`meta[property="${property}"]`)?.getAttribute('content'));
}

/** "Puesto at Empresa" o "Job Application for Puesto at Empresa" (Greenhouse). */
function titleAtCompany(value: string): { title: string; company: string } | null {
  const match = /^(?:job application for\s+)?(.+?)\s+at\s+(.+)$/i.exec(value);
  return match ? { title: match[1] ?? '', company: match[2] ?? '' } : null;
}

/** "Empresa - Puesto" (Lever). */
function companyDashTitle(value: string): { title: string; company: string } | null {
  const match = /^(.+?)\s+[-–|]\s+(.+)$/.exec(value);
  return match ? { title: match[2] ?? '', company: match[1] ?? '' } : null;
}

const none = (): { title: string; company: string } => ({ title: '', company: '' });

/**
 * La empresa del texto alternativo de un logo: "Empresa Logo" o "Empresa Logotipo" (Greenhouse lo traduce al
 * idioma del navegador). Sin la palabra del logo; si solo queda esa palabra, vacía.
 */
export function companyFromLogo(alt: string | null | undefined): string {
  return inlineText(alt).replace(/\s*\blogo(tipo|type|typ|tip)?$/i, '');
}

/** Recorta la ruta en el primer segmento que ya no es de la oferta. */
function cutAt(path: string, pattern: RegExp): string {
  const match = pattern.exec(path);
  return match ? path.slice(0, match.index) : path;
}

/**
 * ATS cuya página de confirmación no dice de qué oferta es (CV-543). Workday navega a
 * `/<idioma>/<sitio>/jobTasks/completed/application`, sin la ruta de la oferta ni su título: la misma
 * dirección para todas las candidaturas del sitio. Ahí la oferta solo se conoce si el panel la vio antes en
 * esa pestaña (la oferta leída, guardada o encontrada, `Remembered`); si no, no se propone nada, porque con
 * la dirección del sitio todas las candidaturas se confundirían entre sí. Limitación conocida.
 */
export const OFFER_NOT_IN_CONFIRMATION: readonly SentSite[] = ['workday'];

export const CONFIRMATION_RULES: Record<AtsKey, Rule> = {
  // https://job-boards.greenhouse.io/<empresa>/jobs/<id>/confirmation (o job-boards.eu.greenhouse.io). En la
  // página real (CV-556) el título es "Thank you for applying", traducido, y no dice el puesto: la empresa sale
  // del logo y el puesto se queda vacío. La candidatura se encuentra igual, por la oferta recordada o por el
  // enlace (D-220).
  greenhouse: {
    path: /\/jobs\/\d+\/confirmation\/?$/,
    offerPath: (path) => cutAt(path, /\/confirmation\/?$/),
    names: (doc) =>
      titleAtCompany(text(doc, 'title')) ?? {
        title: text(doc, '.job__title h1, .app-title'),
        company: text(doc, '.company-name') || companyFromLogo(doc.querySelector('.confirmation .logo img')?.getAttribute('alt')),
      },
  },
  // https://jobs.lever.co/<empresa>/<uuid>/thanks
  lever: {
    path: /^\/[^/]+\/[0-9a-f-]{36}\/thanks\/?$/i,
    offerPath: (path) => cutAt(path, /\/(thanks|apply)\/?$/),
    names: (doc) => companyDashTitle(text(doc, 'title')) ?? none(),
  },
  // https://<empresa>.wd3.myworkdayjobs.com/<idioma>/<sitio>/jobTasks/completed/application: tras enviar, Workday
  // navega ahí y abre un diálogo (candidateHomeTaskModal) con "Application Submitted". La página no lleva la
  // oferta (ver OFFER_NOT_IN_CONFIRMATION): `offerPath` da la raíz del sitio y la oferta sale de lo recordado.
  workday: {
    path: /\/jobTasks\/completed\/application\/?$/,
    offerPath: (path) => cutAt(path, /\/jobTasks(\/|$)/),
    names: none,
  },
  // https://apply.workable.com/<empresa>/j/<código>/apply/ (o <dominio propio>/_/j/<código>/apply/) → aviso de
  // enviado en la misma ruta.
  workable: {
    selector: '[data-ui="application-success"], [data-ui="application-form-success"]',
    offerPath: (path) => {
      const match = /^\/[^/]+\/j\/[^/]+/.exec(path);
      return match ? `${match[0]}/` : path;
    },
    // La empresa, del logo de la cabecera si la página no la dice en og:site_name.
    names: (doc) => ({ title: text(doc, '[data-ui="job-title"]'), company: meta(doc, 'og:site_name') || inlineText(doc.querySelector('[data-ui="company-logo"] img')?.getAttribute('alt')) }),
  },
  // https://jobs.smartrecruiters.com/oneclick-ui/company/<Empresa>/publication/<uuid>/...
  smartrecruiters: {
    path: /\/(confirmation|thank-you|success)\/?$/,
    offerPath: (path) => cutAt(path, /\/(confirmation|thank-you|success|apply)\/?$/),
    names: (doc) => ({ title: text(doc, '[data-test="job-title"], .job-title'), company: meta(doc, 'og:site_name') }),
  },
  // https://<empresa>.teamtailor.com/jobs/<id>-<slug>/applications/... → página de gracias.
  teamtailor: {
    path: /^\/jobs\/[^/]+\/applications\/(thank-you|thanks|[^/]+\/thanks)\/?$/,
    offerPath: (path) => cutAt(path, /\/applications(\/|$)/),
    names: (doc) => ({ title: text(doc, '[data-job-title], .job-title'), company: meta(doc, 'og:site_name') }),
  },
  // https://<empresa>.jobs.personio.de/job/<id>?... → aviso de enviado en la misma ruta.
  personio: {
    selector: '[data-test-id="application-success"], .application-success',
    offerPath: (path) => {
      const match = /^\/job\/\d+/.exec(path);
      return match ? match[0] : path;
    },
    names: (doc) => ({ title: text(doc, '[data-test-id="job-title"], .job-title, h1.title'), company: meta(doc, 'og:site_name') }),
  },
};

/** El enlace de la oferta a partir de la URL de la confirmación: sin consulta ni fragmento. */
export function offerUrlFromConfirmation(ats: AtsKey, pageUrl: string): string {
  const url = new URL(pageUrl);
  return `${url.origin}${CONFIRMATION_RULES[ats].offerPath(url.pathname)}`;
}

/**
 * La confirmación de la página, o null si no lo es (o no es uno de los siete ATS). Primero descarta lo que
 * aún tiene formulario; después la regla del ATS (ruta o elemento propio) o un titular de confirmación.
 */
export function detectConfirmation(doc: Document, pageUrl: string): Confirmation | null {
  if (linkedinJobId(pageUrl) !== null) return detectLinkedIn(doc, pageUrl);
  // Workable en el dominio propio de la empresa se reconoce por la estructura de la página (CV-543).
  const ats = atsFromUrl(pageUrl) ?? atsFromDocument(doc);
  if (!ats) return null;
  if (hasApplicationForm(doc)) return null;

  const rule = CONFIRMATION_RULES[ats];
  const path = new URL(pageUrl).pathname;
  const confirmed =
    (rule.path !== undefined && rule.path.test(path)) ||
    (rule.selector !== undefined && doc.querySelector(rule.selector) !== null) ||
    headlineConfirms(doc);
  if (!confirmed) return null;

  const names = rule.names(doc);
  return {
    site: ats,
    offerUrl: offerUrlFromConfirmation(ats, pageUrl),
    title: clip(inlineText(names.title), MAX_FIELD),
    company: clip(inlineText(names.company), MAX_FIELD),
  };
}

// ---------- LinkedIn Easy Apply (CV-636) ----------
//
// Easy Apply se envía en un modal encima de la ficha y la URL no cambia. Pero la ficha de la oferta ya dice el
// envío cuando se carga o se vuelve a ella: así la detección no depende de ver el modal. Las clases de LinkedIn
// están ofuscadas, así que se mira la sección "Application status" / "Estado de la solicitud" (en inglés y en
// español, sacado de capturas reales de noviembre de 2026) y el estado de la oferta en los datos de la página,
// que no depende del idioma. Cualquiera de las dos basta. No se usa la línea "Applied 3 minutes ago" de la
// tarjeta: la misma frase sale en las tarjetas de otras ofertas (la lista de la búsqueda, las similares). Ese estado `Applied` también lo pone LinkedIn cuando la persona confirma que ha terminado
// una candidatura fuera de LinkedIn: también es una candidatura enviada, y nada cambia sin su clic.

/** El id de la oferta de LinkedIn: `/jobs/view/<id>/` o, en la búsqueda y las colecciones, `currentJobId`. */
export function linkedinJobId(pageUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) return null;
  const view = /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/.exec(url.pathname);
  if (view) return view[1] ?? null;
  const current = url.searchParams.get('currentJobId');
  if (current && /^\d+$/.test(current) && /^\/jobs\/(search|search-results|collections)(\/|$)/.test(url.pathname)) return current;
  return null;
}

/** El sitio de una URL donde se busca el envío: uno de los siete ATS, una oferta de LinkedIn o ninguno. */
export function sentSiteFromUrl(url: string | undefined | null): SentSite | null {
  if (!url) return null;
  return atsFromUrl(url) ?? (linkedinJobId(url) !== null ? 'linkedin' : null);
}

/** El título de la sección del estado de la candidatura en la ficha. */
const LINKEDIN_STATUS_TITLES: readonly string[] = ['application status', 'estado de la solicitud'];
/** Lo que dice esa sección cuando la candidatura está enviada. */
const LINKEDIN_SUBMITTED: readonly string[] = ['application submitted', 'solicitud enviada'];
/** La sección del estado es corta; un bloque largo ya es otra cosa (la descripción de la oferta). */
const MAX_STATUS_BLOCK = 400;

/** ¿La sección "Application status" dice "Application submitted"? */
function linkedinStatusSays(doc: Document): boolean {
  for (const heading of Array.from(doc.querySelectorAll('h2, h3'))) {
    if (!LINKEDIN_STATUS_TITLES.includes(normalize(heading.textContent))) continue;
    let block: Element | null = heading.parentElement;
    for (let depth = 0; block && depth < 4; depth++, block = block.parentElement) {
      const text = normalize(block.textContent);
      if (text.length > MAX_STATUS_BLOCK) break;
      if (LINKEDIN_SUBMITTED.some((phrase) => text.includes(phrase))) return true;
    }
  }
  return false;
}

/**
 * ¿Los datos de la página dicen que esa oferta está enviada? Es el estado `jdpApplyState_<id>` = `Applied` de
 * la lista de estados de la página (no el de una acción de un botón, que va dentro de `"state":{…}`). Con el id
 * de la oferta: tras navegar dentro de LinkedIn, los datos pueden ser de la ficha anterior.
 */
function linkedinApplyState(doc: Document, jobId: string): boolean {
  const key = `"id":"jdpApplyState_${jobId}"}`;
  const state = new RegExp(
    `(?:\\[|\\},)\\{"\\$type":"proto\\.sdui\\.State",[^{}]*"value":\\{"\\$case":"stringValue","stringValue":"Applied"\\},[^{}]*"key":\\{[^{}]*"key":\\{[^{}]*"value":\\{"\\$case":"id","id":"jdpApplyState_${jobId}"\\}`,
  );
  for (const script of Array.from(doc.querySelectorAll('script'))) {
    const code = script.textContent;
    if (code.includes(key) && state.test(code)) return true;
  }
  return false;
}

/**
 * Puesto y empresa: los de la ficha (el extractor de LinkedIn) o, si no los dice, los del título de la página. Con los
 * selectores empaquetados: detect.js se inyecta aparte y no recibe los remotos (CV-646, D-282).
 */
function linkedinNames(doc: Document): { title: string; company: string } {
  const offer = EXTRACTORS.linkedin?.(doc, createResolver('linkedin')) ?? {};
  if (offer.title && offer.company) return { title: offer.title, company: offer.company };
  // "Puesto | Empresa | LinkedIn" en la ficha; en la búsqueda el título es otro y no vale.
  const parts = inlineText(doc.title).split(' | ');
  if (parts.length === 3 && parts[2] === 'LinkedIn') return { title: parts[0] ?? '', company: parts[1] ?? '' };
  return { title: offer.title ?? '', company: offer.company ?? '' };
}

function detectLinkedIn(doc: Document, pageUrl: string): Confirmation | null {
  const jobId = linkedinJobId(pageUrl);
  if (jobId === null) return null;
  // Aquí no se mira si hay formulario: LinkedIn tiene campos de archivo en otras partes de la página (los
  // mensajes), y las dos señales solo existen con la candidatura ya enviada.
  if (!linkedinStatusSays(doc) && !linkedinApplyState(doc, jobId)) return null;
  const names = linkedinNames(doc);
  return {
    site: 'linkedin',
    offerUrl: `https://www.linkedin.com/jobs/view/${jobId}/`,
    title: clip(inlineText(names.title), MAX_FIELD),
    company: clip(inlineText(names.company), MAX_FIELD),
  };
}
