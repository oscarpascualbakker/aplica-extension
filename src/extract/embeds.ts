// Ofertas embebidas (CV-658). Algunas empresas publican sus ofertas en su propia web con el embed de
// un gestor de candidaturas: la página solo trae un contenedor vacío y el script del gestor carga la
// oferta en un iframe de otro dominio. Con activeTab, la extensión solo puede leer la página de
// arriba; para leer el iframe hace falta el permiso de host opcional de ese dominio, que el panel
// pide con un clic (permissions.request). Función pura sobre un Document, sin red.
//
// Ashby: `<div id="ashby_embed">`, el parámetro `ashby_jid` en la URL y el iframe
// `jobs.ashbyhq.com/<empresa>/<id>?embed=js`, cuya página trae JSON-LD `JobPosting` completo.

import type { EmbeddedBoard } from './types';

/** Dominios del iframe de cada gestor embebido. Los mismos que READ_HOST_PATTERNS del manifiesto (un test lo comprueba). */
export const EMBED_ORIGINS: Record<EmbeddedBoard, string[]> = {
  ashby: ['*://jobs.ashbyhq.com/*'],
};

/** Hostname del iframe de cada gestor. */
const EMBED_HOSTS: Record<EmbeddedBoard, string> = {
  ashby: 'jobs.ashbyhq.com',
};

function iframeHosts(doc: Document): string[] {
  const hosts: string[] = [];
  for (const frame of Array.from(doc.querySelectorAll('iframe[src]'))) {
    try {
      hosts.push(new URL(frame.getAttribute('src') ?? '', doc.URL).hostname.toLowerCase());
    } catch {
      // Un src que no es una URL no cuenta.
    }
  }
  return hosts;
}

function hasQueryParam(doc: Document, name: string): boolean {
  try {
    return new URL(doc.URL).searchParams.has(name);
  } catch {
    return false;
  }
}

/** El gestor embebido de la página, o null. Se llama en la página de arriba, nunca en la del propio gestor. */
export function embeddedBoard(doc: Document): EmbeddedBoard | null {
  if (doc.getElementById('ashby_embed') || hasQueryParam(doc, 'ashby_jid') || iframeHosts(doc).includes(EMBED_HOSTS.ashby)) {
    return 'ashby';
  }
  return null;
}
