// Permiso de host opcional del iframe de un gestor embebido (CV-658). Solo para leer la oferta que la
// web de la empresa muestra en ese iframe. Se pide con un clic de la persona en el panel, nunca al
// instalar; `request` tiene que llamarse dentro de ese clic, sin esperar antes a nada.

import { extensionApi } from '../browser';
import { EMBED_ORIGINS } from '../extract/embeds';
import type { EmbeddedBoard } from '../extract/types';

export const embedPermission = {
  /** ¿Está ya concedido? Si la API falla, como si no. */
  async granted(board: EmbeddedBoard): Promise<boolean> {
    try {
      return await extensionApi().permissions.contains({ origins: EMBED_ORIGINS[board] });
    } catch {
      return false;
    }
  },
  /** Lo pide al navegador, que enseña su ventana. Si la persona lo rechaza o la API falla, false. */
  request(board: EmbeddedBoard): Promise<boolean> {
    try {
      const origins = EMBED_ORIGINS[board];
      return extensionApi().permissions.request({ origins }).catch(() => false);
    } catch {
      return Promise.resolve(false);
    }
  },
};
