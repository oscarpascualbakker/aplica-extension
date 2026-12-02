// Lectura de la página activa (CV-504). Sin host_permissions ni content scripts: solo
// activeTab + scripting.executeScript sobre la pestaña activa, después de que la persona pulse
// el icono. La única excepción es la oferta embebida de un gestor (CV-658): su iframe es de otro
// dominio y solo se lee con el permiso de host opcional de ese dominio, que la persona concede con
// un clic en el panel. Las dependencias entran por parámetro (pruebas).

import { EMBEDDED_BOARDS, PORTAL_KEYS, type EmbeddedBoard, type ExtractedOffer, type PortalKey, type WorkMode } from '../extract/types';
import { offerUrl } from '../extract/url';

export type TabInfo = { id?: number; url?: string };

export type ReadDeps = {
  queryActiveTab(): Promise<TabInfo | undefined>;
  /** Inyecta extract.js en la pestaña y devuelve lo que devuelve el script. */
  runExtract(tabId: number): Promise<unknown>;
};

export type EmbeddedReadDeps = {
  queryActiveTab(): Promise<TabInfo | undefined>;
  /** Inyecta extract.js en todos los marcos a los que hay acceso y devuelve un resultado por marco. */
  runExtractAllFrames(tabId: number): Promise<unknown[]>;
};

export type ReadOutcome =
  | { status: 'ok'; offer: ExtractedOffer & { url: string } }
  /** Falta el permiso: la persona debe pulsar el icono de Aplica en esta página. */
  | { status: 'no_access' }
  /** La pestaña no es una página web (chrome://, about:, nueva pestaña…). */
  | { status: 'unsupported' }
  | { status: 'failed' };

const WORK_MODES: readonly string[] = ['presencial', 'hibrido', 'remoto'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Valida lo que devuelve el script inyectado: solo se acepta el formato esperado. */
export function parseExtracted(value: unknown): ExtractedOffer | null {
  if (!isRecord(value)) return null;
  const { title, company, location, workMode, salary, description, portal, descriptionFromSelection, descriptionTruncated, embedded } =
    value;
  if (
    typeof title !== 'string' ||
    typeof company !== 'string' ||
    typeof location !== 'string' ||
    typeof salary !== 'string' ||
    typeof description !== 'string' ||
    typeof portal !== 'string' ||
    typeof descriptionFromSelection !== 'boolean' ||
    typeof descriptionTruncated !== 'boolean'
  ) {
    return null;
  }
  const knownPortal = portal === 'other' || (PORTAL_KEYS as readonly string[]).includes(portal);
  const mode = typeof workMode === 'string' && WORK_MODES.includes(workMode) ? (workMode as WorkMode) : null;
  return {
    title,
    company,
    location,
    workMode: mode,
    salary,
    description,
    portal: (knownPortal ? portal : 'other') as PortalKey,
    descriptionFromSelection,
    descriptionTruncated,
    // Un valor desconocido no tumba la lectura: es como si no hubiera embed.
    embedded: (EMBEDDED_BOARDS as readonly unknown[]).includes(embedded) ? (embedded as EmbeddedBoard) : null,
  };
}

export async function readPage(deps: ReadDeps): Promise<ReadOutcome> {
  let tab: TabInfo | undefined;
  try {
    tab = await deps.queryActiveTab();
  } catch {
    return { status: 'failed' };
  }
  // Sin activeTab concedido, el navegador no da la URL de la pestaña.
  if (tab?.id === undefined || tab.url === undefined) return { status: 'no_access' };
  if (!/^https?:\/\//i.test(tab.url)) return { status: 'unsupported' };

  let raw: unknown;
  try {
    raw = await deps.runExtract(tab.id);
  } catch {
    // executeScript falla sin permiso (otra oferta en la misma pestaña, panel abierto de otra forma).
    return { status: 'no_access' };
  }
  const offer = parseExtracted(raw);
  return offer ? { status: 'ok', offer: { ...offer, url: offerUrl(tab.url) } } : { status: 'failed' };
}

/**
 * Lee la oferta del iframe del gestor embebido (CV-658), con su permiso de host ya concedido. De los
 * resultados de todos los marcos se queda con el del gestor (su `portal`) que traiga descripción. La URL
 * que se guarda es la de la pestaña: la web de la empresa, con el identificador de la oferta.
 * Sin ese marco (aún no ha cargado, o es la lista de ofertas y no una oferta) da 'failed'.
 */
export async function readEmbedded(deps: EmbeddedReadDeps, board: EmbeddedBoard): Promise<ReadOutcome> {
  let tab: TabInfo | undefined;
  try {
    tab = await deps.queryActiveTab();
  } catch {
    return { status: 'failed' };
  }
  if (tab?.id === undefined || tab.url === undefined) return { status: 'no_access' };
  if (!/^https?:\/\//i.test(tab.url)) return { status: 'unsupported' };

  let results: unknown[];
  try {
    results = await deps.runExtractAllFrames(tab.id);
  } catch {
    return { status: 'failed' };
  }
  const offer = results
    .map(parseExtracted)
    .find((candidate): candidate is ExtractedOffer => candidate !== null && candidate.portal === board && candidate.description !== '');
  return offer ? { status: 'ok', offer: { ...offer, embedded: null, url: offerUrl(tab.url) } } : { status: 'failed' };
}
