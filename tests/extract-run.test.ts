// Inyección de extract.js con los selectores remotos (CV-646, D-282).
import { describe, expect, it, vi } from 'vitest';
import { runExtract, runExtractAllFrames, setRemoteSelectors, type ExtractScripting } from '../src/panel/extract-run';

const SELECTORS = { lever: { title: ['.t'] } };

describe('runExtract', () => {
  it('deja los selectores en la página con func y args, y después inyecta extract.js', async () => {
    const executeScript = vi.fn((injection: { files?: string[] }) => Promise.resolve([{ result: injection.files ? { title: 'x' } : undefined }]));
    const result = await runExtract(7, { scripting: { executeScript }, selectors: () => Promise.resolve(SELECTORS) });
    expect(result).toEqual({ title: 'x' });
    expect(executeScript).toHaveBeenCalledTimes(2);
    expect(executeScript.mock.calls[0]?.[0]).toEqual({ target: { tabId: 7 }, func: setRemoteSelectors, args: [SELECTORS] });
    expect(executeScript.mock.calls[1]?.[0]).toEqual({ target: { tabId: 7 }, files: ['extract.js'] });
  });

  it('si falla el primer executeScript, la lectura sigue', async () => {
    const executeScript = vi
      .fn()
      .mockRejectedValueOnce(new Error('no'))
      .mockResolvedValueOnce([{ result: { title: 'y' } }]);
    expect(await runExtract(1, { scripting: { executeScript }, selectors: () => Promise.resolve(SELECTORS) })).toEqual({ title: 'y' });
    expect(executeScript).toHaveBeenCalledTimes(2);
  });

  it('si fallan los selectores, se inyecta con un objeto vacío', async () => {
    const executeScript = vi.fn<ExtractScripting['executeScript']>(() => Promise.resolve([{ result: 1 }]));
    await runExtract(1, { scripting: { executeScript }, selectors: () => Promise.reject(new Error('x')) });
    expect(executeScript.mock.calls[0]?.[0]).toMatchObject({ args: [{}] });
  });

  it('si falla el de extract.js, el error sube (no_access en readPage)', async () => {
    const executeScript = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('Cannot access'));
    await expect(runExtract(1, { scripting: { executeScript }, selectors: () => Promise.resolve({}) })).rejects.toThrow('Cannot access');
  });

  it('runExtractAllFrames (CV-658): las dos inyecciones en todos los marcos, un resultado por marco', async () => {
    const executeScript = vi.fn((injection: { files?: string[] }) =>
      Promise.resolve(injection.files ? [{ result: { portal: 'other' } }, { result: { portal: 'ashby' } }] : [{ result: undefined }]),
    );
    const results = await runExtractAllFrames(7, { scripting: { executeScript }, selectors: () => Promise.resolve(SELECTORS) });
    expect(results).toEqual([{ portal: 'other' }, { portal: 'ashby' }]);
    expect(executeScript.mock.calls[0]?.[0]).toEqual({ target: { tabId: 7, allFrames: true }, func: setRemoteSelectors, args: [SELECTORS] });
    expect(executeScript.mock.calls[1]?.[0]).toEqual({ target: { tabId: 7, allFrames: true }, files: ['extract.js'] });
  });

  it('setRemoteSelectors solo asigna el global', () => {
    const scope = globalThis as { __aplicaSelectors?: unknown };
    setRemoteSelectors(SELECTORS);
    expect(scope.__aplicaSelectors).toEqual(SELECTORS);
    delete scope.__aplicaSelectors;
  });
});
