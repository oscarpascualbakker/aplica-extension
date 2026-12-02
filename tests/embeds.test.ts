// Ofertas de Ashby (CV-658): su propia página y el embed en la web de la empresa. Fixtures con la
// estructura real de Ashby (dic. 2026) y una oferta inventada.
import { describe, expect, it } from 'vitest';
import { embeddedBoard } from '../src/extract/embeds';
import { extractOffer } from '../src/extract/extract';
import { portalFromHost } from '../src/extract/portals';
import { fixture, parseHtml } from './helpers/dom';

const JOB_URL = 'https://jobs.ashbyhq.com/empresaficticia/00000000-0000-4000-8000-000000000001';
const COMPANY_URL = 'https://empleo.empresaficticia.example/ofertas?ashby_jid=00000000-0000-4000-8000-000000000001';

describe('Ashby en su propia página (y en el iframe del embed)', () => {
  it('jobs.ashbyhq.com es el portal ashby; ashbyhq.com y otros dominios, no', () => {
    expect(portalFromHost('jobs.ashbyhq.com')).toBe('ashby');
    expect(portalFromHost('www.ashbyhq.com')).toBe('other');
    expect(portalFromHost('jobs.ashbyhq.com.example')).toBe('other');
  });

  for (const url of [JOB_URL, `${JOB_URL}?embed=js`]) {
    it(`se lee sola con el JSON-LD (${url.endsWith('js') ? 'iframe del embed' : 'oferta directa'})`, () => {
      const offer = extractOffer(parseHtml(fixture('embeds/ashby-job'), url), 'jobs.ashbyhq.com', '');
      expect(offer).toMatchObject({
        title: 'Desarrolladora backend',
        company: 'Empresa Ficticia S.L.',
        workMode: 'remoto',
        portal: 'ashby',
        descriptionFromSelection: false,
        embedded: null,
      });
      expect(offer.description).toContain('Diseñar y mantener APIs REST en PHP y Python.');
      expect(offer.location).toContain('Villanueva del Ejemplo');
    });
  }
});

describe('Ashby embebido en la web de la empresa', () => {
  it('la página de arriba no trae la oferta, pero marca el embed', () => {
    const offer = extractOffer(parseHtml(fixture('embeds/ashby-company'), COMPANY_URL), 'empleo.empresaficticia.example', '');
    expect(offer).toMatchObject({ description: '', portal: 'other', embedded: 'ashby' });
  });

  it('se reconoce por el contenedor, por ashby_jid en la URL o por el iframe de jobs.ashbyhq.com', () => {
    const page = (body: string, url = 'https://empleo.empresaficticia.example/'): Document =>
      parseHtml(`<html><body>${body}</body></html>`, url);
    expect(embeddedBoard(page('<div id="ashby_embed"></div>'))).toBe('ashby');
    expect(embeddedBoard(page('<p>Empleo</p>', COMPANY_URL))).toBe('ashby');
    expect(embeddedBoard(page('<iframe src="https://jobs.ashbyhq.com/empresaficticia/1?embed=js"></iframe>'))).toBe('ashby');
  });

  it('sin rastro de Ashby no hay embed (ni con un iframe de otro dominio o un src roto)', () => {
    const page = (body: string): Document => parseHtml(`<html><body>${body}</body></html>`, 'https://empleo.empresaficticia.example/');
    expect(embeddedBoard(page('<p>Empleo</p>'))).toBeNull();
    expect(embeddedBoard(page('<iframe src="https://www.youtube.com/embed/x"></iframe><iframe src="http://[roto"></iframe>'))).toBeNull();
    expect(embeddedBoard(page('<div id="ashby_embed_otro"></div>'))).toBeNull();
  });

  it('en la página del propio gestor no se busca embed', () => {
    const html = fixture('embeds/ashby-job').replace('<div id="root">', '<div id="ashby_embed"></div><div id="root">');
    expect(extractOffer(parseHtml(html, JOB_URL), 'jobs.ashbyhq.com', '').embedded).toBeNull();
  });
});
