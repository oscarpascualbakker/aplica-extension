// Huecos de selectores y selectores remotos (CV-646, D-282).
import { describe, expect, it } from 'vitest';
import { extractOffer } from '../src/extract/extract';
import {
  EXTRACTOR_PORTALS,
  MAX_SELECTOR_LENGTH,
  SLOTS,
  createResolver,
  parseRemoteSelectors,
  type RemoteSelectors,
} from '../src/extract/selectors';
import { EXTRACTORS } from '../src/extract/portals';
import { fixture, parseHtml, withoutJsonLd } from './helpers/dom';

const read = (html: string, host: string, remote?: RemoteSelectors) => extractOffer(parseHtml(html, `https://${host}/x`), host, '', remote);

describe('huecos empaquetados', () => {
  it('cada portal con extractor tiene huecos, todos con nombre válido y al menos un selector', () => {
    expect(Object.keys(SLOTS).sort()).toEqual([...EXTRACTOR_PORTALS].sort());
    expect(Object.keys(EXTRACTORS).sort()).toEqual([...EXTRACTOR_PORTALS].sort());
    for (const slots of Object.values(SLOTS)) {
      for (const [slot, selectors] of Object.entries(slots)) {
        expect(slot).toMatch(/^[a-z][A-Za-z0-9]{0,39}$/);
        expect(selectors.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('selectores remotos en la extracción', () => {
  it('sin selectores remotos el resultado es el de siempre', () => {
    const html = fixture('lever');
    expect(read(html, 'jobs.lever.co', {})).toEqual(read(html, 'jobs.lever.co'));
  });

  it('Lever: el remoto se usa cuando el empaquetado ya no encuentra nada', () => {
    const html = withoutJsonLd(fixture('lever'));
    const baseline = read(html, 'jobs.lever.co');
    const changed = html.replace('posting-headline', 'posting-hl');
    expect(read(changed, 'jobs.lever.co').title).toBe('');
    expect(read(changed, 'jobs.lever.co', { lever: { title: ['.posting-hl h2'] } })).toEqual(baseline);
  });

  it('LinkedIn: descriptionBox remoto cuando cambia el data-testid de la caja', () => {
    const html = fixture('linkedin-signed-in');
    const baseline = read(html, 'www.linkedin.com');
    expect(baseline.description).not.toBe('');
    const changed = html.replace(/data-testid="expandable-text-box"/g, 'data-testid="text-box-2"');
    expect(read(changed, 'www.linkedin.com').description).toBe('');
    expect(read(changed, 'www.linkedin.com', { linkedin: { descriptionBox: ['[data-testid="text-box-2"]'] } }).description).toBe(
      baseline.description,
    );
  });

  it('LinkedIn: aboutTheJob remoto cuando cambia el anclaje componentkey', () => {
    const html = fixture('linkedin-signed-in');
    const baseline = read(html, 'www.linkedin.com');
    const changed = html.replace('JobDetails_AboutTheJob_', 'JobDetails_Oferta_');
    const remote: RemoteSelectors = { linkedin: { aboutTheJob: ['[componentkey^="JobDetails_Oferta_"]'] } };
    expect(read(changed, 'www.linkedin.com', remote)).toEqual(baseline);
  });

  it('un selector remoto inválido se ignora y sigue el empaquetado', () => {
    const html = withoutJsonLd(fixture('lever'));
    const baseline = read(html, 'jobs.lever.co');
    expect(read(html, 'jobs.lever.co', { lever: { title: ['[['], description: ['[['], sections: [':::'] } })).toEqual(baseline);
  });

  it('un remoto que no encuentra nada deja paso al empaquetado', () => {
    const html = withoutJsonLd(fixture('lever'));
    expect(read(html, 'jobs.lever.co', { lever: { title: ['.no-existe'] } })).toEqual(read(html, 'jobs.lever.co'));
  });

  it('los selectores de otro portal no se aplican', () => {
    const html = withoutJsonLd(fixture('lever')).replace('posting-headline', 'posting-hl');
    expect(read(html, 'jobs.lever.co', { greenhouse: { title: ['.posting-hl h2'] } }).title).toBe('');
  });

  it('createResolver pone los remotos antes y no hereda de Object.prototype', () => {
    const resolve = createResolver('lever', { lever: { title: ['.a'] } });
    expect(resolve('title')).toEqual(['.a', ...SLOTS.lever.title ?? []]);
    expect(resolve('constructor')).toEqual([]);
  });
});

describe('parseRemoteSelectors', () => {
  const ok = { version: 1, portals: { linkedin: { descriptionBox: ['.a', '.b'] } } };

  it('acepta el contrato', () => {
    expect(parseRemoteSelectors(ok)).toEqual({ linkedin: { descriptionBox: ['.a', '.b'] } });
  });

  it('versión distinta de 1 o formato raro: nada', () => {
    for (const bad of [{ ...ok, version: 2 }, { ...ok, version: '1' }, { portals: ok.portals }, { version: 1 }, null, undefined, 'x', 3, [], { version: 1, portals: [] }]) {
      expect(parseRemoteSelectors(bad)).toEqual({});
    }
  });

  it('portal desconocido, sin extractor o heredado se descarta sin tirar el resto', () => {
    const value = { version: 1, portals: { workday: { title: ['h1'] }, nada: { title: ['h1'] }, constructor: { a: ['b'] }, lever: { title: ['h2'] } } };
    expect(parseRemoteSelectors(value)).toEqual({ lever: { title: ['h2'] } });
  });

  it('huecos desconocidos o con nombre inválido se descartan', () => {
    const value = {
      version: 1,
      portals: { lever: { title: ['h2'], nuevo: ['h1'], Title: ['h1'], '1title': ['h1'], 'a-b': ['h1'], constructor: ['h1'], ['a'.repeat(41)]: ['h1'] } },
    };
    expect(parseRemoteSelectors(value)).toEqual({ lever: { title: ['h2'] } });
  });

  it('más de 20 huecos: solo los 20 primeros conocidos', () => {
    // Ningún portal real llega a 20 huecos: se amplía temporalmente uno para probar el tope.
    const extra = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`extra${String(i)}`, ['.x']]));
    Object.assign(SLOTS.teamtailor, extra);
    try {
      const slots = Object.fromEntries(Object.keys(SLOTS.teamtailor).map((slot) => [slot, ['.x']]));
      const parsed = parseRemoteSelectors({ version: 1, portals: { teamtailor: slots } }).teamtailor ?? {};
      expect(Object.keys(parsed)).toHaveLength(20);
      expect(Object.keys(parsed)[0]).toBe('title');
    } finally {
      for (const key of Object.keys(extra)) Reflect.deleteProperty(SLOTS.teamtailor, key);
    }
  });

  it('más de 5 selectores: solo los 5 primeros', () => {
    const value = { version: 1, portals: { lever: { title: ['.1', '.2', '.3', '.4', '.5', '.6', '.7'] } } };
    expect(parseRemoteSelectors(value).lever?.title).toEqual(['.1', '.2', '.3', '.4', '.5']);
  });

  it('selector vacío, de más de 300 o que no es texto: se descarta solo ese', () => {
    const value = {
      version: 1,
      portals: { lever: { title: ['', '   ', 'a'.repeat(MAX_SELECTOR_LENGTH + 1), 4, null, { a: 1 }, 'a'.repeat(MAX_SELECTOR_LENGTH), 'h2'], location: ['', 3] } },
    };
    expect(parseRemoteSelectors(value)).toEqual({ lever: { title: ['a'.repeat(MAX_SELECTOR_LENGTH), 'h2'] } });
  });

  it('tipos incorrectos en portal o hueco', () => {
    expect(parseRemoteSelectors({ version: 1, portals: { lever: 'h2', greenhouse: ['h1'], teamtailor: { title: 'h1' }, factorial: { title: { a: 1 } } } })).toEqual({});
  });
});
