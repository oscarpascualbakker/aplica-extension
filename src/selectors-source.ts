// Selectores remotos de los extractores (CV-646, D-282): descarga y caché.
//
// `GET {API_BASE}/api/ext/v1/selectors` es público: sin token, sin cookies y sin enviar nada de la
// persona. Se guarda en storage.local lo ya validado (`parseRemoteSelectors`) durante 6 horas. Al
// leer la página: caché fresca, se usa; si no hay o caducó, se intenta descargar con un tope de 2 s
// y, si falla, se usa la caducada o nada. Nunca lanza, no muestra errores y no bloquea la lectura más
// de ese tope. Solo datos: selectores CSS (nunca código).

import { extensionApi } from './browser';
import { parseRemoteSelectors, type RemoteSelectors } from './extract/selectors';

const KEY = 'aplica.extractorSelectors';
export const SELECTORS_TTL_MS = 6 * 60 * 60 * 1000;
export const SELECTORS_TIMEOUT_MS = 2_000;

export type SelectorsSource = { get(): Promise<RemoteSelectors> };

type Cached = { fetchedAt: number; data: RemoteSelectors };

export type SelectorsDeps = {
  apiBase: string;
  fetchImpl?: typeof fetch;
  area?: chrome.storage.LocalStorageArea;
  now?: () => number;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function createSelectorsSource(deps: SelectorsDeps): SelectorsSource {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const area = (): chrome.storage.LocalStorageArea => deps.area ?? extensionApi().storage.local;

  async function readCache(): Promise<Cached | null> {
    try {
      const stored = await area().get(KEY);
      const value: unknown = stored[KEY];
      if (!isObject(value) || typeof value.fetchedAt !== 'number' || !Number.isFinite(value.fetchedAt)) return null;
      // Lo guardado se vuelve a validar: el almacenamiento no es de fiar.
      return { fetchedAt: value.fetchedAt, data: parseRemoteSelectors({ version: 1, portals: isObject(value.data) ? value.data : {} }) };
    } catch {
      return null;
    }
  }

  async function download(): Promise<RemoteSelectors | null> {
    try {
      const response = await fetchImpl(`${deps.apiBase}/api/ext/v1/selectors`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(SELECTORS_TIMEOUT_MS),
      });
      if (response.status !== 200) return null;
      const body: unknown = await response.json();
      // Una respuesta que no es la versión 1 no se guarda.
      if (!isObject(body) || body.version !== 1) return null;
      return parseRemoteSelectors(body);
    } catch {
      return null;
    }
  }

  return {
    async get() {
      const cached = await readCache();
      const age = cached ? now() - cached.fetchedAt : Infinity;
      if (cached && age >= 0 && age < SELECTORS_TTL_MS) return cached.data;
      const fresh = await download();
      if (fresh) {
        try {
          await area().set({ [KEY]: { fetchedAt: now(), data: fresh } satisfies Cached });
        } catch {
          // Sin caché la lectura sigue igual.
        }
        return fresh;
      }
      return cached?.data ?? {};
    },
  };
}
