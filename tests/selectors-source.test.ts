// Descarga y caché de los selectores remotos (CV-646, D-282).
import { describe, expect, it, vi } from 'vitest';
import { SELECTORS_TTL_MS, createSelectorsSource } from '../src/selectors-source';

const BODY = { version: 1, portals: { lever: { title: ['.t'] } } };
const PARSED = { lever: { title: ['.t'] } };
const KEY = 'aplica.extractorSelectors';

function area(initial: Record<string, unknown> = {}) {
  const data = { ...initial };
  const set = vi.fn((items: Record<string, unknown>) => {
    Object.assign(data, items);
    return Promise.resolve();
  });
  return {
    data,
    set,
    area: {
      get: (key: string) => Promise.resolve(key in data ? { [key]: data[key] } : {}),
      set,
      remove: () => Promise.resolve(),
    } as unknown as chrome.storage.LocalStorageArea,
  };
}

function reply(body: unknown, status = 200) {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
}

const T0 = 1_800_000_000_000;

describe('selectores remotos: descarga y caché', () => {
  it('sin caché descarga sin token ni cookies y guarda lo validado', async () => {
    const store = area();
    const fetchImpl = reply({ ...BODY, extra: 1, portals: { ...BODY.portals, workday: { title: ['h1'] } } });
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl, area: store.area, now: () => T0 });
    expect(await source.get()).toEqual(PARSED);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe('https://aplica.test/api/ext/v1/selectors');
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit' });
    expect(JSON.stringify(init?.headers)).not.toMatch(/authorization/i);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(store.data[KEY]).toEqual({ fetchedAt: T0, data: PARSED });
  });

  it('caché fresca: no descarga', async () => {
    const store = area({ [KEY]: { fetchedAt: T0 - SELECTORS_TTL_MS + 1000, data: PARSED } });
    const fetchImpl = reply(BODY);
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl, area: store.area, now: () => T0 });
    expect(await source.get()).toEqual(PARSED);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('caché caducada: descarga y guarda lo nuevo', async () => {
    const store = area({ [KEY]: { fetchedAt: T0 - SELECTORS_TTL_MS - 1, data: { lever: { title: ['.viejo'] } } } });
    const fetchImpl = reply(BODY);
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl, area: store.area, now: () => T0 });
    expect(await source.get()).toEqual(PARSED);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(store.data[KEY]).toEqual({ fetchedAt: T0, data: PARSED });
  });

  it('fallo de red o de tiempo: usa la caducada', async () => {
    const stale = { fetchedAt: T0 - SELECTORS_TTL_MS * 2, data: PARSED };
    for (const error of [new TypeError('Failed to fetch'), new DOMException('timeout', 'TimeoutError')]) {
      const store = area({ [KEY]: stale });
      const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl: vi.fn(() => Promise.reject(error)), area: store.area, now: () => T0 });
      expect(await source.get()).toEqual(PARSED);
      expect(store.set).not.toHaveBeenCalled();
    }
  });

  it('fallo sin caché: nada, sin lanzar', async () => {
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl: vi.fn(() => Promise.reject(new Error('x'))), area: area().area, now: () => T0 });
    expect(await source.get()).toEqual({});
  });

  it('respuesta inválida o con error: no se guarda y se usa la caducada', async () => {
    for (const fetchImpl of [reply({ version: 2, portals: BODY.portals }), reply('texto'), reply(BODY, 500), reply(null)]) {
      const store = area({ [KEY]: { fetchedAt: T0 - SELECTORS_TTL_MS * 2, data: PARSED } });
      const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl, area: store.area, now: () => T0 });
      expect(await source.get()).toEqual(PARSED);
      expect(store.set).not.toHaveBeenCalled();
    }
  });

  it('JSON roto: nada guardado', async () => {
    const store = area();
    const fetchImpl = vi.fn(() => Promise.resolve(new Response('{no', { status: 200 })));
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl, area: store.area, now: () => T0 });
    expect(await source.get()).toEqual({});
    expect(store.set).not.toHaveBeenCalled();
  });

  it('la caché guardada se vuelve a validar al leerla', async () => {
    const store = area({ [KEY]: { fetchedAt: T0, data: { lever: { title: ['.t', 3], nuevo: ['x'] }, workday: { title: ['h1'] } } } });
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl: reply(BODY), area: store.area, now: () => T0 });
    expect(await source.get()).toEqual(PARSED);
  });

  it('caché corrupta: se descarga', async () => {
    const store = area({ [KEY]: 'basura' });
    const source = createSelectorsSource({ apiBase: 'https://aplica.test', fetchImpl: reply(BODY), area: store.area, now: () => T0 });
    expect(await source.get()).toEqual(PARSED);
  });
});
