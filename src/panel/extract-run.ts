// Inyección de extract.js con los selectores remotos (CV-646, D-282). Primero un `executeScript` con
// `func` y `args` que solo deja los selectores en `globalThis.__aplicaSelectors` (mundo aislado, el de
// por defecto, invisible para la página) y después el de `files` de siempre. Si el primero falla se
// sigue sin selectores remotos: la lectura nunca depende de ellos. Dependencias por parámetro.

import type { RemoteSelectors } from '../extract/selectors';

export type ExtractScripting = {
  executeScript(injection: {
    target: { tabId: number };
    files?: string[];
    func?: (selectors: RemoteSelectors) => void;
    args?: RemoteSelectors[];
  }): Promise<{ result?: unknown }[]>;
};

/** Se serializa y se ejecuta en la pestaña: no puede usar nada de fuera de la función. */
export function setRemoteSelectors(selectors: RemoteSelectors): void {
  (globalThis as { __aplicaSelectors?: unknown }).__aplicaSelectors = selectors;
}

export async function runExtract(
  tabId: number,
  deps: { scripting: ExtractScripting; selectors(): Promise<RemoteSelectors> },
): Promise<unknown> {
  let selectors: RemoteSelectors = {};
  try {
    selectors = await deps.selectors();
  } catch {
    // Sin selectores remotos.
  }
  try {
    await deps.scripting.executeScript({ target: { tabId }, func: setRemoteSelectors, args: [selectors] });
  } catch {
    // Si falla esta inyección, la lectura sigue con los selectores empaquetados.
  }
  const [injected] = await deps.scripting.executeScript({ target: { tabId }, files: ['extract.js'] });
  return injected?.result;
}
