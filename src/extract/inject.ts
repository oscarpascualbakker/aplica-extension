// Código que se inyecta en la pestaña activa con scripting.executeScript({files}) (CV-504).
// Solo lee el DOM y devuelve un objeto serializable. No envía nada a ningún sitio: sin red,
// sin mensajes y sin APIs de la extensión. Se empaqueta aparte como extract.js.
//
// Los selectores remotos (CV-646, D-282) los deja el panel antes en `globalThis.__aplicaSelectors`
// (mundo aislado, invisible para la página). Se vuelven a validar aquí: no se fía del global.

import { extractOffer } from './extract';
import { parseRemoteSelectors } from './selectors';

const remote = parseRemoteSelectors((globalThis as { __aplicaSelectors?: unknown }).__aplicaSelectors);

export const result = extractOffer(document, location.hostname, getSelection()?.toString() ?? '', remote);
