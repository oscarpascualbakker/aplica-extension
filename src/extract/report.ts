// Vigilancia de los extractores (CV-539, D-253, D-204). Cada lectura de una oferta en un portal con
// extractor propio manda a la API si el extractor sacó lo esencial y, si no, qué campos faltaron
// (CV-647, D-283). Nada del contenido de la oferta, ni la URL ni el host: solo portal, versión,
// resultado y los nombres de los campos que faltaron.

import type { ApiClient, ExtractionMissingField } from '../api';
import { EXTRACTORS } from './portals';
import type { ExtractedOffer } from './types';

type ReadableOffer = Pick<ExtractedOffer, 'title' | 'company' | 'description' | 'descriptionFromSelection'>;

/**
 * Los campos esenciales que faltan, en orden canónico: puesto, empresa y descripción (CV-647, D-283).
 * La descripción cuenta como que falta si está vacía o si vino del texto seleccionado (que oculta que
 * el extractor del portal ha dejado de funcionar).
 */
export function missingFields(offer: ReadableOffer): ExtractionMissingField[] {
  const missing: ExtractionMissingField[] = [];
  if (!offer.title) missing.push('title');
  if (!offer.company) missing.push('company');
  if (!offer.description || offer.descriptionFromSelection) missing.push('description');
  return missing;
}

/** Lectura correcta: no falta ningún campo esencial. */
export function extractionOk(offer: ReadableOffer): boolean {
  return missingFields(offer).length === 0;
}

export type ReportDeps = {
  getToken(): Promise<string | null | undefined>;
  client: Pick<ApiClient, 'reportExtraction'>;
  version(): string;
};

/**
 * Dispara y olvida: solo con navegador conectado y portal con extractor propio (Workday y Workable se
 * reconocen pero solo usan JSON-LD, no se vigilan). Nunca lanza ni espera al panel.
 */
export async function reportExtraction(offer: ExtractedOffer, deps: ReportDeps): Promise<void> {
  if (offer.portal === 'other' || !EXTRACTORS[offer.portal]) return;
  try {
    const token = await deps.getToken();
    if (!token) return;
    const missing = missingFields(offer);
    await deps.client.reportExtraction(token, { portal: offer.portal, version: deps.version(), ok: missing.length === 0, missing });
  } catch {
    // Silencio: red, 401, 429 o ruta inexistente no importan al usuario.
  }
}
