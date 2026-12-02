// Inyección de extract.js con los selectores remotos (CV-646, D-282). Primero un `executeScript` con
// `func` y `args` que solo deja los selectores en `globalThis.__aplicaSelectors` (mundo aislado, el de
// por defecto, invisible para la página) y después el de `files` de siempre. Si el primero falla se
// sigue sin selectores remotos: la lectura nunca depende de ellos. Dependencias por parámetro.
//
// CV-658: para la oferta embebida de un gestor, la misma inyección en todos los marcos (`allFrames`).
// El navegador solo inyecta donde la extensión tiene acceso: la página de arriba (activeTab) y el
// iframe del gestor (su permiso de host opcional, si la persona lo ha concedido).

import type { RemoteSelectors } from '../extract/selectors';

export type ExtractScripting = {
  executeScript(injection: {
    target: { tabId: number; allFrames?: boolean };
    files?: string[];
    func?: (selectors: RemoteSelectors) => void;
    args?: RemoteSelectors[];
  }): Promise<{ result?: unknown }[]>;
};

type ExtractDeps = { scripting: ExtractScripting; selectors(): Promise<RemoteSelectors> };

/** Se serializa y se ejecuta en la pestaña: no puede usar nada de fuera de la función. */
export function setRemoteSelectors(selectors: RemoteSelectors): void {
  (globalThis as { __aplicaSelectors?: unknown }).__aplicaSelectors = selectors;
}

async function inject(target: { tabId: number; allFrames?: boolean }, deps: ExtractDeps): Promise<{ result?: unknown }[]> {
  let selectors: RemoteSelectors = {};
  try {
    selectors = await deps.selectors();
  } catch {
    // Sin selectores remotos.
  }
  try {
    await deps.scripting.executeScript({ target, func: setRemoteSelectors, args: [selectors] });
  } catch {
    // Si falla esta inyección, la lectura sigue con los selectores empaquetados.
  }
  return deps.scripting.executeScript({ target, files: ['extract.js'] });
}

export async function runExtract(tabId: number, deps: ExtractDeps): Promise<unknown> {
  const [injected] = await inject({ tabId }, deps);
  return injected?.result;
}

/** Un resultado por marco en el que se pudo inyectar (CV-658). */
export async function runExtractAllFrames(tabId: number, deps: ExtractDeps): Promise<unknown[]> {
  const injected = await inject({ tabId, allFrames: true }, deps);
  return injected.map((frame) => frame.result);
}
