import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { strToU8, zipSync } from 'fflate';
import { SignedXml } from 'xml-crypto';
import { SunatService } from '../sunat.service.js';
import { amountInWords } from './amount-words.js';
import { XmlSigner } from './signer.js';
import { parseCdr, SunatError } from './sunat-client.js';
import { buildUbl, sunatFileName, type UblDocument } from './ubl.js';

const boleta: UblDocument = {
  typeCode: '03', series: 'B001', number: 7, currency: 'PEN',
  issuedAt: new Date('2026-12-13T02:30:00Z'), // 12/12 a las 21:30 en Lima
  supplier: { ruc: '20123456789', tradeName: 'Aurora', legalName: 'AURORA S.A.C.', address: 'Calle 1', ubigeo: '150122', district: 'MIRAFLORES', province: 'LIMA', department: 'LIMA' },
  customer: { docType: '1', doc: '45879632', name: 'JOSÉ HUAMÁN' },
  subtotal: 42.37, igv: 7.63, total: 50,
  lines: [{ code: 'CONS', description: 'Consulta', unit: 'ZZ', quantity: 1, unitValue: 42.3729, unitPrice: 50, lineValue: 42.37, igv: 7.63 }],
};
const parse = (xml: string) => new DOMParser().parseFromString(xml, 'text/xml');
const text = (xml: string, tag: string) => parse(xml).getElementsByTagNameNS('*', tag)[0]?.textContent;

describe('monto en letras', () => {
  it.each([
    [0.5, 'CERO CON 50/100 SOLES'],
    [100, 'CIEN CON 00/100 SOLES'],
    [118.5, 'CIENTO DIECIOCHO CON 50/100 SOLES'],
    [1000, 'MIL CON 00/100 SOLES'],
    [21_031.99, 'VEINTIUN MIL TREINTA Y UNO CON 99/100 SOLES'],
    [1_000_000, 'UN MILLON CON 00/100 SOLES'],
  ])('%s', (n, expected) => expect(amountInWords(n)).toBe(expected));
});

describe('UBL 2.1', () => {
  it('usa la fecha de Lima, no la de UTC', () => {
    expect(text(buildUbl(boleta), 'IssueDate')).toBe('2026-12-12');
    expect(text(buildUbl(boleta), 'IssueTime')).toBe('21:30:00');
  });

  it('solo la factura lleva forma de pago', () => {
    expect(text(buildUbl(boleta), 'PaymentMeansID')).toBeUndefined();
    expect(text(buildUbl({ ...boleta, typeCode: '01', series: 'F001' }), 'PaymentMeansID')).toBe('Contado');
  });

  it('la nota de crédito apunta al comprobante que anula', () => {
    const xml = buildUbl({ ...boleta, typeCode: '07', series: 'BC01', reference: { typeCode: '03', id: 'B001-7', reasonCode: '01', reason: 'ANULACION' } });
    expect(parse(xml).documentElement?.localName).toBe('CreditNote');
    expect(text(xml, 'ReferenceID')).toBe('B001-7');
  });

  it('un texto con caracteres de XML no rompe el documento', () => {
    const name = 'A & B <C> ]]> D';
    const xml = buildUbl({ ...boleta, customer: { ...boleta.customer, name }, lines: [{ ...boleta.lines[0], description: name }] });
    expect(text(xml, 'Description')).toBe(name);
  });

  it('nombra el archivo como pide SUNAT', () => expect(sunatFileName('20123456789', boleta)).toBe('20123456789-03-B001-7'));
});

describe('firma XMLDSig', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aurora-cert-'));
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  beforeAll(() => {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-keyout', key, '-out', cert, '-subj', '/CN=20123456789'], { stdio: 'ignore' });
  });
  afterAll(() => rmSync(dir, { recursive: true }));

  const valid = (xml: string) => {
    const sig = new SignedXml({ publicCert: readFileSync(cert, 'utf8') });
    sig.loadSignature(parse(xml).getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature')[0] as never);
    try {
      return sig.checkSignature(xml);
    } catch {
      return false;
    }
  };

  it('firma dentro de ExtensionContent y la firma es válida', () => {
    const { xml, digest } = new XmlSigner(key, cert).sign(buildUbl(boleta));
    expect(digest).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(parse(xml).getElementsByTagNameNS('*', 'Signature')[0].parentNode?.nodeName).toBe('ext:ExtensionContent');
    expect(valid(xml)).toBe(true);
  });

  it('deja de ser válida si se altera un importe', () => {
    const { xml } = new XmlSigner(key, cert).sign(buildUbl(boleta));
    const altered = xml.replace('>50.00<', '>5.00<');
    expect(altered).not.toBe(xml);
    expect(valid(altered)).toBe(false);
  });
});

describe('respuesta de SUNAT', () => {
  const cdr = (code: string, ...notes: string[]) =>
    parseCdr(Buffer.from(zipSync({
      'R-1.xml': strToU8(`<r xmlns:cbc="urn:cbc">${notes.map((n) => `<cbc:Note>${n}</cbc:Note>`).join('')}<cbc:ResponseCode>${code}</cbc:ResponseCode><cbc:Description>ok</cbc:Description></r>`),
    })));

  it('lee código, descripción y notas del CDR', () => expect(cdr('0', '4252 - aviso')).toMatchObject({ code: '0', description: 'ok', notes: ['4252 - aviso'] }));

  it.each([
    ['aceptado', cdr('0'), 'ACCEPTED'],
    ['aceptado con notas', cdr('0', 'aviso'), 'OBSERVED'],
    ['rechazado', cdr('2335'), 'REJECTED'],
    ['excepción reenviable', new SunatError('0109', 'servicio caído'), 'ERROR'],
    ['rechazo por SOAP', new SunatError('2017', 'dato inválido'), 'REJECTED'],
    ['error de red', new SunatError('red', 'timeout'), 'ERROR'],
  ] as const)('%s → %s', (_name, result, status) => expect(SunatService.statusFor(result)).toBe(status));
});
