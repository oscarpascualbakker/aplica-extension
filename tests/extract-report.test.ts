// Vigilancia de los extractores (CV-539, D-253): la regla de "lectura correcta" y el envío.
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../src/api';
import { extractOffer } from '../src/extract/extract';
import { extractionOk, missingFields, reportExtraction } from '../src/extract/report';
import type { ExtractedOffer } from '../src/extract/types';
import { fixture, parseHtml, withoutJsonLd } from './helpers/dom';

const HOST = 'jobs.lever.co';

function read(html: string, selection = ''): ExtractedOffer {
  return extractOffer(parseHtml(html, `https://${HOST}/`), HOST, selection);
}

describe('extractionOk', () => {
  it('un fixture completo da ok', () => {
    expect(extractionOk(read(fixture('lever')))).toBe(true);
  });

  it('sin el nodo del puesto, ok=false (fallo forzado)', () => {
    const html = withoutJsonLd(fixture('lever')).replace(/<h2[^>]*>[\s\S]*?<\/h2>/, '');
    const offer = read(html);
    expect(offer.title).toBe('');
    expect(extractionOk(offer)).toBe(false);
  });

  it('sin descripción en la página, aunque haya selección, ok=false', () => {
    const html = withoutJsonLd(fixture('lever')).replace(/<div class="section[\s\S]*<\/body>/, '</body>');
    const offer = read(html, 'Texto seleccionado por la persona');
    expect(offer.descriptionFromSelection).toBe(true);
    expect(extractionOk(offer)).toBe(false);
  });
});

describe('missingFields (CV-647, D-283)', () => {
  const base = { title: 'a', company: 'b', description: 'd', descriptionFromSelection: false };

  it('una lectura correcta da []', () => {
    expect(missingFields(base)).toEqual([]);
    expect(missingFields(read(fixture('lever')))).toEqual([]);
  });

  it('cada campo vacío se nombra solo', () => {
    expect(missingFields({ ...base, title: '' })).toEqual(['title']);
    expect(missingFields({ ...base, company: '' })).toEqual(['company']);
    expect(missingFields({ ...base, description: '' })).toEqual(['description']);
  });

  it('la descripción desde la selección cuenta como que falta', () => {
    expect(missingFields({ ...base, descriptionFromSelection: true })).toEqual(['description']);
  });

  it('varios a la vez, en orden canónico', () => {
    expect(missingFields({ title: '', company: '', description: '', descriptionFromSelection: false })).toEqual(['title', 'company', 'description']);
    expect(missingFields({ ...base, title: '', descriptionFromSelection: true })).toEqual(['title', 'description']);
  });

  it('ok y missing son coherentes', () => {
    for (const o of [base, { ...base, title: '' }, { ...base, descriptionFromSelection: true }]) {
      expect(extractionOk(o)).toBe(missingFields(o).length === 0);
    }
  });
});

function fakeOffer(portal: ExtractedOffer['portal']): ExtractedOffer {
  return { title: 'a', company: 'b', location: '', workMode: null, salary: '', description: 'd', portal, descriptionFromSelection: false, descriptionTruncated: false, embedded: null };
}

describe('reportExtraction', () => {
  function setup(token: string | null) {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(new Response(null, { status: 204 })));
    const client = createApiClient('https://api.test', fetchMock);
    return { fetchMock, deps: { getToken: () => Promise.resolve(token), client, version: () => '1.2.3' } };
  }

  it('envía exactamente portal, version, ok y missing, con el token', async () => {
    const { fetchMock, deps } = setup('tok');
    await reportExtraction({ ...fakeOffer('lever'), description: '' }, deps);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/api/ext/v1/extraction-reports');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body as string)).toEqual({ portal: 'lever', version: '1.2.3', ok: false, missing: ['description'] });
    expect(Object.keys(JSON.parse(init.body as string) as object).sort()).toEqual(['missing', 'ok', 'portal', 'version']);
  });

  it('una lectura correcta envía missing: []', async () => {
    const { fetchMock, deps } = setup('tok');
    await reportExtraction(fakeOffer('lever'), deps);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ portal: 'lever', version: '1.2.3', ok: true, missing: [] });
  });

  it('con portal other no envía nada', async () => {
    const { fetchMock, deps } = setup('tok');
    await reportExtraction(fakeOffer('other'), deps);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('con un portal reconocido sin extractor propio (Workday, Workable) no envía nada', async () => {
    const { fetchMock, deps } = setup('tok');
    await reportExtraction(fakeOffer('workday'), deps);
    await reportExtraction(fakeOffer('workable'), deps);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sin token no envía nada', async () => {
    const { fetchMock, deps } = setup(null);
    await reportExtraction(fakeOffer('lever'), deps);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('un error de red, un 401 o un 404 no lanzan', async () => {
    for (const impl of [() => Promise.reject(new Error('red')), () => Promise.resolve(new Response('{}', { status: 401 })), () => Promise.resolve(new Response('', { status: 404 }))]) {
      const client = createApiClient('https://api.test', vi.fn<typeof fetch>(impl));
      await expect(reportExtraction(fakeOffer('lever'), { getToken: () => Promise.resolve('t'), client, version: () => '1' })).resolves.toBeUndefined();
    }
  });
});
